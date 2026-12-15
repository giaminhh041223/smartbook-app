import { NextResponse } from "next/server";
import { dbQuery } from "@/lib/db";
import { offerReplacement, refundNoRoom, rejectDoubleBooking } from "@/lib/guarantee/rooms";
import { closeResolvedIncident, resolveTransportIncident } from "@/lib/guarantee/transport";
import { GuaranteeError } from "@/lib/guarantee/policy";
import { settleRefunds } from "@/lib/payments/service";
import { UUID, guard, readJson, respond } from "@/lib/transport/api";

export const runtime = "nodejs";

function money(value: unknown) {
  if (value === undefined || value === null || value === "") return undefined;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0) throw new GuaranteeError("invalid_amount", 400);
  return number;
}

/** UC-09 and UC-12: the admin confirms, rejects or settles an incident. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guarded = await guard(request, "admin", "admin-incident");
  if (!guarded.ok) return guarded.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid_incident" }, { status: 400 });
  const body = await readJson(request);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });

  const adminId = guarded.user.id;
  const action = String(body.action ?? "");
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";

  return respond("admin/incidents", async () => {
    const found = await dbQuery<{ kind: string }>("select kind from incidents where id = $1", [id]);
    if (!found[0]) throw new GuaranteeError("incident_not_found", 404);

    if (action === "close") return { incident: await closeResolvedIncident(id, adminId) };

    if (found[0].kind === "TRANSPORT") {
      if (action !== "confirm" && action !== "reject") throw new GuaranteeError("invalid_action", 400);
      const result = await resolveTransportIncident({
        incidentId: id, adminId, action, reason,
        taxiReimbursement: money(body.taxiReimbursement),
        compensation: money(body.compensation),
        penalty: money(body.penalty),
      });
      await settleRefunds(result.refundIds ?? []);
      return { result };
    }

    switch (action) {
      case "offer": {
        const roomTypeId = String(body.roomTypeId ?? "");
        if (!UUID.test(roomTypeId)) throw new GuaranteeError("invalid_room", 400);
        return { result: await offerReplacement({ incidentId: id, adminId, roomTypeId }) };
      }
      case "no_room": {
        const result = await refundNoRoom({ incidentId: id, adminId, compensation: money(body.compensation) });
        await settleRefunds(result.refundIds);
        return { result };
      }
      case "reject":
        return { result: await rejectDoubleBooking({ incidentId: id, adminId, reason }) };
      default:
        throw new GuaranteeError("invalid_action", 400);
    }
  });
}
