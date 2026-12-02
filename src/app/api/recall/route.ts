import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import {
  RecallError,
  listRecall,
  readRecall,
  updateRecall,
  exportRecall,
} from "@/services/recall";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
function error(e: unknown) {
  return NextResponse.json(
    {
      error:
        e instanceof RecallError
          ? e.message
          : e instanceof z.ZodError
            ? "Invalid CyberRecall fields or query"
            : "CyberRecall unavailable. Existing records are preserved.",
    },
    {
      status:
        e instanceof RecallError
          ? e.status
          : e instanceof z.ZodError
            ? 400
            : 503,
      headers,
    },
  );
}
export async function GET(request: Request) {
  try {
    validateRequest(request);
  } catch {
    return NextResponse.json(
      { error: "Local same-origin access required" },
      { status: 403, headers },
    );
  }
  try {
    const p = new URL(request.url).searchParams;
    return NextResponse.json(
      p.get("export") === "1"
        ? await exportRecall(
            p.get("deckId") ?? "",
            p.get("cursor") ?? undefined,
          )
        : p.has("id")
          ? await readRecall(
              p.get("id")!,
              z.coerce
                .number()
                .int()
                .min(1)
                .max(25)
                .parse(p.get("page") ?? 1),
            )
          : await listRecall({
              kind: p.get("kind") ?? "deck",
              deckId: p.get("deckId") ?? undefined,
              query: p.get("q") ?? "",
              tag: p.get("tag") ?? "",
              state: p.get("state") ?? "active",
              page: p.get("page") ?? 1,
            }),
      { headers },
    );
  } catch (e) {
    return error(e);
  }
}
export async function POST(request: Request) {
  try {
    validateRequest(request);
  } catch {
    return NextResponse.json(
      { error: "Local same-origin access required" },
      { status: 403, headers },
    );
  }
  let input;
  try {
    input = await boundedJson(request);
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON or request exceeds 32 KiB" },
      { status: 400, headers: { ...headers, Connection: "close" } },
    );
  }
  try {
    return NextResponse.json(await updateRecall(input), { headers });
  } catch (e) {
    return error(e);
  }
}
