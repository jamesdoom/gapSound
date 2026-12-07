import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import { VulnLabError } from "@/services/vulnlab";
import {
  readVulnLabNotebook,
  readVulnLabNotebookVersion,
  readVulnLabReport,
  updateVulnLabNotebook,
} from "@/services/vulnlab-notebook";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
function failure(e: unknown) {
  return NextResponse.json(
    {
      error:
        e instanceof VulnLabError
          ? e.message
          : e instanceof z.ZodError
            ? "Invalid notebook, line reference or report fields."
            : "VulnLab notebook unavailable. Saved versions and reports are preserved.",
    },
    {
      status:
        e instanceof VulnLabError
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
    if ([...p.keys()].some((k) => p.getAll(k).length !== 1))
      throw new VulnLabError("Duplicate notebook query field", 400);
    if (p.has("reportId")) {
      if (
        [...p.keys()].some(
          (k) => !["caseId", "reportId", "download"].includes(k),
        ) ||
        (p.has("download") && p.get("download") !== "1")
      )
        throw new VulnLabError("Invalid report query field", 400);
      const value = await readVulnLabReport({
        caseId: p.get("caseId"),
        reportId: p.get("reportId"),
      });
      return NextResponse.json(value, {
        headers: {
          ...headers,
          ...(p.has("download")
            ? {
                "Content-Disposition": `attachment; filename="gapsound-vulnlab-report-${value.report.id}.json"`,
              }
            : {}),
        },
      });
    }
    const input = Object.fromEntries(p);
    return NextResponse.json(
      p.has("version")
        ? await readVulnLabNotebookVersion(input)
        : await readVulnLabNotebook(input),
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
    return NextResponse.json(await updateVulnLabNotebook(input), { headers });
  } catch (e) {
    return failure(e);
  }
}
