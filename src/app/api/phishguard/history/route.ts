import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import { PhishguardError } from "@/services/phishguard";
import {
  readPhishguardHistory,
  readPhishguardAnalysis,
  readPhishguardReport,
  updatePhishguardHistory,
  PhishguardHistoryError,
} from "@/services/phishguard-history";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
function failed(e: unknown) {
  return NextResponse.json(
    {
      error:
        e instanceof PhishguardHistoryError || e instanceof PhishguardError
          ? e.message
          : e instanceof z.ZodError
            ? "Invalid PhishGuard retained content or review fields."
            : "PhishGuard history unavailable. Saved records and your draft are preserved.",
    },
    {
      status:
        e instanceof PhishguardHistoryError
          ? e.status
          : e instanceof PhishguardError || e instanceof z.ZodError
            ? 400
            : 503,
      headers,
    },
  );
}
function local(request: Request) {
  try {
    validateRequest(request);
    return null;
  } catch {
    return NextResponse.json(
      { error: "Local same-origin access required" },
      { status: 403, headers },
    );
  }
}
export async function GET(request: Request) {
  const rejection = local(request);
  if (rejection) return rejection;
  try {
    const p = new URL(request.url).searchParams;
    if (p.has("id") && p.has("reportId"))
      throw new PhishguardHistoryError(
        "Select an analysis or a report, not both.",
        400,
      );
    return NextResponse.json(
      p.has("id")
        ? await readPhishguardAnalysis({ id: p.get("id") })
        : p.has("reportId")
          ? await readPhishguardReport({ id: p.get("reportId") })
          : await readPhishguardHistory({
              page: p.get("page") ?? 1,
              reportPage: p.get("reportPage") ?? 1,
            }),
      { headers },
    );
  } catch (e) {
    return failed(e);
  }
}
export async function POST(request: Request) {
  const rejection = local(request);
  if (rejection) return rejection;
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
    return NextResponse.json(await updatePhishguardHistory(input), { headers });
  } catch (e) {
    return failed(e);
  }
}
