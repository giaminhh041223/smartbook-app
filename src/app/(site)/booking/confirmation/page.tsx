import type { Metadata } from "next";
import { BookingConfirmation } from "@/components/booking-confirmation";
import { getBookingConfirmation } from "@/lib/booking-confirmation";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const metadata: Metadata = {
  title: "Xác nhận đặt phòng",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function ConfirmationPage({ searchParams }: { searchParams: SearchParams }) {
  const { code } = await searchParams;
  const booking = await getBookingConfirmation(code);
  return (
    <div className="container-page py-12">
      <BookingConfirmation booking={booking} />
    </div>
  );
}
