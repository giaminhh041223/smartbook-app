import { NextResponse } from "next/server";
import { closeWaitlistEntry } from "@/lib/frontdesk";
import { UUID, guard, readJson, respond } from "@/lib/transport/api";

export const runtime = "nodejs";

/** Removes a guest from the waitlist. Booking the offered room goes through the bookings route. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guard(request, "host", "host-front-desk");
  if (!guarded.ok) return guarded.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid_waitlist" }, { status: 400 });
  const body = (await readJson(request)) ?? {};
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 200) : null;
  return respond("host/front-desk/waitlist", async () => ({ entry: await closeWaitlistEntry({ hostId: guarded.user.id, id, reason }) }));
}
