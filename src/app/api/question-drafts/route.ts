import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import { RecallError } from "@/services/recall";
import {
  listDraftSources,
  prepareQuestionDraft,
  saveQuestionDraft,
} from "@/services/question-drafts";
import { draftAction } from "@/lib/question-drafts";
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
            ? "Invalid source selection, review confirmation or card fields"
            : "Question drafts unavailable. Existing data is preserved.",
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
      await listDraftSources({
        kind: p.get("kind"),
        query: p.get("q") ?? "",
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
    const value = draftAction.parse(input);
    return NextResponse.json(
      value.action === "preview"
        ? await prepareQuestionDraft(value.selection)
        : await saveQuestionDraft(value),
      { headers },
    );
  } catch (e) {
    return failure(e);
  }
}
