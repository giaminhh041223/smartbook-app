import "server-only";
import { ROOM_SUMMARY_JOIN } from "./booking-sql";
import { dbQuery } from "./db";
import { addDaysISO, todayISO } from "./format";
import type { Booking, HostProperty, HostRoom, HotelType } from "./types";

type HostPropertyRow = {
  id: string;
  name: string;
  type: HotelType;
  status: HostProperty["status"];
  address: string;
  city: string;
  completion: number;
  created_at: string | Date;
  description: string | null;
  images: unknown;
  amenities: unknown;
  policies: unknown;
  slug: string | null;
  rejection_reason: string | null;
  hotel_id: string | null;
  hotel_slug: string | null;
  hotel_status: string | null;
};

type HostRoomRow = {
  id: string;
  host_property_id: string;
  name: string;
  price: number;
  inventory: number;
  room_type_id: string | null;
  max_guests: number;
  size_m2: number;
  sort_order: number;
};

type HostBookingRow = {
  id: string;
  code: string;
  hotel_name: string;
  hotel_slug: string;
  room_name: string;
  check_in: string | Date;
  check_out: string | Date;
  nights: number;
  guests: number;
  rooms: number;
  total: number;
  status: Booking["status"];
  guest_name: string;
  guest_email: string;
  guest_phone: string | null;
  source: string;
  created_at: string | Date;
  refund_total: number;
  refundable: boolean;
  cancelled_at: string | Date | null;
};

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function policies(value: unknown) {
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    refundable: record.refundable === true,
    breakfast: record.breakfast === true,
    pets: record.pets === true,
  };
}

function dateValue(value: string | Date) {
  // pg builds DATE columns at local midnight: read the day with local getters, not toISOString().
  if (value instanceof Date) {
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return `${value.getFullYear()}-${month}-${day}`;
  }
  return String(value).slice(0, 10);
}

function dateTimeValue(value: string | Date | null) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

function mapRooms(rows: HostRoomRow[]): HostRoom[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    price: row.price,
    inventory: row.inventory,
    roomTypeId: row.room_type_id ?? undefined,
    maxGuests: row.max_guests,
    sizeM2: row.size_m2,
    sortOrder: row.sort_order,
  }));
}

function mapProperty(
  row: HostPropertyRow,
  rooms: HostRoomRow[],
): HostProperty {
  const policy = policies(row.policies);
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    status: row.status,
    address: row.address,
    city: row.city,
    completion: row.completion,
    rooms: mapRooms(rooms),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    description: row.description ?? undefined,
    images: stringArray(row.images),
    amenities: stringArray(row.amenities),
    slug: row.slug ?? undefined,
    hotelSlug: row.hotel_slug ?? undefined,
    rejectionReason: row.rejection_reason ?? undefined,
    refundable: policy.refundable,
    breakfast: policy.breakfast,
    pets: policy.pets,
  };
}

const PROPERTY_SELECT = `
  select hp.id, hp.name, hp.type, hp.status, hp.address, hp.city, hp.completion,
         hp.created_at, hp.description, hp.images, hp.amenities, hp.policies,
         hp.slug, hp.rejection_reason, hp.hotel_id, h.slug as hotel_slug, h.status as hotel_status
  from host_properties hp
  left join hotels h on h.id = hp.hotel_id
`;

async function roomsForProperties(propertyIds: string[]) {
  if (propertyIds.length === 0) return [];
  return dbQuery<HostRoomRow>(
    `select id, host_property_id, name, price, inventory, room_type_id,
            max_guests, size_m2, sort_order
     from host_rooms
     where host_property_id = any($1::uuid[])
     order by sort_order, created_at`,
    [propertyIds],
  );
}

export async function getHostProperties(userId: string): Promise<HostProperty[]> {
  const rows = await dbQuery<HostPropertyRow>(
    `${PROPERTY_SELECT} where hp.host_id = $1 order by hp.created_at desc`,
    [userId],
  );
  const rooms = await roomsForProperties(rows.map((row) => row.id));
  return rows.map((row) => mapProperty(row, rooms.filter((room) => room.host_property_id === row.id)));
}

export async function getHostProperty(userId: string, propertyId: string) {
  const rows = await dbQuery<HostPropertyRow>(
    `${PROPERTY_SELECT} where hp.id = $1 and hp.host_id = $2 limit 1`,
    [propertyId, userId],
  );
  const row = rows[0];
  if (!row) return null;
  const rooms = await roomsForProperties([row.id]);
  return mapProperty(row, rooms);
}

export async function getHostBookings(userId: string): Promise<Booking[]> {
  const rows = await dbQuery<HostBookingRow>(
    `select b.id, b.code, h.name as hotel_name, h.slug as hotel_slug,
            coalesce(items.room_name, '') as room_name,
            b.check_in, b.check_out, b.nights, b.guests, b.rooms, b.total, b.status,
            b.guest_name, coalesce(b.guest_email, '') as guest_email, b.guest_phone, b.source, b.created_at,
            b.refund_total, b.refundable, b.cancelled_at
     from bookings b
     join hotels h on h.id = b.hotel_id
     ${ROOM_SUMMARY_JOIN}
     join host_properties hp on hp.hotel_id = h.id
     where hp.host_id = $1
     order by b.created_at desc
     limit 300`,
    [userId],
  );

  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    hotelName: row.hotel_name,
    hotelSlug: row.hotel_slug,
    roomName: row.room_name,
    checkIn: dateValue(row.check_in),
    checkOut: dateValue(row.check_out),
    nights: row.nights,
    guests: row.guests,
    rooms: row.rooms,
    total: row.total,
    status: row.status,
    guestName: row.guest_name,
    guestEmail: row.guest_email,
    guestPhone: row.guest_phone ?? undefined,
    source: row.source,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    refundTotal: row.refund_total,
    refundable: row.refundable,
    cancelledAt: dateTimeValue(row.cancelled_at),
  }));
}

export type HostCalendarRow = {
  roomTypeId: string;
  date: string;
  available: boolean;
  inventory: number | null;
  price: number | null;
};

export async function getHostCalendar(userId: string) {
  const properties = await getHostProperties(userId);
  const roomTypeIds = properties.flatMap((property) =>
    property.rooms.map((room) => room.roomTypeId).filter((id): id is string => Boolean(id)),
  );
  const dates = Array.from({ length: 14 }, (_, index) => addDaysISO(todayISO(), index + 1));
  const rows =
    roomTypeIds.length > 0
      ? await dbQuery<{
          room_type_id: string;
          date: string;
          available: boolean;
          inventory: number | null;
          price: number | null;
        }>(
          `select room_type_id, date::text as date, available, inventory, price
           from calendar_days
           where room_type_id = any($1::uuid[]) and date >= $2::date and date <= $3::date`,
          [roomTypeIds, dates[0], dates[dates.length - 1]],
        )
      : [];

  const calendar = rows.map((row) => ({
    roomTypeId: row.room_type_id,
    date: row.date,
    available: row.available,
    inventory: row.inventory,
    price: row.price,
  }));

  return { properties, dates, calendar };
}

export type AdminHostSubmission = {
  id: string;
  name: string;
  type: HotelType;
  status: HostProperty["status"];
  city: string;
  address: string;
  description: string | null;
  createdAt: string;
  hostName: string;
  hostEmail: string;
  hotelSlug: string | null;
  rejectionReason: string | null;
  roomCount: number;
};

export async function getAdminHostSubmissions(): Promise<AdminHostSubmission[]> {
  const rows = await dbQuery<{
    id: string;
    name: string;
    type: HotelType;
    status: HostProperty["status"];
    city: string;
    address: string;
    description: string | null;
    created_at: string | Date;
    host_name: string;
    host_email: string;
    hotel_slug: string | null;
    rejection_reason: string | null;
    room_count: number;
  }>(
    `select hp.id, hp.name, hp.type, hp.status, hp.city, hp.address, hp.description,
            hp.created_at, u.full_name as host_name, u.email as host_email,
            h.slug as hotel_slug, hp.rejection_reason,
            (select count(*)::int from host_rooms hr where hr.host_property_id = hp.id) as room_count
     from host_properties hp
     join users u on u.id = hp.host_id
     left join hotels h on h.id = hp.hotel_id
     where hp.hotel_id is not null
     order by
       case hp.status when 'in_review' then 0 when 'rejected' then 1 when 'paused' then 2
         when 'live' then 3 else 4 end,
       hp.created_at desc
     limit 100`,
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    status: row.status,
    city: row.city,
    address: row.address,
    description: row.description,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    hostName: row.host_name,
    hostEmail: row.host_email,
    hotelSlug: row.hotel_slug,
    rejectionReason: row.rejection_reason,
    roomCount: row.room_count,
  }));
}
