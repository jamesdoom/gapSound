import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import { AcademyError } from "@/services/academy";
import {
  readAcademyStudy,
  academyStudyOptions,
  updateAcademyStudy,
} from "@/services/academy-study";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
function failure(e: unknown) {
  return NextResponse.json(
    {
      error:
        e instanceof AcademyError
          ? e.message
          : e instanceof z.ZodError
            ? "Invalid study fields, dates or source selection"
            : "Academy study data unavailable. Existing records are preserved.",
    },
    {
      status:
        e instanceof AcademyError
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
      p.has("kind")
        ? await academyStudyOptions({
            labId: p.get("labId"),
            kind: p.get("kind"),
            query: p.get("q") ?? "",
            page: p.get("page") ?? 1,
          })
        : await readAcademyStudy({
            labId: p.get("labId"),
            page: p.get("page") ?? 1,
            historyPage: p.get("historyPage") ?? 1,
            reviewPage: p.get("reviewPage") ?? 1,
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
  let value;
  try {
    value = await boundedJson(request);
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON or request exceeds 32 KiB" },
      { status: 400, headers: { ...headers, Connection: "close" } },
    );
  }
  try {
    return NextResponse.json(await updateAcademyStudy(value), { headers });
  } catch (e) {
    return failure(e);
  }
}
