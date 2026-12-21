import Link from "next/link";

export const metadata = { title: "Chính sách quyền riêng tư" };

export default function PrivacyPage() {
  return (
    <div className="container-page py-10">
      <nav className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <Link href="/" className="hover:text-teal">Trang chủ</Link>
        <span>/</span>
        <span className="font-semibold text-ink">Quyền riêng tư</span>
      </nav>

      <article className="mx-auto mt-6 max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-dark">Pháp lý</p>
        <h1 className="mt-2 font-display text-3xl font-extrabold">Chính sách quyền riêng tư</h1>
        <p className="mt-2 text-sm text-muted">Cập nhật lần cuối: 21/12/2026</p>

        <div className="mt-8 space-y-8 text-sm leading-7 text-muted">
          <section>
            <h2 className="font-display text-xl font-extrabold text-ink">1. Phạm vi áp dụng</h2>
            <p className="mt-2">
              Chính sách này mô tả cách SmartBook xử lý dữ liệu khi bạn tìm kiếm, đặt phòng, đăng
              chỗ nghỉ hoặc gửi đánh giá. Hệ thống hiện chạy ở môi trường thử nghiệm: thanh toán đi
              qua cổng sandbox và không phát sinh giao dịch thật.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-extrabold text-ink">2. Dữ liệu chúng tôi thu thập</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Thông tin đặt phòng: họ tên, email, số điện thoại (không bắt buộc), ngày nhận/trả phòng, số khách và số phòng.</li>
              <li>Thông tin chỗ nghỉ do host gửi: tên, địa chỉ, mô tả, hạng phòng, giá và tồn kho.</li>
              <li>Đánh giá sau lưu trú: điểm, tiêu đề, nội dung và tên hiển thị gắn với booking đã hoàn tất.</li>
              <li>Thông tin khách đã lưu: họ tên, email và số điện thoại, chỉ được lưu khi bạn đồng ý để điền sẵn cho lần đặt sau. Bạn xóa được trong trang Tài khoản; xóa là xóa hẳn khỏi cơ sở dữ liệu.</li>
              <li>Dữ liệu lưu trên trình duyệt: danh sách yêu thích và bản nháp đăng chỗ nghỉ. Xác nhận đặt phòng được truy xuất từ cơ sở dữ liệu sau khi đăng nhập.</li>
            </ul>
            <p className="mt-2">
              Chúng tôi không thu thập dữ liệu thanh toán, dữ liệu vị trí hay dữ liệu sinh trắc học.
              Đánh giá của bạn được hiển thị công khai trên trang chỗ nghỉ sau khi gửi và có thể bị quản
              trị viên ẩn nếu vi phạm quy định.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-extrabold text-ink">3. Mục đích và cơ sở xử lý</h2>
            <p className="mt-2">
              Dữ liệu đặt phòng được dùng để hiển thị xác nhận, xử lý thanh toán và hoàn tiền, gửi
              thông báo về đặt phòng và thống kê vận hành. Dữ liệu chủ nghỉ được dùng để hiển thị và
              duyệt chỗ nghỉ.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-extrabold text-ink">4. Lưu trữ và chia sẻ</h2>
            <p className="mt-2">
              Đặt phòng và đánh giá được ghi vào cơ sở dữ liệu của SmartBook (Supabase). Dữ liệu
              không được bán hoặc chia sẻ cho bên thứ ba cho mục đích quảng cáo. Nhà cung cấp hạ tầng
              có thể xử lý dữ liệu kỹ thuật theo chính sách của họ. Bản đồ nhúng từ OpenStreetMap có thể
              nhận IP của trình duyệt khi bạn mở trang chỗ nghỉ hoặc trang tìm kiếm.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-extrabold text-ink">5. Thời gian lưu trữ và quyền của bạn</h2>
            <p className="mt-2">
              Chúng tôi giữ dữ liệu đặt phòng trong thời gian cần thiết để đối soát và giải quyết
              khiếu nại. Bạn có thể yêu cầu truy cập, chỉnh sửa hoặc xóa dữ liệu qua trang{" "}
              <Link href="/help" className="font-semibold text-teal-dark hover:underline">Trợ giúp</Link>.
              Thông tin khách đã lưu xóa được ngay trong trang Tài khoản; dữ liệu lưu trên trình duyệt
              có thể xóa bất kỳ lúc nào bằng cách xóa dữ liệu trang.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-extrabold text-ink">6. Bảo mật</h2>
            <p className="mt-2">
              Mật khẩu được băm bằng scrypt; phiên đăng nhập dùng cookie HttpOnly và chỉ lưu dạng
              băm trên máy chủ; quyền truy cập được kiểm tra theo vai trò ở phía máy chủ. SmartBook
              không lưu số thẻ hay dữ liệu thanh toán nhạy cảm.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-extrabold text-ink">7. Cookie và lưu trữ cục bộ</h2>
            <p className="mt-2">
              SmartBook không dùng cookie quảng cáo hay công cụ theo dõi. Chi tiết các khóa lưu trên
              trình duyệt có trong{" "}
              <Link href="/legal/cookies" className="font-semibold text-teal-dark hover:underline">
                chính sách cookie
              </Link>.
            </p>
          </section>
        </div>
      </article>
    </div>
  );
}
