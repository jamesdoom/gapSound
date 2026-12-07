import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import { readVulnLab, updateVulnLab, VulnLabError } from "@/services/vulnlab";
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
            ? "Invalid VulnLab scenario or answer fields"
            : "VulnLab unavailable. Saved cases are preserved.",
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
    if (
      [...p.keys()].some(
        (key) => !["id", "page"].includes(key) || p.getAll(key).length !== 1,
      )
    )
      throw new VulnLabError("Unknown or duplicate VulnLab query field", 400);
    return NextResponse.json(
      await readVulnLab({
        id: p.get("id") ?? undefined,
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
    return NextResponse.json(await updateVulnLab(input), { headers });
  } catch (e) {
    return failure(e);
  }
}
