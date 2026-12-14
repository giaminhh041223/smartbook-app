import { BookingConfirmation } from "@/components/booking-confirmation";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const metadata = { title: "Xác nhận đặt phòng" };

export default async function ConfirmationPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const raw = Array.isArray(sp.code) ? sp.code[0] : sp.code;
  const code = raw ?? "";
  return (
    <div className="container-page py-12">
      <BookingConfirmation code={code} />
    </div>
  );
}
