import Link from "next/link";

export const metadata = { title: "Điều khoản sử dụng" };

export default function TermsPage() {
  return (
    <div className="container-page py-10">
      <nav className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <Link href="/" className="hover:text-teal">Trang chủ</Link>
        <span>/</span>
        <span className="font-semibold text-ink">Điều khoản</span>
      </nav>

      <article className="mx-auto mt-6 max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-dark">Pháp lý</p>
        <h1 className="mt-2 font-display text-3xl font-extrabold">Điều khoản sử dụng</h1>
        <p className="mt-2 text-sm text-muted">Cập nhật lần cuối: 21/12/2026</p>

        <div className="mt-8 space-y-8 text-sm leading-7 text-muted">
          <section>
            <h2 className="font-display text-xl font-extrabold text-ink">1. Bản chất của dịch vụ</h2>
            <p className="mt-2">
              SmartBook là nền tảng đặt phòng và đưa đón. Hệ thống hiện chạy ở môi trường thử nghiệm:
              giá, số phòng trống và đánh giá của nhiều chỗ nghỉ là dữ liệu mô phỏng, và thanh toán đi
              qua cổng sandbox nên không có giao dịch thật.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-extrabold text-ink">2. Sử dụng được phép</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Bạn được dùng hệ thống để tìm kiếm, đặt phòng và quản lý đặt phòng của mình.</li>
              <li>Không được dùng hệ thống để gửi dữ liệu sai lệch, spam hoặc nội dung trái pháp luật.</li>
              <li>Không được cố gắng truy cập trái phép, phá hoại hoặc gây quá tải hệ thống.</li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-xl font-extrabold text-ink">3. Nội dung do host gửi</h2>
            <p className="mt-2">
              Chủ nghỉ chịu trách nhiệm về tính chính xác của thông tin chỗ nghỉ, giá và tồn kho. Chỗ
              nghỉ chỉ hiển thị công khai sau khi quản trị viên phê duyệt.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-extrabold text-ink">4. Đánh giá của khách</h2>
            <p className="mt-2">
              Bạn chỉ có thể gửi đánh giá cho booking đã hoàn tất và mỗi booking được đánh giá một lần.
              Khi gửi, bạn cho phép SmartBook hiển thị công khai điểm, tiêu đề, nội dung và tên hiển thị
              của bạn trên trang chỗ nghỉ. Nội dung vi phạm pháp luật hoặc không phù hợp có thể bị ẩn.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-extrabold text-ink">5. Dữ liệu và hình ảnh</h2>
            <p className="mt-2">
              Dữ liệu bản đồ từ OpenStreetMap thuộc © OpenStreetMap contributors, giấy phép ODbL.
              Ảnh đến từ Wikimedia Commons theo giấy phép ghi trên từng ảnh, hoặc do SmartBook tạo.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-extrabold text-ink">6. Giới hạn trách nhiệm</h2>
            <p className="mt-2">
              Trong giai đoạn thử nghiệm, hệ thống được cung cấp “nguyên trạng”, không bảo đảm về tính
              sẵn sàng, độ chính xác của giá hoặc khả năng đặt phòng thực tế. SmartBook không chịu
              trách nhiệm cho thiệt hại phát sinh từ việc sử dụng hệ thống ở giai đoạn này.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-extrabold text-ink">7. Liên hệ</h2>
            <p className="mt-2">
              Câu hỏi về điều khoản có thể gửi qua{" "}
              <Link href="/help" className="font-semibold text-teal-dark hover:underline">trang Trợ giúp</Link>.
            </p>
          </section>
        </div>
      </article>
    </div>
  );
}
