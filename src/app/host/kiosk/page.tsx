import { KioskCheckIn } from "@/components/kiosk-check-in";
import { requireUser } from "@/lib/auth-server";

export const metadata = { title: "Kiosk nhận phòng" };

export default async function KioskPage() {
  await requireUser("/host/kiosk");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Kiosk nhận phòng</h1>
        <p className="mt-1 text-sm text-muted">
          Mở trang này trên máy ở sảnh để khách tự nhận phòng bằng mã đặt chỗ. Chỉ mã của các chỗ nghỉ bạn quản lý mới dùng được.
        </p>
      </div>
      <KioskCheckIn />
    </div>
  );
}
