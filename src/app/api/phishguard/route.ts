import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import { analyzePhishguard, PhishguardError } from "@/services/phishguard";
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
    return NextResponse.json(analyzePhishguard(input), { headers });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof PhishguardError
            ? e.message
            : e instanceof z.ZodError
              ? "Invalid or oversized sanitized text. Confirm sanitization and check the field limits."
              : "Local analysis unavailable. Your pasted draft is preserved.",
      },
      {
        status:
          e instanceof PhishguardError || e instanceof z.ZodError ? 400 : 503,
        headers,
      },
    );
  }
}
