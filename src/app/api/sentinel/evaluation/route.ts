import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import { SentinelError } from "@/services/sentinel";
import {
  readSentinelEvaluation,
  readSentinelEvaluationVersion,
  saveSentinelEvaluation,
} from "@/services/sentinel-evaluation";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
function failure(e: unknown) {
  return NextResponse.json(
    {
      error:
        e instanceof SentinelError
          ? e.message
          : e instanceof z.ZodError
            ? "Invalid evaluation fields or query"
            : "Sentinel evaluation unavailable. Saved versions are preserved.",
    },
    {
      status:
        e instanceof SentinelError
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
    if ([...p.keys()].some((k) => p.getAll(k).length !== 1))
      throw new SentinelError("Duplicate evaluation query field", 400);
    const input = Object.fromEntries(p);
    return NextResponse.json(
      p.has("version")
        ? await readSentinelEvaluationVersion(input)
        : await readSentinelEvaluation(input),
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
    return NextResponse.json(await saveSentinelEvaluation(input), { headers });
  } catch (e) {
    return failure(e);
  }
}
