import Link from "next/link";

const COLUMNS = [
  {
    title: "Hỗ trợ",
    links: [
      ["Trung tâm trợ giúp", "/help"],
      ["Quản lý đặt phòng", "/help"],
      ["An toàn & bảo mật", "/help"],
      ["Chính sách hủy", "/help"],
    ],
  },
  {
    title: "Khám phá",
    links: [
      ["Ưu đãi theo mùa", "/deals"],
      ["Genius", "/genius"],
      ["Điểm đến", "/search"],
      ["Khách sạn nổi bật", "/search?sort=rating"],
    ],
  },
  {
    title: "Đối tác",
    links: [
      ["Đăng chỗ nghỉ", "/host/onboarding"],
      ["Kênh chủ nghỉ", "/host"],
      ["Tài khoản", "/account"],
      ["Đăng nhập", "/login"],
    ],
  },
  {
    title: "Về SmartBook",
    links: [
      ["Về đồ án", "/help"],
      ["Dữ liệu demo", "/help"],
      ["Điều khoản", "/legal/terms"],
      ["Quyền riêng tư", "/legal/privacy"],
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t border-line bg-white">
      <div className="container-page py-12">
        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-1">
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-teal text-white">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v17H7.5A2.5 2.5 0 0 0 5 21.5V4.5Z" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M5 17.5A2.5 2.5 0 0 1 7.5 15H19" stroke="currentColor" strokeWidth="1.8" />
                </svg>
              </span>
              <span className="font-display text-lg font-extrabold">SmartBook</span>
            </div>
            <p className="mt-3 text-sm leading-6 text-muted">
              Nền tảng đặt phòng và quản lý chỗ nghỉ cho đồ án IT3120. Dữ liệu demo synthetic,
              giao diện original.
            </p>
          </div>
          {COLUMNS.map((column) => (
            <div key={column.title}>
              <h3 className="text-sm font-bold text-ink">{column.title}</h3>
              <ul className="mt-3 space-y-2">
                {column.links.map(([label, href]) => (
                  <li key={label}>
                    <Link href={href} className="text-sm text-muted transition hover:text-teal">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-col gap-2 border-t border-line pt-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 SmartBook · Đồ án Phân tích & Thiết kế Hệ thống Thông tin (IT3120).</p>
          <p>
            Không dùng dữ liệu/ảnh Booking.com. Dữ liệu OSM © OpenStreetMap contributors (ODbL);
            ảnh CC từ Wikimedia Commons hoặc generated.
          </p>
        </div>
      </div>
    </footer>
  );
}
