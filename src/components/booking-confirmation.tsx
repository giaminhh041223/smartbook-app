"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useApp } from "@/lib/store";
import { formatDate, statusLabel, statusTone, vnd } from "@/lib/format";
import { BookingSteps } from "./booking-steps";

export function BookingConfirmation({ code }: { code: string }) {
  const { bookings } = useApp();
  const booking = bookings.find((item) => item.code === code);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  if (!booking) {
    return (
      <div className="card mx-auto max-w-lg p-8 text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-sand text-2xl">⌕</div>
        <h1 className="mt-4 font-display text-2xl font-extrabold">Không tìm thấy booking</h1>
        <p className="mt-2 text-sm text-muted">
          Booking code <span className="font-mono font-bold">{code}</span> không có trong phiên demo này.
          Booking được lưu localStorage nên có thể mất khi xóa dữ liệu trình duyệt.
        </p>
        <Link href="/" className="btn btn-primary mt-5">Về trang chủ</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <BookingSteps current={3} />
      <div className="card overflow-hidden">
        <div className="bg-teal-dark p-8 text-white">
          <div className="grid h-12 w-12 place-items-center rounded-full bg-white/20">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="m5 12 4 4L19 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <h1 className="mt-4 font-display text-3xl font-extrabold">Đặt phòng thành công!</h1>
          <p className="mt-1 text-sm text-white/85">
            Mã booking của bạn: <span className="font-mono font-bold">{booking.code}</span>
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
            Demo không thu tiền. Trong hệ thống thật, bước này sẽ gửi email xác nhận và đồng bộ lịch
            của chỗ nghỉ.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/" className="btn btn-primary">Về trang chủ</Link>
            <Link href="/help" className="btn btn-outline">Trung tâm trợ giúp</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
