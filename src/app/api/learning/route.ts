import { NextResponse } from "next/server";
import { validateRequest } from "@/lib/security";
import { readLearning } from "@/services/learning";
import { z } from "zod";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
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
      await readLearning({
        day: p.get("day"),
        page: p.get("page") ?? 1,
        topicPage: p.get("topicPage") ?? 1,
      }),
      { headers },
    );
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof z.ZodError
            ? "Invalid learning day or page"
            : "Learning data unavailable. Saved records are preserved.",
      },
      { status: e instanceof z.ZodError ? 400 : 503, headers },
    );
  }
}
