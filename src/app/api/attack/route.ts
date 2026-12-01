import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import { attackAction } from "@/lib/attack";
import {
  AttackError,
  importAttack,
  listAttack,
  listAttackLinks,
  saveAttackLink,
} from "@/services/attack";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
function errorResponse(error: unknown) {
  return NextResponse.json(
    {
      error:
        error instanceof AttackError
          ? error.message
          : error instanceof z.ZodError
            ? "Invalid ATT&CK request"
            : "ATT&CK references unavailable. Check database setup and retry.",
    },
    {
      status:
        error instanceof AttackError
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
    const p = new URL(request.url).searchParams;
    const result = p.has("targetKind")
      ? await listAttackLinks({
          targetKind: p.get("targetKind"),
          targetId: p.get("targetId"),
        })
      : await listAttack({
          query: p.get("q") ?? "",
          kind: p.get("kind") ?? "",
          tactic: p.get("tactic") ?? "",
          inactive: p.get("inactive") === "true",
          page: p.get("page") ?? 1,
        });
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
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
    input = attackAction.parse(await boundedJson(request));
  } catch {
    return NextResponse.json(
      { error: "Invalid ATT&CK action or request exceeds 32 KiB" },
      { status: 400, headers: { Connection: "close" } },
    );
  }
  try {
    return NextResponse.json(
      input.action === "import"
        ? await importAttack()
        : await saveAttackLink(input),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
