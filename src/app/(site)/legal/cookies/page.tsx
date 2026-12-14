import Link from "next/link";

export const metadata = { title: "Chính sách cookie" };

const KEYS = [
  ["smartbook.favorites", "Danh sách ID chỗ nghỉ bạn đã lưu.", "Đến khi xóa."],
  ["smartbook.hostDraft", "Bản nháp quy trình đăng chỗ nghỉ.", "Đến khi gửi hoặc xóa."],
];

export default function CookiesPage() {
  return (
    <div className="container-page py-10">
      <nav className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <Link href="/" className="hover:text-teal">Trang chủ</Link>
        <span>/</span>
        <span className="font-semibold text-ink">Cookie</span>
      </nav>

      <article className="mx-auto mt-6 max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-dark">Pháp lý</p>
        <h1 className="mt-2 font-display text-3xl font-extrabold">Chính sách cookie và lưu trữ cục bộ</h1>
        <p className="mt-2 text-sm text-muted">Cập nhật lần cuối: 28/10/2026</p>

        <div className="mt-8 space-y-6 text-sm leading-7 text-muted">
          <p>
            SmartBook không đặt cookie quảng cáo, cookie phân tích của bên thứ ba hoặc pixel theo dõi.
            Hệ thống dùng một cookie phiên đăng nhập thiết yếu và một số khóa{" "}
            <code className="rounded bg-sand px-1.5 py-0.5 text-xs text-ink">localStorage</code> để giữ
            trạng thái giao diện.
          </p>

          <section>
            <h2 className="font-display text-xl font-extrabold text-ink">Cookie phiên đăng nhập</h2>
            <div
              className="mt-3 overflow-x-auto"
              tabIndex={0}
              role="region"
              aria-label="Bảng cookie phiên đăng nhập"
            >
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead className="bg-sand text-xs uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-3 py-2">Tên</th>
                    <th className="px-3 py-2">Mục đích</th>
                    <th className="px-3 py-2">Thời hạn</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-line align-top">
                    <td className="px-3 py-3 font-mono text-xs font-semibold text-ink">smartbook_session</td>
                    <td className="px-3 py-3">
                      Giữ phiên đăng nhập. Cookie là HttpOnly, SameSite=Lax và Secure khi chạy HTTPS;
                      token chỉ được lưu dưới dạng hash trong DB.
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">7 ngày</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="font-display text-xl font-extrabold text-ink">Lưu trữ cục bộ</h2>
            <p className="mt-2">Xác nhận đặt phòng được truy xuất sau khi đăng nhập; SmartBook không ghi bản sao đặt phòng mới vào bộ nhớ trình duyệt.</p>
            <div
              className="mt-3 overflow-x-auto"
              tabIndex={0}
              role="region"
              aria-label="Bảng lưu trữ cục bộ"
            >
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead className="bg-sand text-xs uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-3 py-2">Khóa</th>
                    <th className="px-3 py-2">Mục đích</th>
                    <th className="px-3 py-2">Thời hạn</th>
                  </tr>
                </thead>
                <tbody>
                  {KEYS.map(([key, purpose, duration]) => (
                    <tr key={key} className="border-t border-line align-top">
                      <td className="px-3 py-3 font-mono text-xs font-semibold text-ink">{key}</td>
                      <td className="px-3 py-3">{purpose}</td>
                      <td className="px-3 py-3 whitespace-nowrap">{duration}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="font-display text-xl font-extrabold text-ink">Bản đồ OpenStreetMap</h2>
            <p className="mt-2">
              Trang chỗ nghỉ và trang tìm kiếm nhúng bản đồ từ{" "}
              <a
                href="https://www.openstreetmap.org"
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-teal-dark hover:underline"
              >
                openstreetmap.org
              </a>
              . Khi bản đồ được tải, trình duyệt kết nối tới máy chủ OpenStreetMap và dịch vụ này có thể
              nhận địa chỉ IP cùng thông tin kỹ thuật của trình duyệt. SmartBook không kiểm soát cookie
              hay dữ liệu do OpenStreetMap xử lý.
            </p>
          </section>

          <p>
            Bạn có thể xóa cookie và localStorage bất kỳ lúc nào trong phần cài đặt trình duyệt. Khi triển
            khai production, hệ thống sẽ cần bổ sung cơ chế đồng ý và công cụ quản lý tùy chọn nếu sử
            dụng cookie phân tích hoặc tiếp thị.
          </p>

          <p>
            Xem thêm{" "}
            <Link href="/legal/privacy" className="font-semibold text-teal-dark hover:underline">
              Chính sách quyền riêng tư
            </Link>.
          </p>
        </div>
      </article>
    </div>
  );
}
