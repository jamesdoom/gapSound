import { NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, validateRequest } from "@/lib/security";
import {
  AcademyError,
  listAcademy,
  readAcademy,
  updateAcademy,
} from "@/services/academy";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
function failure(error: unknown) {
  return NextResponse.json(
    {
      error:
        error instanceof AcademyError
          ? error.message
          : error instanceof z.ZodError
            ? "Invalid Academy fields, reference or filters"
            : "Academy unavailable. Check database setup and retry.",
    },
    {
      status:
        error instanceof AcademyError
          ? error.status
          : error instanceof z.ZodError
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
      p.has("id")
        ? await readAcademy(p.get("id"), p.get("page") ?? 1)
        : await listAcademy({
            query: p.get("q") ?? "",
            topic: p.get("topic") ?? "",
            difficulty: p.get("difficulty") ?? "",
            status: p.get("status") ?? "",
            archived: p.get("archived") ?? "active",
            page: p.get("page") ?? 1,
          }),
      { headers },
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
    return NextResponse.json(await updateAcademy(value), { headers });
  } catch (error) {
    return failure(error);
  }
}
