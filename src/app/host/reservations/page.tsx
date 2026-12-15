import { HostRoomUnavailableButton } from "@/components/host-room-unavailable-button";
import { requireUser } from "@/lib/auth-server";
import { getHostBookings } from "@/lib/host";
import { formatDate, statusLabel, statusTone, vnd } from "@/lib/format";

export const metadata = { title: "Đặt phòng" };

type SearchParams = Promise<{ status?: string; q?: string }>;

export default async function HostReservationsPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser("/host/reservations");
  const params = await searchParams;
  const status = params.status ?? "all";
  const query = (params.q ?? "").trim().toLowerCase();
  const bookings = await getHostBookings(user.id);

  const filtered = bookings.filter((booking) => {
    if (status !== "all" && booking.status !== status) return false;
    if (query) {
      const haystack =
        `${booking.code} ${booking.hotelName} ${booking.roomName} ${booking.guestName} ${booking.guestEmail}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Đặt phòng</h1>
        <p className="mt-1 text-sm text-muted">
          Booking từ các chỗ nghỉ bạn quản lý. Chỉ hiển thị dữ liệu thuộc tài khoản của bạn.
        </p>
      </div>

      <form action="/host/reservations" method="get" className="card flex flex-wrap items-center gap-3 p-4">
        <input
          name="q"
          defaultValue={params.q ?? ""}
          className="input max-w-xs"
          placeholder="Tìm mã, khách, chỗ nghỉ…"
        />
        <select name="status" defaultValue={status} className="input max-w-44" aria-label="Lọc theo trạng thái">
          <option value="all">Tất cả trạng thái</option>
          <option value="confirmed">Đã xác nhận</option>
          <option value="pending_payment">Chờ thanh toán</option>
          <option value="partially_cancelled">Hủy một phần</option>
          <option value="expired">Hết hạn giữ phòng</option>
          <option value="cancelled">Đã hủy</option>
          <option value="completed">Hoàn tất</option>
        </select>
        <button type="submit" className="btn btn-outline btn-sm">Lọc</button>
        <span className="text-sm text-muted">{filtered.length} booking</span>
      </form>

      <div
        className="card overflow-x-auto"
        tabIndex={0}
        role="region"
        aria-label="Danh sách đặt phòng"
      >
        <table className="w-full min-w-[940px] text-left text-sm">
          <thead className="bg-sand text-xs uppercase tracking-wider text-muted">
            <tr>
              <th className="px-4 py-3">Mã</th>
              <th className="px-4 py-3">Chỗ nghỉ / phòng</th>
              <th className="px-4 py-3">Khách</th>
              <th className="px-4 py-3">Ngày</th>
              <th className="px-4 py-3">Tổng</th>
              <th className="px-4 py-3">Trạng thái</th>
              <th className="px-4 py-3">Sự cố</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, 150).map((booking) => (
              <tr key={booking.id} className="border-t border-line">
                <td className="px-4 py-3 font-mono text-xs font-bold whitespace-nowrap">{booking.code}</td>
                <td className="px-4 py-3">
                  <p className="font-semibold">{booking.hotelName}</p>
                  <p className="text-xs text-muted">{booking.roomName}</p>
                </td>
                <td className="px-4 py-3">
                  <p className="font-semibold">{booking.guestName}</p>
                  <p className="text-xs text-muted">{booking.guestEmail}</p>
                </td>
                <td className="px-4 py-3 text-xs text-muted">
                  {formatDate(booking.checkIn)} → {formatDate(booking.checkOut)}
                </td>
                <td className="px-4 py-3 font-semibold">{vnd(booking.total)}</td>
                <td className="px-4 py-3">
                  <span className={`chip ${statusTone(booking.status)}`}>{statusLabel(booking.status)}</span>
                </td>
                <td className="px-4 py-3">
                  {booking.status === "confirmed" || booking.status === "partially_cancelled" ? (
                    <HostRoomUnavailableButton bookingId={booking.id} />
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted">Không có booking khớp.</p>
        ) : null}
      </div>
    </div>
  );
}
