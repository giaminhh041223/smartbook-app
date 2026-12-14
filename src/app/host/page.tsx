import Link from "next/link";
import { requireUser } from "@/lib/auth-server";
import { getHostBookings, getHostProperties } from "@/lib/host";
import { formatDate, statusLabel, statusTone, vnd } from "@/lib/format";
import { Icon, type IconName } from "@/components/icons";

export const metadata = { title: "Host Center" };

export default async function HostDashboardPage() {
  const user = await requireUser("/host");
  const [properties, bookings] = await Promise.all([
    getHostProperties(user.id),
    getHostBookings(user.id),
  ]);
  const live = properties.filter((property) => property.status === "live").length;
  const pending = properties.filter((property) => property.status === "in_review").length;
  const revenue = bookings
    .filter((booking) => booking.status === "confirmed" || booking.status === "completed")
    .reduce((sum, booking) => sum + booking.total, 0);

  const stats: { label: string; value: string | number; sub: string; icon: IconName; tone: string }[] = [
    {
      label: "Chỗ nghỉ",
      value: properties.length,
      sub: `${live} đang hoạt động · ${pending} chờ duyệt`,
      icon: "building",
      tone: "bg-teal/10 text-teal-dark",
    },
    {
      label: "Chờ duyệt",
      value: pending,
      sub: "Hồ sơ đang được xem xét",
      icon: "clock",
      tone: "bg-gold/20 text-[#8a5a00]",
    },
    {
      label: "Booking",
      value: bookings.length,
      sub: "Từ chỗ nghỉ của bạn",
      icon: "calendarCheck",
      tone: "bg-navy/10 text-navy",
    },
    {
      label: "Doanh thu",
      value: vnd(revenue),
      sub: "Booking confirmed + completed",
      icon: "chart",
      tone: "bg-coral/10 text-coral-dark",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Tổng quan host</h1>
          <p className="mt-1 text-sm text-muted">Theo dõi chỗ nghỉ, booking và doanh thu thật của bạn.</p>
        </div>
        <Link href="/host/onboarding" className="btn btn-primary">+ Đăng chỗ nghỉ</Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{stat.label}</p>
                <p className="mt-2 text-2xl font-extrabold">{stat.value}</p>
                <p className="mt-1 text-xs text-muted">{stat.sub}</p>
              </div>
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${stat.tone}`}>
                <Icon name={stat.icon} size={19} />
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <section className="card p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-extrabold">Chỗ nghỉ của bạn</h2>
            <Link href="/host/properties" className="text-sm font-semibold text-teal-dark hover:underline">Xem tất cả</Link>
          </div>
          {properties.length === 0 ? (
            <div className="mt-4 rounded-xl bg-sand p-5 text-sm text-muted">
              Bạn chưa đăng chỗ nghỉ nào. Bắt đầu onboarding để gửi hồ sơ duyệt.
            </div>
          ) : (
            <div className="mt-4 space-y-2">
              {properties.slice(0, 5).map((property) => (
                <div key={property.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sand px-3 py-3">
                  <div>
                    <p className="text-sm font-bold">{property.name}</p>
                    <p className="text-xs text-muted">
                      {property.city} · {property.rooms.length} phòng · hoàn thiện {property.completion}%
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`chip ${statusTone(property.status)}`}>{statusLabel(property.status)}</span>
                    <Link href={`/host/properties/${property.id}`} className="text-xs font-semibold text-teal-dark hover:underline">
                      Quản lý
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-extrabold">Booking gần đây</h2>
            <Link href="/host/reservations" className="text-sm font-semibold text-teal-dark hover:underline">Xem tất cả</Link>
          </div>
          {bookings.length === 0 ? (
            <div className="mt-4 rounded-xl bg-sand p-5 text-sm text-muted">
              Chưa có booking. Booking sẽ xuất hiện sau khi chỗ nghỉ được duyệt và khách đặt phòng.
            </div>
          ) : (
            <div className="mt-4 space-y-2">
              {bookings.slice(0, 6).map((booking) => (
                <div key={booking.id} className="rounded-xl border border-line px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold">{booking.hotelName}</p>
                    <span className={`chip ${statusTone(booking.status)}`}>{statusLabel(booking.status)}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {booking.guestName} · {formatDate(booking.checkIn)} → {formatDate(booking.checkOut)}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-teal-dark">{vnd(booking.total)}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="grid gap-3 md:grid-cols-3">
        {(
          [
            ["Cập nhật giá", "Điều chỉnh giá và tồn kho theo phòng.", "/host/calendar", "tag"],
            ["Quản lý phòng", "Thêm/sửa hạng phòng và tồn kho.", "/host/properties", "building"],
            ["Xem phân tích", "Doanh thu và hiệu suất chỗ nghỉ.", "/host/analytics", "chart"],
          ] as const
        ).map(([title, body, href, icon]) => (
          <Link key={title} href={href} className="card card-hover flex items-start gap-3 p-5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-teal/10 text-teal-dark">
              <Icon name={icon} size={18} />
            </span>
            <span>
              <span className="font-display block text-base font-extrabold">{title}</span>
              <span className="mt-1 block text-sm text-muted">{body}</span>
            </span>
          </Link>
        ))}
      </section>
    </div>
  );
}
