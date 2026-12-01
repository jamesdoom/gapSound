import { NextResponse } from "next/server";
import { boundedJson, validateRequest } from "@/lib/security";
import { aiAction } from "@/lib/ai/contracts";
import {
  AiServiceError,
  readAiStatus,
  runAiSelfTest,
  saveAiPolicy,
} from "@/services/ai/service";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
function failure(error: unknown) {
  return NextResponse.json(
    {
      error:
        error instanceof AiServiceError
          ? error.message
          : "AI settings unavailable. Check database setup and retry.",
    },
    { status: error instanceof AiServiceError ? error.status : 503 },
  );
}
export async function GET(request: Request) {
  try {
    validateRequest(request);
  } catch {
    return NextResponse.json(
      { error: "Local same-origin access required" },
      { status: 403 },
    );
  }
  try {
    return NextResponse.json(await readAiStatus(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(error);
  }
}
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
    input = aiAction.parse(await boundedJson(request));
  } catch {
    return NextResponse.json(
      { error: "Invalid AI action or request exceeds 32 KiB" },
      { status: 400, headers: { Connection: "close" } },
    );
  }
  try {
    if (input.action === "self-test")
      return NextResponse.json(await runAiSelfTest(undefined, request.signal), {
        headers: { "Cache-Control": "no-store" },
      });
    const { action, ...policy } = input;
    void action;
    return NextResponse.json(await saveAiPolicy(policy));
  } catch (error) {
    return failure(error);
  }
}
