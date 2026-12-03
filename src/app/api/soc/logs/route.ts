import { NextResponse } from "next/server";
import { z } from "zod";
import { validateRequest } from "@/lib/security";
import { readSocLogs } from "@/services/soc-logs";
import { SocError } from "@/services/soc";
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
      await readSocLogs({
        caseId: p.get("caseId"),
        query: p.get("q") ?? "",
        kind: p.get("kind") ?? "",
        asset: p.get("asset") ?? "",
        outcome: p.get("outcome") ?? "",
        from: p.get("from") ?? "",
        to: p.get("to") ?? "",
        sort: p.get("sort") ?? "oldest",
        page: p.get("page") ?? 1,
      }),
      { headers },
    );
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof SocError
            ? e.message
            : e instanceof z.ZodError
              ? "Invalid SOC log filters. Use a valid ordered ISO time range with explicit UTC/offset, known options and bounded text."
              : "SOC logs unavailable. Saved cases are preserved.",
      },
      {
        status:
          e instanceof SocError
            ? e.status
            : e instanceof z.ZodError
              ? 400
              : 503,
        headers,
      },
    );
  }
}
