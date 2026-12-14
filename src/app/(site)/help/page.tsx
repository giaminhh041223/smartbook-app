import Link from "next/link";

const FAQS = [
  ["Làm sao để đặt phòng?", "Chọn điểm đến, ngày và số khách ở trang chủ; sau đó chọn chỗ nghỉ, hạng phòng, đăng nhập và điền thông tin khách."],
  ["Tôi có bị trừ tiền ngay không?", "Không. Đây là đồ án môn học, chưa tích hợp thanh toán; booking được lưu trên hệ thống để kiểm thử luồng đặt phòng."],
  ["Làm sao xem hoặc hủy đặt phòng?", "Sau khi đăng nhập, vào Tài khoản của tôi để xem booking, trạng thái và nút hủy (trước ngày nhận phòng)."],
  ["Làm sao đánh giá chỗ nghỉ?", "Sau khi trả phòng, booking đủ điều kiện sẽ hiện nút Viết đánh giá trong Tài khoản của tôi. Mỗi booking chỉ được đánh giá một lần."],
  ["Dữ liệu khách sạn lấy từ đâu?", "Tên/địa chỉ/toạ độ của một phần khách sạn lấy từ OpenStreetMap (ODbL); phòng, giá và review là dữ liệu synthetic. Không dùng dữ liệu/ảnh của Booking.com."],
  ["Ảnh trong demo lấy từ đâu?", "Ảnh generated bởi ImageGen hoặc ảnh CC0/CC BY/CC BY-SA từ Wikimedia Commons. Credit author/license/source hiển thị ở trang khách sạn."],
  ["Host đăng chỗ nghỉ như thế nào?", "Đăng nhập, vào Đăng chỗ nghỉ, chọn loại hình, điền thông tin, thêm phòng, tiện nghi, ảnh và giá; gửi duyệt để tạo property ở trạng thái Chờ duyệt."],
  ["Admin xem KPI ở đâu?", "Tài khoản có vai trò admin đăng nhập và vào /admin. KPI lấy từ open dataset TidyTuesday hotels (aggregate) và dữ liệu hệ thống."],
];

export const metadata = { title: "Trợ giúp" };

export default function HelpPage() {
  return (
    <div>
      <section className="border-b border-line bg-sand py-10">
        <div className="container-page">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-dark">Help center</p>
          <h1 className="mt-2 font-display text-3xl font-extrabold sm:text-4xl">Chúng tôi có thể giúp gì?</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Câu hỏi thường gặp về đặt phòng, host onboarding và dữ liệu demo.
          </p>
        </div>
      </section>

      <section className="container-page py-10">
        <div className="grid gap-4 md:grid-cols-3">
          {[
            ["Đặt phòng", "Tìm, lọc, chọn phòng và xác nhận booking trên hệ thống."],
            ["Host", "Onboarding, quản lý property, phòng, giá và booking."],
            ["An toàn", "Phiên đăng nhập HttpOnly, mật khẩu hash scrypt, phân quyền server-side."],
          ].map(([title, body]) => (
            <div key={title} className="card p-5">
              <h2 className="font-display text-lg font-extrabold">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-muted">{body}</p>
            </div>
          ))}
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="space-y-3">
            {FAQS.map(([question, answer]) => (
              <details key={question} className="card group p-4">
                <summary className="cursor-pointer list-none font-semibold">
                  <span className="flex items-center justify-between gap-2">
                    {question}
                    <span className="text-teal transition group-open:rotate-45">＋</span>
                  </span>
                </summary>
                <p className="mt-3 text-sm leading-6 text-muted">{answer}</p>
              </details>
            ))}
          </div>
          <aside className="card h-fit p-5">
            <h2 className="font-display text-lg font-extrabold">Liên hệ</h2>
            <p className="mt-2 text-sm text-muted">
              Đây là đồ án môn học; kênh liên hệ dưới đây chỉ mang tính minh họa.
            </p>
            <div className="mt-4 space-y-2 text-sm">
              <p className="rounded-lg bg-sand px-3 py-2">support@smartbook.demo</p>
              <p className="rounded-lg bg-sand px-3 py-2">Hotline: 1900 0000 (demo)</p>
            </div>
            <Link href="/login" className="btn btn-primary mt-4 w-full">Đăng nhập</Link>
          </aside>
        </div>
      </section>
    </div>
  );
}
