import { NextResponse } from "next/server";
import { createWalkInBooking } from "@/lib/frontdesk";
import { GuaranteeError } from "@/lib/guarantee/policy";
import { UUID, guard, readJson, respond } from "@/lib/transport/api";

export const runtime = "nodejs";

/** UC-06: a walk-in or phone booking made by the receptionist. */
export async function POST(request: Request) {
  const guarded = await guard(request, "host", "host-front-desk");
  if (!guarded.ok) return guarded.response;
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  const roomTypeId = String(body.roomTypeId ?? "");
  if (!UUID.test(roomTypeId)) return NextResponse.json({ error: "invalid_room" }, { status: 400 });
  const channel = body.channel === "PHONE" ? "PHONE" : "WALK_IN";
  const waitlistId = typeof body.waitlistId === "string" && UUID.test(body.waitlistId) ? body.waitlistId : null;
  const guest = (body.guest ?? {}) as Record<string, unknown>;
  return respond("host/front-desk/bookings", async () => {
    if (typeof guest !== "object") throw new GuaranteeError("invalid_guest", 400);
    return {
      booking: await createWalkInBooking({
        hostId: guarded.user.id,
        roomTypeId,
        quantity: Number(body.quantity ?? 1),
        checkIn: String(body.checkIn ?? ""),
        checkOut: String(body.checkOut ?? ""),
        guests: Number(body.guests ?? 1),
        guest: {
          name: String(guest.name ?? ""),
          phone: String(guest.phone ?? ""),
          email: typeof guest.email === "string" ? guest.email : null,
        },
        channel,
        waitlistId,
      }),
    };
  }, 201);
}
