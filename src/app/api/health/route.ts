import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { dbQuery, hasDatabase } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = request.headers.get("x-request-id") ?? randomUUID();
  const startedAt = Date.now();
  let database = "not_configured";
  let status = "degraded";
  let httpStatus = 200;

  if (hasDatabase()) {
    try {
      await dbQuery("select 1");
      database = "ok";
      status = "ok";
    } catch (error) {
      database = "error";
      httpStatus = 503;
      console.error(
        JSON.stringify({
          level: "error",
          scope: "health",
          requestId,
          message: error instanceof Error ? error.message : "database check failed",
          timestamp: new Date().toISOString(),
        }),
      );
    }
  }

  return NextResponse.json(
    {
      status,
      database,
      databaseLatencyMs: Date.now() - startedAt,
      uptimeSeconds: Math.round(process.uptime()),
      version: "0.1.0",
      timestamp: new Date().toISOString(),
    },
    {
      status: httpStatus,
      headers: {
        "Cache-Control": "no-store",
        "X-Request-Id": requestId,
      },
    },
  );
}
