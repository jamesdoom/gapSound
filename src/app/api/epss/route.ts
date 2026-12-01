import { NextResponse } from "next/server";
import { epssAction } from "@/lib/epss";
import { boundedJson, validateRequest } from "@/lib/security";
import { lookupEpss, EpssError } from "@/services/epss";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    validateRequest(request);
  } catch {
    return NextResponse.json(
      { error: "Local same-origin access required" },
      { status: 403 },
    );
  }
  let input;
  try {
    input = epssAction.parse(await boundedJson(request));
  } catch {
    return NextResponse.json(
      { error: "Invalid EPSS action or request exceeds 32 KiB" },
      { status: 400, headers: { Connection: "close" } },
    );
  }
  try {
    return NextResponse.json(await lookupEpss(input));
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof EpssError
            ? error.message
            : "EPSS lookup unavailable. Check database setup and retry.",
      },
      { status: error instanceof EpssError ? error.status : 503 },
    );
  }
}
