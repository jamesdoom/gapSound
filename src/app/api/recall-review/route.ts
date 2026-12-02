import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import { RecallError } from "@/services/recall";
import { readReview, updateReview } from "@/services/recall-review";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
function failure(e: unknown) {
  return NextResponse.json(
    {
      error:
        e instanceof RecallError
          ? e.message
          : e instanceof z.ZodError
            ? "Invalid review fields or query"
            : "Review unavailable. Saved progress and history are preserved.",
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
      await readReview({
        deckId: p.get("deckId") ?? undefined,
        page: z.coerce
          .number()
          .int()
          .min(1)
          .max(2500)
          .parse(p.get("page") ?? 1),
      }),
      { headers },
    );
  } catch (e) {
    return failure(e);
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
  let value;
  try {
    value = await boundedJson(request);
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON or request exceeds 32 KiB" },
      { status: 400, headers: { ...headers, Connection: "close" } },
    );
  }
  try {
    return NextResponse.json(await updateReview(value), { headers });
  } catch (e) {
    return failure(e);
  }
}
