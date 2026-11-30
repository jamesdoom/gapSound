import { afterEach, describe, expect, it, vi } from "vitest";
import { boundedJson } from "../src/lib/security";

function streamed(
  body: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
  headers: Record<string, string> = {},
) {
  return new Request("http://localhost/api/workspace", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
    signal,
    duplex: "half",
  } as RequestInit & { duplex: "half" });
}
afterEach(() => vi.useRealTimers());
describe("bounded JSON stream lifecycle", () => {
  it("accepts exactly 32 KiB, including split UTF-8 and optional JSON parameters", async () => {
    vi.useFakeTimers();
    const bytes = new TextEncoder().encode(JSON.stringify({ title: "é" }));
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 11));
        controller.enqueue(bytes.slice(11));
        controller.enqueue(
          new TextEncoder().encode(" ".repeat(32768 - bytes.length)),
        );
        controller.close();
      },
    });
    await expect(
      boundedJson(
        streamed(body, undefined, {
          "content-type": "Application/JSON; charset=utf-8",
        }),
      ),
    ).resolves.toEqual({ title: "é" });
    expect(body.locked).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("enforces streamed bytes even when Content-Length understates them", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(32768));
        controller.enqueue(new Uint8Array(1));
      },
      cancel,
    });
    await expect(
      boundedJson(streamed(body, undefined, { "content-length": "2" })),
    ).rejects.toThrow("Body too large");
    expect(cancel).toHaveBeenCalledOnce();
    expect(body.locked).toBe(false);
  });

  it.each(["stall", "reject"])(
    "rejects a stalled upload even if cancellation will %s",
    async (mode) => {
      vi.useFakeTimers();
      const cancel = vi.fn(() =>
        mode === "stall"
          ? new Promise<void>(() => {})
          : Promise.reject(new Error("cancel failed")),
      );
      const body = new ReadableStream<Uint8Array>({ cancel });
      const result = expect(boundedJson(streamed(body))).rejects.toThrow(
        "Body read timed out",
      );
      await vi.advanceTimersByTimeAsync(5000);
      await result;
      expect(cancel).toHaveBeenCalledOnce();
      expect(body.locked).toBe(false);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("uses a total deadline that trickled chunks cannot extend", async () => {
    vi.useFakeTimers();
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start(value) {
        controller = value;
      },
    });
    const result = expect(boundedJson(streamed(body))).rejects.toThrow(
      "Body read timed out",
    );
    controller.enqueue(new TextEncoder().encode("{"));
    await vi.advanceTimersByTimeAsync(4000);
    controller.enqueue(new TextEncoder().encode('"title":'));
    await vi.advanceTimersByTimeAsync(1000);
    await result;
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([true, false])(
    "honors request abort before reading: %s",
    async (before) => {
      vi.useFakeTimers();
      const abort = new AbortController();
      const cancel = vi.fn();
      const body = new ReadableStream<Uint8Array>({ cancel });
      if (before) abort.abort();
      const result = expect(
        boundedJson(streamed(body, abort.signal)),
      ).rejects.toThrow("Request aborted");
      if (!before) abort.abort();
      await result;
      expect(cancel).toHaveBeenCalledOnce();
      expect(body.locked).toBe(false);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("cleans up after malformed JSON and stream errors", async () => {
    vi.useFakeTimers();
    const malformed = streamed(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("{"));
          controller.close();
        },
      }),
    );
    await expect(boundedJson(malformed)).rejects.toBeInstanceOf(SyntaxError);
    const broken = streamed(
      new ReadableStream({
        start(controller) {
          controller.error(new Error("broken stream"));
        },
      }),
    );
    await expect(boundedJson(broken)).rejects.toThrow("broken stream");
    expect(malformed.body?.locked).toBe(false);
    expect(broken.body?.locked).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects JSON lookalike media types and declared oversized bodies before reading", async () => {
    const request = (headers: Record<string, string>) =>
      new Request("http://localhost", { method: "POST", headers, body: "{}" });
    await expect(
      boundedJson(request({ "content-type": "application/jsonp" })),
    ).rejects.toThrow("Expected JSON");
    await expect(
      boundedJson(
        request({
          "content-type": "application/json",
          "content-length": "32769",
        }),
      ),
    ).rejects.toThrow("Body too large");
  });
});
