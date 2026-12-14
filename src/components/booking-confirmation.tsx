import Link from "next/link";
import type { ConfirmationBooking } from "@/lib/booking-confirmation";
import { formatDate, statusLabel, statusTone, vnd } from "@/lib/format";
import { BookingSteps } from "./booking-steps";
import { Icon } from "./icons";

const HEADINGS = {
  confirmed: "Đặt phòng thành công!",
  cancelled: "Đặt phòng đã hủy",
  pending: "Đặt phòng đang chờ xác nhận",
  completed: "Kỳ nghỉ đã hoàn tất",
};

export function BookingConfirmation({ booking }: { booking: ConfirmationBooking | null }) {
  if (!booking) {
    return (
      <div className="card mx-auto max-w-lg p-8 text-center">
        <h1 className="font-display text-2xl font-extrabold">Không tìm thấy đặt phòng</h1>
        <p className="mt-2 text-sm text-muted">
          Kiểm tra lại đường dẫn và đăng nhập bằng tài khoản đã dùng để đặt phòng.
        </p>
        <Link href="/account" className="btn btn-primary mt-5">Đặt phòng của tôi</Link>
      </div>
    );
  }

  const confirmed = booking.status === "confirmed";
  return (
    <div className="mx-auto max-w-2xl">
      {confirmed ? <BookingSteps current={3} /> : null}
      <div className="card overflow-hidden">
        <div className="bg-teal-dark p-8 text-white">
          <div className="grid h-12 w-12 place-items-center rounded-full bg-white/20">
            <Icon name={confirmed ? "check" : "calendar"} size={24} />
          </div>
          <h1 className="mt-4 font-display text-3xl font-extrabold">{HEADINGS[booking.status]}</h1>
          <p className="mt-1 text-sm text-white/85">
            Mã đặt phòng: <span className="font-mono font-bold">{booking.code}</span>
          </p>
        </div>
        <div className="p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-extrabold">{booking.hotelName}</h2>
              <p className="mt-1 text-sm text-muted">{booking.roomName}</p>
            </div>
            <span className={`chip ${statusTone(booking.status)}`}>{statusLabel(booking.status)}</span>
          </div>

          <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="label">Nhận phòng</dt>
              <dd className="font-semibold">{formatDate(booking.checkIn)}</dd>
            </div>
            <div>
              <dt className="label">Trả phòng</dt>
              <dd className="font-semibold">{formatDate(booking.checkOut)}</dd>
            </div>
            <div>
              <dt className="label">Khách</dt>
              <dd className="font-semibold">{booking.guests} khách · {booking.rooms} phòng</dd>
            </div>
            <div>
              <dt className="label">Số đêm</dt>
              <dd className="font-semibold">{booking.nights} đêm</dd>
            </div>
            <div>
              <dt className="label">Khách đặt</dt>
              <dd className="font-semibold">{booking.guestName}</dd>
            </div>
            <div>
              <dt className="label">Email</dt>
              <dd className="font-semibold">{booking.guestEmail}</dd>
            </div>
          </dl>

          <div className="mt-5 flex items-center justify-between rounded-xl bg-sand p-4">
            <span className="font-bold">Tổng cộng</span>
            <span className="text-xl font-extrabold text-teal-dark">{vnd(booking.total)}</span>
          </div>

          <p className="mt-3 text-xs text-muted">
            Đây là bản demo. Bạn không bị trừ tiền.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/account" className="btn btn-primary">Đặt phòng của tôi</Link>
            <Link href="/help" className="btn btn-outline">Trung tâm trợ giúp</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
