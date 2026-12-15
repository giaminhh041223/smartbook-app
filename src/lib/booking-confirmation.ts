import "server-only";
import { requireUser } from "./auth-server";
import { ROOM_SUMMARY_JOIN } from "./booking-sql";
import { dbQuery } from "./db";
import { todayISO } from "./format";
import type { Booking } from "./types";
import { type GuestIncident, loadBookingIncidents } from "./guarantee/queries";
import { type BookedRide, loadBookedRides } from "./transport/trips";

export type ConfirmationBooking = Pick<
  Booking,
  | "code" | "hotelName" | "roomName" | "checkIn" | "checkOut"
  | "nights" | "guests" | "rooms" | "total" | "status" | "guestName" | "guestEmail" | "expiresAt"
> & {
  id: string;
  paymentStatus: "PENDING" | "SUCCESS" | "FAILED" | null;
  refundAmount: number;
  /** Car transfers of the booking, with the driver once one is assigned. */
  rides: BookedRide[];
  /** Room items that can still be reported as unavailable at check-in (UC-12). */
  reportableRooms: { id: string; name: string; quantity: number }[];
  incidents: GuestIncident[];
};

export async function getBookingConfirmation(
  code: string | string[] | undefined,
): Promise<ConfirmationBooking | null> {
  if (typeof code !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(code)) return null;

  const user = await requireUser(`/booking/confirmation?code=${encodeURIComponent(code)}`);
  // A code identifies a booking, not its owner. An old stay can outlive the public listing.
  const rows = await dbQuery<Omit<ConfirmationBooking, "expiresAt" | "rides" | "reportableRooms" | "incidents"> & { expiresAt: Date | string | null }>(
    `select b.id, b.code, h.name as "hotelName", coalesce(items.room_name, '') as "roomName",
            b.check_in::text as "checkIn", b.check_out::text as "checkOut",
            b.nights, b.guests, b.rooms, b.total, b.status,
            b.guest_name as "guestName", coalesce(b.guest_email, '') as "guestEmail",
            b.expires_at as "expiresAt",
            (select p.status from payments p where p.booking_id = b.id
             order by p.created_at desc limit 1) as "paymentStatus",
            coalesce((select sum(r.amount) from refunds r
                      where r.booking_id = b.id and r.status <> 'NOT_REQUIRED'), 0)::int as "refundAmount"
     from bookings b
     join hotels h on h.id = b.hotel_id
     ${ROOM_SUMMARY_JOIN}
     where b.user_id = $1 and b.code = $2
     limit 1`,
    [user.id, code],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    ...row,
    expiresAt: row.expiresAt ? new Date(row.expiresAt).toISOString() : null,
    rides: await loadBookedRides(row.id),
    reportableRooms: await reportableRooms(row.id),
    incidents: await loadBookingIncidents(row.id),
  };
}

/** A guest finds a room missing at check-in, not before (UC-12 alternative 1a). */
async function reportableRooms(bookingId: string) {
  return dbQuery<{ id: string; name: string; quantity: number }>(
    `select i.id, rt.name, i.quantity
     from booking_items i join room_types rt on rt.id = i.room_type_id
     where i.booking_id = $1 and i.item_type = 'ROOM' and i.status = 'CONFIRMED'
       and i.check_in <= $2::date and i.check_out > $2::date
     order by i.created_at, i.id`,
    [bookingId, todayISO()],
  );
}
