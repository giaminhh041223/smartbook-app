import { NextResponse } from "next/server";
import { UUID, guard, readJson, respond } from "@/lib/transport/api";
import { TransportError } from "@/lib/transport";
import { reportTransportIncident } from "@/lib/guarantee/transport";
import { assignTrip, completeTrip, declineTrip, markArrived } from "@/lib/transport/trips";

export const runtime = "nodejs";

/** UC-07: the partner answers a trip request, then reports arrival and completion. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guard(request, "partner", "partner-trip");
  if (!guarded.ok) return guarded.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid_trip" }, { status: 400 });
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });

  const base = { tripId: id, partnerId: guarded.partnerId!, actorId: guarded.user.id };
  const action = String(body.action ?? "");
  return respond("partner/trips", async () => {
    switch (action) {
      case "assign": {
        const vehicleId = String(body.vehicleId ?? "");
        const driverId = String(body.driverId ?? "");
        if (!UUID.test(vehicleId) || !UUID.test(driverId)) throw new TransportError("invalid_assignment", 400);
        return { trip: await assignTrip({ ...base, vehicleId, driverId }) };
      }
      case "decline": {
        const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 300) : "";
        return { trip: await declineTrip({ ...base, reason: reason || null }) };
      }
      case "guest_absent": {
        // UC-09 4.4: the guest did not come; the admin checks the waiting time before closing the ride.
        const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) : null;
        return {
          incident: await reportTransportIncident({
            tripId: id,
            type: "GUEST_NO_SHOW",
            actor: { id: guarded.user.id, role: "partner", partnerId: guarded.partnerId },
            note,
          }),
        };
      }
      case "arrived":
        return { trip: await markArrived(base) };
      case "complete":
        return { trip: await completeTrip(base) };
      default:
        throw new TransportError("invalid_action", 400);
    }
  });
}
