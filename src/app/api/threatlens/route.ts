import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import { threatAction } from "@/lib/threatlens";
import {
  ThreatLensError,
  prepareThreatLens,
  reviewThreatLens,
  reviewSavedThreatLens,
  saveThreatLens,
  readThreatLens,
  listThreatLens,
} from "@/services/threatlens";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
function failure(error: unknown) {
  return NextResponse.json(
    {
      error:
        error instanceof ThreatLensError
          ? error.message
          : error instanceof z.ZodError
            ? "Invalid ThreatLens request"
            : "ThreatLens unavailable. Check database setup and retry.",
    },
    {
      status:
        error instanceof ThreatLensError
          ? error.status
          : error instanceof z.ZodError
            ? 400
            : 503,
    },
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
    const params = new URL(request.url).searchParams;
    if (params.has("id")) {
      const saved = await readThreatLens(params.get("id"));
      return NextResponse.json(saved, {
        headers: {
          "Cache-Control": "no-store",
          ...(params.get("export") === "1"
            ? {
                "Content-Disposition": `attachment; filename="gapsound-threatlens-${saved.id}.json"`,
              }
            : {}),
        },
      });
    }
    return NextResponse.json(
      await listThreatLens({
        query: params.get("q") ?? "",
        page: params.get("page") ?? 1,
      }),
      { headers: { "Cache-Control": "no-store" } },
    );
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
    input = threatAction.parse(await boundedJson(request));
  } catch {
    return NextResponse.json(
      { error: "Invalid ThreatLens action or request exceeds 32 KiB" },
      { status: 400, headers: { Connection: "close" } },
    );
  }
  try {
    const result =
      input.action === "preview"
        ? await prepareThreatLens(input)
        : input.action === "review"
          ? await reviewThreatLens(input, undefined, { signal: request.signal })
          : input.action === "review-saved"
            ? await reviewSavedThreatLens(input)
            : await saveThreatLens(input);
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(error);
  }
}
