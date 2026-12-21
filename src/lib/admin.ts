import "server-only";
import { ROOM_SUMMARY_JOIN } from "./booking-sql";
import { dbQuery } from "./db";
import { getAdminHostSubmissions, type AdminHostSubmission } from "./host";
import type { Booking, HotelType } from "./types";

export type AdminBooking = Booking & {
  userEmail?: string;
  userId?: string;
};

type AdminBookingRow = {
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
  user_id: string | null;
  user_email: string | null;
};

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

export async function getAdminBookings(): Promise<AdminBooking[]> {
  const rows = await dbQuery<AdminBookingRow>(
    `select b.id, b.code, h.name as hotel_name, h.slug as hotel_slug,
            coalesce(items.room_name, '') as room_name,
            b.check_in, b.check_out, b.nights, b.guests, b.rooms, b.total, b.status,
            b.guest_name, coalesce(b.guest_email, '') as guest_email, b.guest_phone, b.source, b.created_at,
            b.refund_total, b.refundable, b.cancelled_at, b.user_id, u.email as user_email
     from bookings b
     join hotels h on h.id = b.hotel_id
     ${ROOM_SUMMARY_JOIN}
     left join users u on u.id = b.user_id
     order by b.created_at desc
     limit 500`,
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
    userId: row.user_id ?? undefined,
    userEmail: row.user_email ?? undefined,
  }));
}

export type AdminUser = {
  id: string;
  email: string;
  fullName: string;
  role: "customer" | "host" | "admin" | "partner";
  createdAt: string;
  bookings: number;
  spend: number;
  lastBooking: string | null;
};

export async function getAdminUsers(): Promise<AdminUser[]> {
  const rows = await dbQuery<{
    id: string;
    email: string;
    full_name: string;
    role: AdminUser["role"];
    created_at: string | Date;
    bookings: number;
    spend: string;
    last_booking: string | Date | null;
  }>(
    `select u.id, u.email, u.full_name, u.role, u.created_at,
            count(b.id)::int as bookings,
            coalesce(sum(b.total) filter (where b.status in ('confirmed','completed')), 0)::bigint as spend,
            max(b.created_at) as last_booking
     from users u
     left join bookings b on b.user_id = u.id
     group by u.id
     order by u.created_at desc
     limit 300`,
  );

  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    bookings: row.bookings,
    spend: Number(row.spend),
    lastBooking: dateTimeValue(row.last_booking),
  }));
}

export type AdminReview = {
  id: string;
  hotelName: string;
  hotelSlug: string;
  author: string;
  country: string;
  score: number;
  title: string;
  body: string;
  stayDate: string;
  hidden: boolean;
  createdAt: string;
};

export async function getAdminReviews(): Promise<AdminReview[]> {
  const rows = await dbQuery<{
    id: string;
    hotel_name: string;
    hotel_slug: string;
    author: string;
    country: string;
    score: string;
    title: string;
    body: string;
    stay_date: string | Date;
    hidden: boolean;
    created_at: string | Date;
  }>(
    `select r.id, h.name as hotel_name, h.slug as hotel_slug, r.author, r.country, r.score,
            r.title, r.body, r.stay_date, r.hidden, r.created_at
     from reviews r
     join hotels h on h.id = r.hotel_id
     order by r.hidden desc, r.created_at desc
     limit 300`,
  );

  return rows.map((row) => ({
    id: row.id,
    hotelName: row.hotel_name,
    hotelSlug: row.hotel_slug,
    author: row.author,
    country: row.country,
    score: Number(row.score),
    title: row.title,
    body: row.body,
    stayDate: dateValue(row.stay_date),
    hidden: row.hidden,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  }));
}

export type AdminAuditEntry = {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  actorName: string | null;
  actorEmail: string | null;
};

export async function getAdminAudit(limit = 200): Promise<AdminAuditEntry[]> {
  const rows = await dbQuery<{
    id: string;
    action: string;
    entity_type: string;
    entity_id: string | null;
    metadata: unknown;
    created_at: string | Date;
    actor_name: string | null;
    actor_email: string | null;
  }>(
    `select a.id, a.action, a.entity_type, a.entity_id, a.metadata, a.created_at,
            u.full_name as actor_name, u.email as actor_email
     from admin_audit_log a
     left join users u on u.id = a.actor_id
     order by a.created_at desc
     limit $1`,
    [limit],
  );

  return rows.map((row) => ({
    id: String(row.id),
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    metadata:
      row.metadata && typeof row.metadata === "object"
        ? (row.metadata as Record<string, unknown>)
        : {},
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    actorName: row.actor_name,
    actorEmail: row.actor_email,
  }));
}

export type AdminDashboardData = {
  counts: {
    hotelsLive: number;
    hotelsTotal: number;
    bookings: number;
    users: number;
    reviews: number;
    pendingSubmissions: number;
    cancelled: number;
    revenue: number;
  };
  monthly: { month: string; label: string; bookings: number; revenue: number }[];
  recentBookings: AdminBooking[];
  topHotels: { id: string; name: string; slug: string; city: string; type: HotelType; rating: number; reviews: number }[];
  pending: AdminHostSubmission[];
};

export async function getAdminDashboardData(): Promise<AdminDashboardData> {
  const [countsRows, monthlyRows, recentBookings, topRows, submissions] = await Promise.all([
    dbQuery<{
      hotels_live: number;
      hotels_total: number;
      bookings: number;
      users: number;
      reviews: number;
      pending_submissions: number;
      cancelled: number;
      revenue: number;
    }>(
      `select
         (select count(*) from hotels where status = 'live')::int as hotels_live,
         (select count(*) from hotels)::int as hotels_total,
         (select count(*) from bookings where status not in ('pending_payment','expired','unfulfillable'))::int as bookings,
         (select count(*) from users)::int as users,
         (select count(*) from reviews)::int as reviews,
         (select count(*) from host_properties where status = 'in_review')::int as pending_submissions,
         (select count(*) from bookings where status = 'cancelled')::int as cancelled,
         (select coalesce(sum(total), 0) from bookings where status in ('confirmed','completed'))::bigint as revenue`,
    ),
    dbQuery<{ month: string; bookings: number; revenue: number }>(
      `select to_char(m, 'YYYY-MM') as month,
              (count(b.id) filter (where b.status not in ('pending_payment','expired','unfulfillable')))::int as bookings,
              coalesce(sum(b.total) filter (where b.status in ('confirmed','completed')), 0)::bigint as revenue
       from generate_series(
         date_trunc('month', now()) - interval '11 months',
         date_trunc('month', now()),
         interval '1 month'
       ) m
       left join bookings b on date_trunc('month', b.created_at) = m
       group by m
       order by m`,
    ),
    getAdminBookings(),
    dbQuery<{
      id: string;
      name: string;
      slug: string;
      city: string;
      type: HotelType;
      rating: string;
      reviews: number;
    }>(
      `select h.id, h.name, h.slug, d.name as city, h.type, h.rating,
              (select count(*) from reviews r where r.hotel_id = h.id and r.hidden = false)::int as reviews
       from hotels h
       join destinations d on d.id = h.destination_id
       where h.status = 'live'
       order by h.rating desc, reviews desc
       limit 6`,
    ),
    getAdminHostSubmissions(),
  ]);

  const counts = countsRows[0];
  return {
    counts: {
      hotelsLive: counts.hotels_live,
      hotelsTotal: counts.hotels_total,
      bookings: counts.bookings,
      users: counts.users,
      reviews: counts.reviews,
      pendingSubmissions: counts.pending_submissions,
      cancelled: counts.cancelled,
      revenue: Number(counts.revenue),
    },
    monthly: monthlyRows.map((row) => {
      const month = Number(row.month.slice(5, 7));
      return {
        month: row.month,
        label: `T${month}`,
        bookings: row.bookings,
        revenue: Number(row.revenue),
      };
    }),
    recentBookings: recentBookings.slice(0, 8),
    topHotels: topRows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      city: row.city,
      type: row.type,
      rating: Number(row.rating),
      reviews: row.reviews,
    })),
    pending: submissions.filter((item) => item.status === "in_review").slice(0, 6),
  };
}
