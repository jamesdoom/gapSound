import { VulnLabError } from "@/services/vulnlab";
import { SentinelError } from "@/services/sentinel";
import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import { RecallError } from "@/services/recall";
import { SocError } from "@/services/soc";
import { PhishguardHistoryError } from "@/services/phishguard-history";
import {
  readDefensiveLearning,
  readDefensiveConnection,
  updateDefensiveLearning,
  DefensiveLearningError,
} from "@/services/defensive-learning";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
function failure(e: unknown) {
  const known =
    e instanceof VulnLabError ||
    e instanceof SentinelError ||
    e instanceof DefensiveLearningError ||
    e instanceof RecallError ||
    e instanceof SocError ||
    e instanceof PhishguardHistoryError;
  return NextResponse.json(
    {
      error: known
        ? e.message
        : e instanceof z.ZodError
          ? "Invalid defensive study source, draft or review fields."
          : "Defensive learning unavailable. Existing records and your draft are preserved.",
    },
    { status: known ? e.status : e instanceof z.ZodError ? 400 : 503, headers },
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
  const no = local(request);
  if (no) return no;
  try {
    const p = new URL(request.url).searchParams;
    return NextResponse.json(
      p.has("id")
        ? await readDefensiveConnection({ id: p.get("id") })
        : await readDefensiveLearning({
            kind: p.get("kind") ?? "soc-case",
            page: p.get("page") ?? 1,
            deckPage: p.get("deckPage") ?? 1,
            connectionPage: p.get("connectionPage") ?? 1,
          }),
      { headers },
    );
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  const no = local(request);
  if (no) return no;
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
    return NextResponse.json(await updateDefensiveLearning(input), { headers });
  } catch (e) {
    return failure(e);
  }
}
