import { NextResponse } from "next/server";
import { reportDoubleBooked } from "@/lib/guarantee/rooms";
import { GuaranteeError, TRANSPORT_TYPES, type TransportType } from "@/lib/guarantee/policy";
import { reportTransportIncident } from "@/lib/guarantee/transport";
import { UUID, guard, readJson, respond } from "@/lib/transport/api";

export const runtime = "nodejs";

/** UC-09 / UC-12: the guest reports a late or missing car, or a room that is not available. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guard(request, "customer", "customer-incident");
  if (!guarded.ok) return guarded.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid_booking_id" }, { status: 400 });
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : null;
  const type = String(body.type ?? "");
  const actor = { id: guarded.user.id, role: "customer" };

  return respond("bookings/incidents", async () => {
    if (type === "DOUBLE_BOOKED") {
      const itemId = typeof body.itemId === "string" && UUID.test(body.itemId) ? body.itemId : null;
      return { incident: await reportDoubleBooked({ bookingId: id, actor, itemId, note }) };
    }
    if (!TRANSPORT_TYPES.includes(type as TransportType)) throw new GuaranteeError("invalid_type", 400);
    const tripId = String(body.tripId ?? "");
    if (!UUID.test(tripId)) throw new GuaranteeError("invalid_trip", 400);
    // The trip must belong to this booking, so one guest cannot report another's ride.
    return { incident: await reportTransportIncident({ tripId, type: type as TransportType, actor, note, bookingId: id }) };
  }, 201);
}
