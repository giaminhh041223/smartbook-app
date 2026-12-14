"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { Hotel, RoomType, SearchQuery } from "@/lib/types";
import { formatDate, nightsBetween, vnd } from "@/lib/format";
import { useApp } from "@/lib/store";

type Props = {
  hotel: Hotel;
  room: RoomType;
  qty: number;
  query: SearchQuery;
  initialName?: string;
  initialEmail?: string;
};

const ERROR_TEXT: Record<string, string> = {
  invalid_dates: "Ngày nhận/trả phòng không hợp lệ.",
  past_check_in: "Ngày nhận phòng đã qua. Vui lòng chọn ngày khác.",
  guest_capacity_exceeded: "Số khách vượt quá sức chứa của hạng phòng đã chọn.",
  not_enough_rooms: "Hạng phòng này không còn đủ số lượng bạn chọn.",
  rate_limited: "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
  room_not_found: "Hạng phòng không còn tồn tại.",
  not_available: "Hạng phòng đã hết cho khoảng ngày bạn chọn.",
  too_far_in_advance: "Chỉ có thể đặt trước tối đa 24 tháng.",
  idempotency_conflict: "Yêu cầu đặt phòng bị trùng. Vui lòng tải lại trang và thử lại.",
  database_unavailable: "Hệ thống đặt phòng tạm thời không sẵn sàng.",
};

export function BookingForm({ hotel, room, qty, query, initialName = "", initialEmail = "" }: Props) {
  const router = useRouter();
  const { addBooking } = useApp();
  const nights = nightsBetween(query.checkin, query.checkout);
  const roomTotal = room.price * nights * qty;
  const taxTotal = Math.round(roomTotal * room.taxRate);
  const total = roomTotal + taxTotal;
  const [guestName, setGuestName] = useState(initialName);
  const [guestEmail, setGuestEmail] = useState(initialEmail);
  const [guestPhone, setGuestPhone] = useState("");
  const [arrivalTime, setArrivalTime] = useState("14:00 - 15:00");
  const [requests, setRequests] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const idempotencyKey = useRef<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!guestName.trim()) {
      setError("Vui lòng nhập họ tên.");
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(guestEmail)) {
      setError("Email chưa hợp lệ.");
      return;
    }
    setError("");
    setSubmitting(true);
    if (!idempotencyKey.current) idempotencyKey.current = crypto.randomUUID();

    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey.current,
        },
        credentials: "same-origin",
        body: JSON.stringify({
          hotelId: hotel.id,
          roomTypeId: room.id,
          checkIn: query.checkin,
          checkOut: query.checkout,
          guests: query.adults + query.children,
          rooms: qty,
          guestName: guestName.trim(),
          guestEmail: guestEmail.trim(),
          guestPhone: guestPhone.trim(),
          arrivalTime,
          requests: requests.trim(),
        }),
      });

      if (response.status === 401) {
        router.push(
          `/login?next=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`,
        );
        return;
      }

      const data = (await response.json().catch(() => ({}))) as {
        booking?: { id?: string; code?: string; total?: number };
        error?: string;
        date?: string;
        availableRooms?: number;
      };

      if (!response.ok || !data.booking?.code) {
        const message =
          data.error === "not_available" && data.date
            ? `Ngày ${formatDate(data.date)} chỉ còn ${data.availableRooms ?? 0} phòng. Vui lòng chọn ngày hoặc số phòng khác.`
            : (ERROR_TEXT[data.error ?? ""] ?? "Không thể hoàn tất đặt phòng. Vui lòng thử lại.");
        setError(message);
        return;
      }

      const booking = addBooking({
        id: data.booking.id,
        code: data.booking.code,
        hotelName: hotel.name,
        hotelSlug: hotel.slug,
        roomName: room.name,
        checkIn: query.checkin,
        checkOut: query.checkout,
        nights,
        guests: query.adults + query.children,
        rooms: qty,
        total: data.booking.total ?? total,
        guestName: guestName.trim(),
        guestEmail: guestEmail.trim(),
        guestPhone: guestPhone.trim() || undefined,
        source: "supabase",
      });
      router.push(`/booking/confirmation?code=${encodeURIComponent(booking.code)}`);
    } catch {
      setError("Không kết nối được máy chủ. Kiểm tra mạng và thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <form onSubmit={submit} className="card p-5">
        <h2 className="font-display text-xl font-extrabold">Thông tin khách</h2>
        <p className="mt-1 text-sm text-muted">
          Thông tin được dùng để xác nhận đặt phòng và chuyển cho chỗ nghỉ. Tồn kho được kiểm tra
          theo từng đêm khi bạn xác nhận.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label>
            <span className="label">Họ và tên *</span>
            <input
              data-testid="guest-name"
              className="input"
              value={guestName}
              onChange={(event) => setGuestName(event.target.value)}
              placeholder="Nguyễn Minh Anh"
              required
            />
          </label>
          <label>
            <span className="label">Email *</span>
            <input
              type="email"
              data-testid="guest-email"
              className="input"
              value={guestEmail}
              onChange={(event) => setGuestEmail(event.target.value)}
              placeholder="ban@example.com"
              required
            />
          </label>
          <label>
            <span className="label">Số điện thoại</span>
            <input
              data-testid="guest-phone"
              className="input"
              value={guestPhone}
              onChange={(event) => setGuestPhone(event.target.value)}
              placeholder="09xx xxx xxx"
            />
          </label>
          <label>
            <span className="label">Giờ đến dự kiến</span>
            <select className="input" value={arrivalTime} onChange={(event) => setArrivalTime(event.target.value)}>
              <option>14:00 - 15:00</option>
              <option>15:00 - 16:00</option>
              <option>16:00 - 18:00</option>
              <option>18:00 - 20:00</option>
              <option>Sau 20:00</option>
            </select>
          </label>
        </div>

        <label className="mt-4 block">
          <span className="label">Yêu cầu đặc biệt</span>
          <textarea
            className="input min-h-24"
            value={requests}
            onChange={(event) => setRequests(event.target.value)}
            placeholder="Ví dụ: phòng tầng cao, giường phụ, đến muộn…"
          />
        </label>

        <label className="mt-4 flex items-start gap-2 text-sm text-muted">
          <input type="checkbox" data-testid="terms" required className="mt-1 h-4 w-4 accent-teal" />
          <span>
            Tôi đồng ý với{" "}
            <Link href="/legal/terms" className="font-semibold text-teal-dark hover:underline">
              Điều khoản sử dụng
            </Link>{" "}
            và chính sách hủy của chỗ nghỉ.
          </span>
        </label>

        {error ? <p className="mt-3 rounded-lg bg-coral/10 px-3 py-2 text-sm font-semibold text-coral-dark">{error}</p> : null}

        <button
          type="submit"
          data-testid="booking-submit"
          disabled={submitting}
          className="btn btn-primary mt-5 w-full disabled:opacity-60 sm:w-auto"
        >
          {submitting ? "Đang xác nhận..." : "Xác nhận đặt phòng"}
        </button>
      </form>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="card overflow-hidden">
          <div className="relative aspect-[4/3]">
            <Image
              src={hotel.images[1]?.url ?? hotel.images[0].url}
              alt={hotel.name}
              fill
              sizes="340px"
              className="object-cover"
            />
          </div>
          <div className="p-4">
            <p className="text-xs font-semibold text-muted">{hotel.destination.name}</p>
            <h3 className="mt-1 font-display text-lg font-extrabold">{hotel.name}</h3>
            <div className="mt-3 rounded-xl bg-sand p-3 text-sm">
              <p className="font-bold">{room.name}</p>
              <p className="mt-1 text-xs text-muted">
                {formatDate(query.checkin)} → {formatDate(query.checkout)}
              </p>
              <p className="text-xs text-muted">
                {nights} đêm · {qty} phòng · {query.adults + query.children} khách
              </p>
            </div>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Tiền phòng</dt>
                <dd className="font-semibold">{vnd(roomTotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Thuế & phí</dt>
                <dd className="font-semibold">{vnd(taxTotal)}</dd>
              </div>
              <div className="divider" />
              <div className="flex justify-between text-base">
                <dt className="font-bold">Tổng</dt>
                <dd className="font-extrabold text-teal-dark">{vnd(total)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-[11px] text-muted">
              Thanh toán tại chỗ nghỉ · Không cần thẻ tín dụng.
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}
