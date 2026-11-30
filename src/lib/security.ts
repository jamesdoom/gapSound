export function localEndpoints(port = process.env.GAPSOUND_PORT || "3000") {
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1024 || Number(port) > 65535)
    throw new Error("Invalid local port");
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  return { hosts, origins: hosts.map((host) => `http://${host}`) };
}
export function validateRequest(request: Request) {
  const local = localEndpoints();
  const host = request.headers.get("host");
  if (!host || !local.hosts.includes(host)) throw new Error("Untrusted host");
  const origin = request.headers.get("origin");
  if (origin && !local.origins.includes(origin))
    throw new Error("Untrusted origin");
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none")
    throw new Error("Cross-origin request blocked");
  if (request.method !== "GET" && !origin) throw new Error("Origin required");
}
export function safeUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    if (
      !host.includes(".") ||
      /^[\d.]+$/.test(host) ||
      host.includes(":") ||
      /\.(local|localhost|internal)$/.test(host)
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}
export function plainText(value: string) {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}
const JSON_BODY_LIMIT = 32768;
const JSON_BODY_DEADLINE_MS = 5000;
export async function boundedJson(request: Request) {
  const mediaType = request.headers
    .get("content-type")
    ?.split(";", 1)[0]
    .trim()
    .toLowerCase();
  if (mediaType !== "application/json") throw new Error("Expected JSON");
  if (Number(request.headers.get("content-length")) > JSON_BODY_LIMIT)
    throw new Error("Body too large");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing body");
  const chunks: Uint8Array[] = [];
  let size = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort = () => {};
  const interrupted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(new Error("Request aborted"));
    request.signal.addEventListener("abort", onAbort, { once: true });
    timer = setTimeout(
      () => reject(new Error("Body read timed out")),
      JSON_BODY_DEADLINE_MS,
    );
  });
  try {
    if (request.signal.aborted) throw new Error("Request aborted");
    while (true) {
      const { done, value } = await Promise.race([reader.read(), interrupted]);
      if (done) break;
      size += value.length;
      if (size > JSON_BODY_LIMIT) throw new Error("Body too large");
      if (value.length) chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener("abort", onAbort);
    // Cancellation can itself stall or reject. It must not extend the read deadline
    // or replace the original validation error.
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
