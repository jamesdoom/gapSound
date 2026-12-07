import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import {
  readSentinel,
  updateSentinel,
  SentinelError,
} from "@/services/sentinel";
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
            ? "Invalid Sentinel scenario or answer fields"
            : "Sentinel unavailable. Saved cases are preserved.",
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
    if (
      [...p.keys()].some(
        (key) => !["id", "page"].includes(key) || p.getAll(key).length !== 1,
      )
    )
      throw new SentinelError("Unknown or duplicate Sentinel query field", 400);
    return NextResponse.json(
      await readSentinel({
        id: p.get("id") ?? undefined,
        page: p.get("page") ?? 1,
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
    return NextResponse.json(await updateSentinel(input), { headers });
  } catch (e) {
    return failure(e);
  }
}
