import Link from "next/link";

const FAQS = [
  ["Làm sao để đặt phòng?", "Chọn điểm đến, ngày và số khách ở trang chủ; sau đó chọn chỗ nghỉ, hạng phòng, đăng nhập và điền thông tin khách."],
  ["Khi nào tôi bị trừ tiền?", "Bạn thanh toán một lần khi hoàn tất đặt phòng. Phòng được giữ 10 phút trong lúc bạn thanh toán; hết thời gian mà chưa thanh toán thì phòng được nhả ra. Hệ thống hiện chạy ở môi trường thử nghiệm nên chưa phát sinh giao dịch thật."],
  ["Chính sách hủy và hoàn tiền thế nào?", "Hủy trước giờ nhận phòng ít nhất 48 giờ được hoàn 100%, ít nhất 24 giờ được hoàn 50%, muộn hơn không hoàn. Hạng phòng không hoàn tiền không áp dụng quy tắc này. Chuyến xe đưa đón tính theo giờ đón."],
  ["Làm sao xem hoặc hủy đặt phòng?", "Sau khi đăng nhập, vào Tài khoản của tôi để xem đặt phòng, trạng thái và nút hủy (trước ngày nhận phòng)."],
  ["Làm sao đánh giá chỗ nghỉ?", "Sau khi trả phòng, đặt phòng đủ điều kiện sẽ hiện nút Viết đánh giá trong Tài khoản của tôi. Mỗi đặt phòng chỉ được đánh giá một lần."],
  ["Xe đưa đón hoạt động thế nào?", "Bạn có thể thêm xe đưa đón vào đặt phòng hoặc đặt riêng, chọn tuyến và giờ đón (trước ít nhất 3 giờ). Giá cố định theo tuyến, thanh toán cùng lúc. Sau khi thanh toán, bạn sẽ thấy tên tài xế, số điện thoại và biển số xe."],
  ["Thông tin chỗ nghỉ lấy từ đâu?", "Tên, địa chỉ và vị trí của nhiều chỗ nghỉ lấy từ OpenStreetMap (ODbL). Giá phòng, số phòng trống và đánh giá hiện là dữ liệu mô phỏng, chưa phải thông tin do chủ chỗ nghỉ cung cấp."],
  ["Ảnh lấy từ đâu?", "Ảnh do SmartBook tạo hoặc ảnh Creative Commons từ Wikimedia Commons. Tác giả và giấy phép được ghi tại trang chỗ nghỉ."],
  ["Chủ nghỉ đăng chỗ nghỉ như thế nào?", "Đăng nhập, vào Đăng chỗ nghỉ, chọn loại hình, điền thông tin, thêm phòng, tiện nghi, ảnh và giá. Chỗ nghỉ ở trạng thái Chờ duyệt cho đến khi quản trị viên phê duyệt."],
];

export const metadata = { title: "Trợ giúp" };

export default function HelpPage() {
  return (
    <div>
      <section className="border-b border-line bg-sand py-10">
        <div className="container-page">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-dark">Trợ giúp</p>
          <h1 className="mt-2 font-display text-3xl font-extrabold sm:text-4xl">Chúng tôi có thể giúp gì?</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Câu hỏi thường gặp về đặt phòng, xe đưa đón và đăng chỗ nghỉ.
          </p>
        </div>
      </section>

      <section className="container-page py-10">
        <div className="grid gap-4 md:grid-cols-3">
          {[
            ["Đặt phòng", "Tìm, lọc, chọn phòng và thanh toán một lần cho cả phòng lẫn xe đưa đón."],
            ["Chủ nghỉ", "Đăng chỗ nghỉ, quản lý phòng, giá, lịch và đặt phòng của khách."],
            ["An toàn", "Mật khẩu được mã hóa, phiên đăng nhập bảo mật và quyền truy cập được kiểm tra theo vai trò."],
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
            <h2 className="font-display text-lg font-extrabold">Đặt phòng của bạn</h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              Đăng nhập để xem, hủy đặt phòng và theo dõi chuyến xe đưa đón.
            </p>
            <Link href="/login" className="btn btn-primary mt-4 w-full">Đăng nhập</Link>
          </aside>
        </div>
      </section>
    </div>
  );
}
