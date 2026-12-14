import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BookingForm } from "@/components/booking-form";
import { BookingSteps } from "@/components/booking-steps";
import { requireUser } from "@/lib/auth-server";
import { loadHotelBySlug } from "@/lib/data";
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
  const query = parseSearchQuery(sp);
  const roomId = Array.isArray(sp.room) ? sp.room[0] : sp.room;
  if (!roomId) redirect(`/hotel/${hotel.slug}#rooms`);
  const room = hotel.rooms.find((item) => item.id === roomId);
  if (!room || room.roomsLeft < 1) notFound();
  const rawQty = Array.isArray(sp.qty) ? sp.qty[0] : sp.qty;
  const qty = Math.min(Math.max(1, Math.trunc(Number(rawQty) || 1)), room.roomsLeft);

  const nextParams = new URLSearchParams({
    room: room.id,
    qty: String(qty),
    checkin: query.checkin,
    checkout: query.checkout,
    adults: String(query.adults),
    children: String(query.children),
  });
  const user = await requireUser(`/booking/${hotel.slug}?${nextParams.toString()}`);

  return (
    <div className="container-page py-6">
      <nav className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <Link href="/" className="hover:text-teal">Trang chủ</Link>
        <span>/</span>
        <Link href={`/hotel/${hotel.slug}`} className="hover:text-teal">{hotel.name}</Link>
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
          qty={qty}
          query={query}
          initialName={user.fullName}
          initialEmail={user.email}
        />
      </div>
    </div>
  );
}
