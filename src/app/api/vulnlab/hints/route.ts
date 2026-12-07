import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import { revealVulnLabHint, VulnLabError } from "@/services/vulnlab";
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
    return NextResponse.json(await revealVulnLabHint(input), { headers });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof VulnLabError
            ? e.message
            : e instanceof z.ZodError
              ? "Invalid hint fields"
              : "VulnLab hints unavailable. Saved answers are preserved.",
      },
      {
        status:
          e instanceof VulnLabError
            ? e.status
            : e instanceof z.ZodError
              ? 400
              : 503,
        headers,
      },
    );
  }
}
