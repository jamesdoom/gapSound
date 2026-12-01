import { NextResponse } from "next/server";
import { boundedJson, validateRequest } from "@/lib/security";
import { monitorAction, monitorQuery } from "@/lib/cve-monitoring";
import { publisherNotices } from "@/lib/publisher-notices";
import {
  checkStoredCves,
  listMonitoredCves,
  reviewMonitoredCve,
  MonitorError,
} from "@/services/cve-monitoring";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function failure(error: unknown) {
  return NextResponse.json(
    {
      error:
        error instanceof MonitorError
          ? error.message
          : "Stored CVE monitoring unavailable. Run npm run db:migrate and retry.",
    },
    { status: error instanceof MonitorError ? error.status : 503 },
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
  const params = new URL(request.url).searchParams;
  const input = monitorQuery.safeParse({
    watchlistId: params.get("watchlist") || undefined,
    page: params.get("page") ?? 1,
    changesOnly: params.get("changes") !== "false",
  });
  if (!input.success)
    return NextResponse.json(
      { error: "Invalid monitoring filters" },
      { status: 400 },
    );
  try {
    return NextResponse.json(
      { ...(await listMonitoredCves(input.data)), publisherNotices },
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    return failure(error);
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
    input = monitorAction.parse(await boundedJson(request));
  } catch {
    return NextResponse.json(
      { error: "Invalid monitoring action or request exceeds 32 KiB" },
      { status: 400, headers: { Connection: "close" } },
    );
  }
  try {
    if (input.action === "check")
      return NextResponse.json(await checkStoredCves());
    await reviewMonitoredCve(input);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
