import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import { briefingAnalysisAction } from "@/lib/briefing-analysis";
import {
  BriefingAnalysisError,
  prepareBriefingAnalysis,
  reviewBriefingAnalysis,
} from "@/services/briefing-analysis";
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
    input = briefingAnalysisAction.parse(await boundedJson(request));
  } catch {
    return NextResponse.json(
      { error: "Invalid briefing analysis action or request exceeds 32 KiB" },
      { status: 400, headers: { ...headers, Connection: "close" } },
    );
  }
  try {
    const value =
      input.action === "preview"
        ? await prepareBriefingAnalysis(input)
        : await reviewBriefingAnalysis(input, undefined, {
            signal: request.signal,
          });
    return NextResponse.json(value, { headers });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof BriefingAnalysisError
            ? error.message
            : error instanceof z.ZodError
              ? "Invalid analysis request"
              : "Briefing analysis unavailable. The saved briefing is preserved.",
      },
      {
        status:
          error instanceof BriefingAnalysisError
            ? error.status
            : error instanceof z.ZodError
              ? 400
              : 503,
        headers,
      },
    );
  }
}
