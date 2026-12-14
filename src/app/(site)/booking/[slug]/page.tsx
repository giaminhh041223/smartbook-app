import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BookingForm } from "@/components/booking-form";
import { BookingSteps } from "@/components/booking-steps";
import { requireUser } from "@/lib/auth-server";
import { loadHotelBySlug } from "@/lib/data";
import { getRoomAvailability, hasDatabase } from "@/lib/db";
import { bookingHref, roomIssue, stayParams } from "@/lib/room-selection";
import { parseSearchQuery } from "@/lib/search";

type Params = Promise<{ slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const metadata = { title: "Đặt phòng" };

export default async function BookingPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const hotel = await loadHotelBySlug(slug);
  if (!hotel) notFound();
  // Older links may have qty only, or a stale search count alongside the chosen qty.
  const requested = sp.qty ?? sp.rooms;
  const rawQty = Array.isArray(requested) ? requested[0] : requested;
  const query = parseSearchQuery({ ...sp, rooms: rawQty });
  const hotelHref = `/hotel/${hotel.slug}?${stayParams(query)}#rooms`;
  const roomId = Array.isArray(sp.room) ? sp.room[0] : sp.room;
  if (!roomId || (rawQty !== undefined && Number(rawQty) !== query.rooms)) redirect(hotelHref);
  const room = hotel.rooms.find((item) => item.id === roomId);
  if (!room) notFound();
  const user = await requireUser(bookingHref(hotel.slug, room.id, query));

  // Recheck after login without reducing the order. The transaction checks again on submit.
  let issue: string | null;
  try {
    const availability = hasDatabase()
      ? await getRoomAvailability(hotel.id, query.checkin, query.checkout)
      : null;
    issue = roomIssue(room, query, availability);
  } catch (error) {
    console.error("[booking] availability lookup failed:", error);
    issue = "Chưa kiểm tra được số phòng trống. Vui lòng thử lại.";
  }
  if (issue) {
    return (
      <div className="container-page py-6">
        <h1 className="section-title text-2xl">Vui lòng chọn lại phòng</h1>
        <p className="my-4" role="status">{issue}</p>
        <Link href={hotelHref} className="btn btn-primary">Xem lại các hạng phòng</Link>
      </div>
    );
  }

  return (
    <div className="container-page py-6">
      <nav className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <Link href="/" className="hover:text-teal">Trang chủ</Link>
        <span>/</span>
        <Link href={hotelHref} className="hover:text-teal">{hotel.name}</Link>
        <span>/</span>
        <span className="font-semibold text-ink">Đặt phòng</span>
      </nav>

      <div className="mt-4">
        <BookingSteps current={1} />
        <h1 className="font-display text-2xl font-extrabold sm:text-3xl">Hoàn tất đặt phòng</h1>
        <p className="mt-1 text-sm text-muted">
          Kiểm tra thông tin khách và xác nhận đặt phòng. Booking sẽ được ghi vào Supabase nếu kết nối.
        </p>
      </div>

      <div className="mt-6">
        <BookingForm
          hotel={hotel}
          room={room}
          qty={query.rooms}
          query={query}
          initialName={user.fullName}
          initialEmail={user.email}
        />
      </div>
    </div>
  );
}
