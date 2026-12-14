import { requireUser } from "@/lib/auth-server";
import { getHostBookings } from "@/lib/host";
import { vnd } from "@/lib/format";
import { Icon } from "@/components/icons";

export const metadata = { title: "Phân tích" };

const MONTHS = ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12"];

export default async function HostAnalyticsPage() {
  const user = await requireUser("/host/analytics");
  const bookings = await getHostBookings(user.id);
  const year = new Date().getUTCFullYear();
  const paid = bookings.filter(
    (booking) => booking.status === "confirmed" || booking.status === "completed",
  );
  const revenue = paid.reduce((sum, booking) => sum + booking.total, 0);
  const cancelled = bookings.filter((booking) => booking.status === "cancelled").length;
  const cancelRate = bookings.length ? Math.round((cancelled / bookings.length) * 100) : 0;
  const average = paid.length ? Math.round(revenue / paid.length) : 0;

  const monthly = MONTHS.map((label) => ({ label, revenue: 0, bookings: 0 }));
  for (const booking of paid) {
    const date = new Date(`${booking.checkIn}T00:00:00Z`);
    if (date.getUTCFullYear() !== year) continue;
    const month = date.getUTCMonth();
    monthly[month].revenue += booking.total;
    monthly[month].bookings += 1;
  }
  const maxRevenue = Math.max(1, ...monthly.map((item) => item.revenue));

  const topMap = new Map<string, number>();
  for (const booking of paid) {
    topMap.set(booking.hotelName, (topMap.get(booking.hotelName) ?? 0) + booking.total);
  }
  const topHotels = [...topMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Phân tích</h1>
        <p className="mt-1 text-sm text-muted">
          Số liệu từ {bookings.length} booking thật thuộc chỗ nghỉ bạn quản lý.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Doanh thu",
            value: vnd(revenue),
            sub: "Confirmed + completed",
            icon: "chart" as const,
            tone: "bg-teal/10 text-teal-dark",
          },
          {
            label: "Booking",
            value: bookings.length,
            sub: "Tất cả trạng thái",
            icon: "calendarCheck" as const,
            tone: "bg-navy/10 text-navy",
          },
          {
            label: "Tỷ lệ hủy",
            value: `${cancelRate}%`,
            sub: "Trên toàn bộ booking",
            icon: "close" as const,
            tone: "bg-coral/10 text-coral-dark",
          },
          {
            label: "Giá trị TB",
            value: vnd(average),
            sub: "Trên booking đã xác nhận",
            icon: "creditCard" as const,
            tone: "bg-gold/20 text-[#8a5a00]",
          },
        ].map((stat) => (
          <div key={stat.label} className="card p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-muted">{stat.label}</p>
                <p className="mt-2 text-2xl font-extrabold">{stat.value}</p>
                <p className="mt-1 text-xs text-muted">{stat.sub}</p>
              </div>
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${stat.tone}`}>
                <Icon name={stat.icon} size={17} />
              </span>
            </div>
          </div>
        ))}
      </div>

      <section className="card p-5">
        <h2 className="font-display text-lg font-extrabold">Doanh thu theo tháng · {year}</h2>
        <div className="mt-4 flex h-56 items-end gap-2">
          {monthly.map((item) => (
            <div key={item.label} className="flex flex-1 flex-col items-center gap-1">
              <div
                className="w-full rounded-t-md bg-teal/80 transition hover:bg-teal"
                style={{ height: `${Math.max(4, (item.revenue / maxRevenue) * 190)}px` }}
                title={`${item.label}: ${vnd(item.revenue)} · ${item.bookings} booking`}
              />
              <span className="text-[10px] font-semibold text-muted">{item.label}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="card p-5">
        <h2 className="font-display text-lg font-extrabold">Top chỗ nghỉ theo doanh thu</h2>
        {topHotels.length === 0 ? (
          <p className="mt-4 text-sm text-muted">Chưa có booking đã xác nhận.</p>
        ) : (
          <div className="mt-4 space-y-2">
            {topHotels.map(([name, value], index) => (
              <div key={name} className="flex items-center justify-between gap-3 rounded-xl bg-sand px-3 py-2">
                <div className="flex items-center gap-2">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-white text-xs font-bold text-muted">
                    {index + 1}
                  </span>
                  <span className="text-sm font-semibold">{name}</span>
                </div>
                <span className="text-sm font-bold text-teal-dark">{vnd(value)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
