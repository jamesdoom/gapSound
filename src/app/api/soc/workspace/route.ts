import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import { SocError } from "@/services/soc";
import {
  readSocWorkspace,
  readSocWorkspaceVersion,
  readSocReport,
  updateSocWorkspace,
} from "@/services/soc-workspace";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
function failure(e: unknown) {
  return NextResponse.json(
    {
      error:
        e instanceof SocError
          ? e.message
          : e instanceof z.ZodError
            ? "Invalid investigation, reference or report fields."
            : "SOC investigation unavailable. Saved work and reports are preserved.",
    },
    {
      status:
        e instanceof SocError ? e.status : e instanceof z.ZodError ? 400 : 503,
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
    const p = new URL(request.url).searchParams,
      caseId = p.get("caseId");
    return NextResponse.json(
      p.has("reportId")
        ? await readSocReport({ caseId, reportId: p.get("reportId") })
        : p.has("version")
          ? await readSocWorkspaceVersion({ caseId, version: p.get("version") })
          : await readSocWorkspace({
              caseId,
              query: p.get("q") ?? "",
              source: p.get("source") ?? "curated",
              sourcePage: p.get("sourcePage") ?? 1,
              historyPage: p.get("historyPage") ?? 1,
              reportPage: p.get("reportPage") ?? 1,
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
    return NextResponse.json(await updateSocWorkspace(value), { headers });
  } catch (e) {
    return failure(e);
  }
}
