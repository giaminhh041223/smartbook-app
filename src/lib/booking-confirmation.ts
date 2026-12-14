import "server-only";
import { requireUser } from "./auth-server";
import { dbQuery } from "./db";
import type { Booking } from "./types";

export type ConfirmationBooking = Pick<
  Booking,
  | "code" | "hotelName" | "roomName" | "checkIn" | "checkOut"
  | "nights" | "guests" | "rooms" | "total" | "status" | "guestName" | "guestEmail"
>;

export async function getBookingConfirmation(
  code: string | string[] | undefined,
): Promise<ConfirmationBooking | null> {
  if (typeof code !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(code)) return null;

  const user = await requireUser(`/booking/confirmation?code=${encodeURIComponent(code)}`);
  // A code identifies a booking, not its owner. An old stay can outlive the public listing.
  const rows = await dbQuery<ConfirmationBooking>(
    `select b.code, h.name as "hotelName", r.name as "roomName",
            b.check_in::text as "checkIn", b.check_out::text as "checkOut",
            b.nights, b.guests, b.rooms, b.total, b.status,
            b.guest_name as "guestName", b.guest_email as "guestEmail"
     from bookings b
     join hotels h on h.id = b.hotel_id
     join room_types r on r.id = b.room_type_id
     where b.user_id = $1 and b.code = $2
     limit 1`,
    [user.id, code],
  );
  return rows[0] ?? null;
}
