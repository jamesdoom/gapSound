import { expect, test } from "@playwright/test";
import { request as httpRequest } from "node:http";

test("a stalled chunked mutation times out without saving and leaves the API usable", async ({
  request,
  baseURL,
}) => {
  const before = await (await request.get("/api/objectives")).json();
  const url = new URL("/api/objectives", baseURL);
  const response = await new Promise<{
    status: number;
    text: string;
    connection: string | undefined;
  }>((resolve, reject) => {
    const upload = httpRequest(
      url,
      {
        method: "POST",
        headers: {
          origin: url.origin,
          "content-type": "application/json",
          "transfer-encoding": "chunked",
        },
      },
      (result) => {
        let text = "";
        result.setEncoding("utf8");
        result.on("data", (chunk: string) => {
          text += chunk;
        });
        result.on("error", reject);
        result.on("end", () => {
          upload.end();
          resolve({
            status: result.statusCode ?? 0,
            text,
            connection: result.headers.connection,
          });
        });
      },
    );
    upload.setTimeout(12000, () =>
      upload.destroy(new Error("Upload deadline was not enforced")),
    );
    upload.on("error", reject);
    // Send valid complete JSON but withhold the HTTP end marker. It must never
    // reach the service just because the JSON happens to be parseable already.
    upload.write(
      JSON.stringify({
        action: "save",
        revision: before.revision,
        titles: ["Stalled upload must not save"],
      }),
    );
  });
  expect(response.status).toBe(400);
  expect(response.connection).toBe("close");
  expect(JSON.parse(response.text)).toHaveProperty("error");
  expect(await (await request.get("/api/objectives")).json()).toEqual(before);
  const normal = await request.post("/api/objectives", {
    headers: { origin: url.origin },
    data: { action: "save", revision: before.revision, titles: before.titles },
  });
  expect(normal.ok()).toBe(true);
});

test("all JSON mutation routes close rejected-body connections", async ({
  request,
  baseURL,
}) => {
  for (const endpoint of [
    "workspace",
    "briefings",
    "academy",
    "academy-study",
    "recall",
    "recall-review",
    "question-drafts",
    "quizzes",
    "soc",
    "vulnlab",
    "vulnlab/hints",
    "vulnlab/notebook",
    "sentinel",
    "sentinel/hints",
    "sentinel/evaluation",
    "soc/workspace",
    "soc/hints",
    "phishguard",
    "phishguard/history",
    "defensive-learning",
    "briefing-analysis",
    "watchlists",
    "objectives",
    "reviews",
    "cves",
    "retention",
    "notebook",
    "monitoring",
    "epss",
    "vulnerability-context",
    "attack",
    "ai",
    "threatlens",
  ]) {
    const response = await request.post("/api/" + endpoint, {
      headers: {
        origin: new URL(baseURL!).origin,
        "content-type": "application/json",
      },
      data: Buffer.from("{"),
    });
    expect(response.status(), endpoint).toBe(400);
    expect(response.headers()["connection"], endpoint).toBe("close");
  }
});
