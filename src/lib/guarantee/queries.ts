import "server-only";
import { dbQuery } from "../db";
const iso = (value: Date | string | null) => (value ? new Date(value).toISOString() : null);

export type IncidentView = {
  id: string;
  kind: "TRANSPORT" | "DOUBLE_BOOKED";
  type: string;
  status: "OPEN" | "VERIFIED" | "RESOLVED" | "CLOSED";
  resolution: string | null;
  bookingId: string | null;
  bookingCode: string | null;
  guestName: string | null;
  guestPhone: string | null;
  hotelName: string | null;
  partnerName: string | null;
  route: string | null;
  pickupTime: string | null;
  landingTime: string | null;
  arrivedAt: string | null;
  tripStatus: string | null;
  roomName: string | null;
  checkIn: string | null;
  checkOut: string | null;
  itemAmount: number;
  offeredRoomName: string | null;
  offeredHotelName: string | null;
  costBearer: string | null;
  costAmount: number;
  penalty: number;
  refundAmount: number;
  compensation: number;
  reporter: string | null;
  note: string | null;
  dueAt: string;
  overdue: boolean;
  createdAt: string;
  partnerViolations: number | null;
  doubleBookingCount: number | null;
};

type Row = {
  id: string; kind: IncidentView["kind"]; type: string; status: IncidentView["status"]; resolution: string | null;
  booking_id: string | null; code: string | null; guest_name: string | null; guest_phone: string | null;
  hotel_name: string | null; partner_name: string | null; route: string | null;
  pickup_time: Date | null; landing_time: Date | null; arrived_at: Date | null; trip_status: string | null;
  room_name: string | null; check_in: string | null; check_out: string | null; item_amount: number | null;
  offered_room: string | null; offered_hotel: string | null;
  cost_bearer: string | null; cost_amount: number; penalty: number; refund_amount: number; compensation: number;
  details: Record<string, unknown>; reporter_role: string | null;
  due_at: Date; created_at: Date; violation_count: number | null; double_booking_count: number | null;
};

/** Incidents for the admin queue: open and verified first, the oldest deadline at the top. */
export async function listIncidents(limit = 200): Promise<IncidentView[]> {
  const rows = await dbQuery<Row>(
    `select n.id, n.kind, n.type, n.status, n.resolution, n.booking_id, b.code, b.guest_name, b.guest_phone,
            h.name as hotel_name, p.name as partner_name,
            case when rf.id is not null then rf.origin || ' → ' || rf.destination end as route,
            t.pickup_time, t.landing_time, t.arrived_at, t.status as trip_status,
            rt.name as room_name, i.check_in::text as check_in, i.check_out::text as check_out,
            (i.line_total + i.tax_total) as item_amount,
            ort.name as offered_room, oh.name as offered_hotel,
            n.cost_bearer, n.cost_amount, n.penalty, n.refund_amount, n.compensation, n.details,
            ru.role as reporter_role, n.due_at, n.created_at, p.violation_count, h.double_booking_count
     from incidents n
     left join bookings b on b.id = n.booking_id
     left join booking_items i on i.id = n.item_id
     left join hotels h on h.id = n.hotel_id
     left join trips t on t.id = n.trip_id
     left join partners p on p.id = t.partner_id
     left join route_fares rf on rf.id = i.route_fare_id
     left join room_types rt on rt.id = i.room_type_id
     left join room_types ort on ort.id = n.offered_room_type_id
     left join hotels oh on oh.id = ort.hotel_id
     left join users ru on ru.id = n.reported_by
     order by (n.status in ('OPEN', 'VERIFIED')) desc, n.due_at, n.created_at desc
     limit $1`,
    [limit],
  );
  const now = Date.now();
  return rows.map((row) => ({
    id: row.id, kind: row.kind, type: row.type, status: row.status, resolution: row.resolution,
    bookingId: row.booking_id, bookingCode: row.code, guestName: row.guest_name, guestPhone: row.guest_phone,
    hotelName: row.hotel_name, partnerName: row.partner_name, route: row.route,
    pickupTime: iso(row.pickup_time), landingTime: iso(row.landing_time), arrivedAt: iso(row.arrived_at),
    tripStatus: row.trip_status, roomName: row.room_name, checkIn: row.check_in, checkOut: row.check_out,
    itemAmount: Number(row.item_amount ?? 0), offeredRoomName: row.offered_room, offeredHotelName: row.offered_hotel,
    costBearer: row.cost_bearer, costAmount: row.cost_amount, penalty: row.penalty, refundAmount: row.refund_amount,
    compensation: row.compensation, reporter: row.reporter_role ?? "system",
    note: typeof row.details?.note === "string" ? row.details.note : null,
    dueAt: new Date(row.due_at).toISOString(),
    overdue: (row.status === "OPEN" || row.status === "VERIFIED") && new Date(row.due_at).getTime() < now,
    createdAt: new Date(row.created_at).toISOString(),
    partnerViolations: row.violation_count, doubleBookingCount: row.double_booking_count,
  }));
}

export type GuestIncident = {
  id: string;
  type: string;
  status: IncidentView["status"];
  resolution: string | null;
  itemId: string | null;
  refundAmount: number;
  compensation: number;
  offeredRoomName: string | null;
  offeredHotelName: string | null;
};

/** What the guest sees about the incidents of a booking, including a room waiting for an answer. */
export async function loadBookingIncidents(bookingId: string): Promise<GuestIncident[]> {
  const rows = await dbQuery<{
    id: string; type: string; status: IncidentView["status"]; resolution: string | null; item_id: string | null;
    refund_amount: number; compensation: number; offered_room: string | null; offered_hotel: string | null;
  }>(
    `select n.id, n.type, n.status, n.resolution, n.item_id, n.refund_amount, n.compensation,
            ort.name as offered_room, oh.name as offered_hotel
     from incidents n
     left join room_types ort on ort.id = n.offered_room_type_id
     left join hotels oh on oh.id = ort.hotel_id
     where n.booking_id = $1
     order by n.created_at desc`,
    [bookingId],
  );
  return rows.map((row) => ({
    id: row.id, type: row.type, status: row.status, resolution: row.resolution, itemId: row.item_id,
    refundAmount: row.refund_amount, compensation: row.compensation,
    offeredRoomName: row.offered_room, offeredHotelName: row.offered_hotel,
  }));
}
