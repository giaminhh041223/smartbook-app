import { NextResponse } from "next/server";
import { guard, readJson, respond } from "@/lib/transport/api";
import { createFare } from "@/lib/transport/admin";

export const runtime = "nodejs";

/** UC-11 steps 2 and 3: a route with a vehicle type and a fixed price. */
export async function POST(request: Request) {
  const guarded = await guard(request, "admin", "admin-transport");
  if (!guarded.ok) return guarded.response;
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  return respond("admin/route-fares", async () => ({ fare: await createFare(guarded.user.id, body) }), 201);
}
