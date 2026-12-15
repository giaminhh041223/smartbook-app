import { NextResponse } from "next/server";
import { guard, readJson, respond } from "@/lib/transport/api";
import { addVehicle } from "@/lib/transport/admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const guarded = await guard(request, "partner", "partner-fleet");
  if (!guarded.ok) return guarded.response;
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  return respond("partner/vehicles", async () => ({ vehicle: await addVehicle(guarded.partnerId!, body) }), 201);
}
