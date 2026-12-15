import Link from "next/link";
import { notFound } from "next/navigation";
import { TransferBookingForm } from "@/components/transfer-booking-form";
import { requireUser } from "@/lib/auth-server";
import { loadHotelBySlug } from "@/lib/data";

type Params = Promise<{ slug: string }>;

export const metadata = { title: "Đặt xe đưa đón" };

/** UC-05: a transfer booked on its own for a property. */
export default async function TransferPage({ params }: { params: Params }) {
  const { slug } = await params;
  const hotel = await loadHotelBySlug(slug);
  if (!hotel) notFound();
  const user = await requireUser(`/transfer/${slug}`);

  return (
    <div className="container-page py-6">
      <nav className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <Link href="/" className="hover:text-teal">Trang chủ</Link>
        <span>/</span>
        <Link href={`/hotel/${hotel.slug}`} className="hover:text-teal">{hotel.name}</Link>
        <span>/</span>
        <span className="font-semibold text-ink">Xe đưa đón</span>
      </nav>
      <div className="mt-4">
        <h1 className="font-display text-2xl font-extrabold sm:text-3xl">Đặt xe đưa đón đến {hotel.name}</h1>
        <p className="mt-1 text-sm text-muted">
          Xe của đối tác vận chuyển có giấy phép, giá cố định theo tuyến. SmartBook đảm bảo chuyến xe: nếu xe không đến, bạn được hoàn tiền.
        </p>
      </div>
      <div className="mt-6">
        <TransferBookingForm
          hotelId={hotel.id}
          hotelName={hotel.name}
          initialName={user.fullName}
          initialEmail={user.email}
        />
      </div>
    </div>
  );
}
