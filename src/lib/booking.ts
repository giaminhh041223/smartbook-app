import "server-only";
import type { PoolClient } from "pg";
import { addDaysISO, parseISODate } from "./format";

export type RoomRate = {
  price: number;
  taxRate: number;
  maxGuests: number;
  roomsLeft: number;
  refundable: boolean;
};

export class BookingError extends Error {
  constructor(
    public code: string,
    public status: number,
    public details?: Record<string, unknown>,
  ) {
    super(code);
  }
}

function nightsBetween(checkIn: string, checkOut: string) {
  const start = parseISODate(checkIn)?.getTime();
  const end = parseISODate(checkOut)?.getTime();
  if (start === undefined || end === undefined || end <= start) return 0;
  return Math.round((end - start) / 86_400_000);
}

export function stayDates(checkIn: string, checkOut: string) {
  const dates: string[] = [];
  let cursor = checkIn;
  while (cursor < checkOut && dates.length < 31) {
    dates.push(cursor);
    cursor = addDaysISO(cursor, 1);
  }
  return dates;
}

export async function reserveRoom(
  client: PoolClient,
  hotelId: string,
  roomTypeId: string,
  checkIn: string,
  checkOut: string,
  rooms: number,
  guests: number,
) {
  // Keep a host pause or edit from racing the reservation. Lock hotel before room.
  const hotel = await client.query(
    "select id from hotels where id = $1 and status = 'live' for share",
    [hotelId],
  );
  if (!hotel.rows[0]) throw new BookingError("room_not_found", 404);

  const roomRows = await client.query<{
    price: number;
    tax_rate: string;
    max_guests: number;
    rooms_left: number;
    refundable: boolean;
  }>(
    `select price, tax_rate, max_guests, rooms_left, refundable
     from room_types
     where id = $1 and hotel_id = $2
     for update`,
    [roomTypeId, hotelId],
  );
  const room = roomRows.rows[0];
  if (!room) throw new BookingError("room_not_found", 404);

  if (guests > room.max_guests * rooms) {
    throw new BookingError("guest_capacity_exceeded", 400);
  }

  const calendarRows = await client.query<{
    date: string;
    available: boolean;
    inventory: number | null;
  }>(
    `select date::text as date, available, inventory
     from calendar_days
     where room_type_id = $1 and date >= $2::date and date < $3::date`,
    [roomTypeId, checkIn, checkOut],
  );
  const calendar = new Map(calendarRows.rows.map((row) => [row.date, row]));

  const bookedRows = await client.query<{ date: string; booked: number }>(
    `select d::date::text as date, coalesce(sum(b.rooms), 0)::int as booked
     from generate_series($2::date, ($3::date - interval '1 day')::date, interval '1 day') d
     left join bookings b
       on b.room_type_id = $1
      and b.status in ('pending', 'confirmed')
      and b.check_in <= d::date
      and b.check_out > d::date
     group by d
     order by d`,
    [roomTypeId, checkIn, checkOut],
  );
  const booked = new Map(bookedRows.rows.map((row) => [row.date, row.booked]));

  for (const date of stayDates(checkIn, checkOut)) {
    const day = calendar.get(date);
    const inventory = day
      ? day.available
        ? (day.inventory ?? room.rooms_left)
        : 0
      : room.rooms_left;
    const remaining = inventory - (booked.get(date) ?? 0);
    if (remaining < rooms) {
      throw new BookingError("not_available", 409, {
        date,
        availableRooms: Math.max(0, remaining),
      });
    }
  }

  return {
    nights: nightsBetween(checkIn, checkOut),
    price: Number(room.price),
    taxRate: Number(room.tax_rate),
    maxGuests: room.max_guests,
    roomsLeft: room.rooms_left,
    refundable: room.refundable,
  } satisfies RoomRate & { nights: number };
}
