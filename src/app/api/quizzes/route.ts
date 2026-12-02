import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import { RecallError } from "@/services/recall";
import {
  listQuizzes,
  readQuiz,
  readQuizAttempts,
  updateQuiz,
  updateQuizAttempt,
} from "@/services/quizzes";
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
            ? "Invalid quiz, answer or review fields"
            : "Quizzes unavailable. Saved content and attempts are preserved.",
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
    const page = z.coerce
      .number()
      .int()
      .min(1)
      .max(1000)
      .parse(p.get("page") ?? 1);
    return NextResponse.json(
      p.get("mode") === "attempts"
        ? await readQuizAttempts({
            page,
            attemptId: p.get("attemptId") ?? undefined,
            eventPage: z.coerce
              .number()
              .int()
              .min(1)
              .max(2500)
              .parse(p.get("eventPage") ?? 1),
          })
        : p.has("id")
          ? await readQuiz(p.get("id")!, page)
          : await listQuizzes({
              query: p.get("q") ?? "",
              state: p.get("state") ?? "active",
              page,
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
    const envelope = z
      .object({ mode: z.enum(["author", "attempt"]), payload: z.unknown() })
      .strict()
      .parse(input);
    return NextResponse.json(
      envelope.mode === "author"
        ? await updateQuiz(envelope.payload)
        : await updateQuizAttempt(envelope.payload),
      { headers },
    );
  } catch (e) {
    return failure(e);
  }
}
