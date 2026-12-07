import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import { revealSentinelHint, SentinelError } from "@/services/sentinel";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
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
    return NextResponse.json(await revealSentinelHint(input), { headers });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof SentinelError
            ? e.message
            : e instanceof z.ZodError
              ? "Invalid hint fields"
              : "Sentinel hints unavailable. Saved answers are preserved.",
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
}
