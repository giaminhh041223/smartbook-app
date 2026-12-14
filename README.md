# SmartBook

Nền tảng đặt phòng và quản lý chỗ nghỉ cho đồ án môn học **Phân tích & Thiết kế Hệ thống Thông tin (IT3120)**.

> Đây là sản phẩm **original**, lấy cảm hứng từ các pattern UX/IA đã khảo sát (search + faceted filter, hotel detail, room/rate table, host onboarding). Không chứa mã, ảnh, nội dung hay dữ liệu của Booking.com.

## Tính năng

### Customer
- Tìm kiếm theo điểm đến, ngày, số khách/phòng; **lọc theo tồn kho thực tế từng đêm**.
- Faceted filter, sort, pagination; giá “từ” phản ánh hạng phòng còn trống cho ngày đã chọn.
- Chi tiết chỗ nghỉ: gallery lightbox, tiện nghi, review, bản đồ OpenStreetMap thật, chính sách.
- Bảng phòng hiển thị hết phòng/còn phòng theo ngày; tính giá + thuế/phí.
- Đăng ký/đăng nhập, đặt phòng có idempotency và chống overbooking, xem/hủy booking tại `/account`.
- Đánh giá sau khi trả phòng (một review/booking), favorites, deals và Genius đọc dữ liệu DB.

### Host
- Onboarding 7 bước ghi đầy đủ property, phòng, tiện nghi, ảnh, chính sách vào DB trong một transaction.
- Listing tạo hotel **draft** + room_types + rate_plans + images; admin duyệt mới xuất hiện công khai.
- Dashboard/properties/reservations/calendar/analytics đọc DB thật; sửa giá/tồn kho, pause/resume, xóa khi nháp/bị từ chối.
- Calendar đóng/mở lưu `calendar_days` và chặn booking ngay qua engine tồn kho.

### Admin
- Dashboard KPI đọc DB: chỗ nghỉ, booking, doanh thu, người dùng, review, hồ sơ chờ duyệt.
- Duyệt/từ chối/tạm dừng chỗ nghỉ host; hủy booking; đổi vai người dùng; ẩn/hiện review.
- Audit log cho thao tác quản trị.
- Open dataset TidyTuesday chỉ còn là khối **tham chiếu** được label rõ, không trộn với KPI vận hành.

## Stack

- Next.js 16 (App Router) + React 19 + TypeScript
- Tailwind CSS v4
- Supabase Postgres (server-side qua `DATABASE_URL`)
- Auth first-party: mật khẩu scrypt, session token hash trong DB, cookie HttpOnly
- Ảnh: generated originals (ImageGen) + ảnh CC từ Wikimedia Commons

## Chạy local

```bash
npm install
npm run db:migrate
npm run dev
```

Mở http://localhost:3000.

### Biến môi trường

`.env.local` (đã gitignore) cần:

- `DATABASE_URL` — Supabase Session pooler.
- `NEXT_PUBLIC_SUPABASE_URL` — URL project (hiện chưa dùng cho Auth vì anon key trống).
- `NEXT_PUBLIC_SITE_URL` — URL công khai dùng cho canonical/OG/sitemap (mặc định `http://localhost:3000`).
- `SMARTBOOK_DEMO_ADMIN_EMAIL`, `SMARTBOOK_DEMO_ADMIN_PASSWORD` — tài khoản admin demo local.
- `SMARTBOOK_DEMO_HOST_EMAIL`, `SMARTBOOK_DEMO_HOST_PASSWORD` — tài khoản host demo local (sở hữu listing Sông Hàn).

Khi có `NEXT_PUBLIC_SUPABASE_ANON_KEY`, có thể thay lớp session first-party bằng Supabase Auth mà không đổi schema nghiệp vụ.

### Tạo/đặt lại mật khẩu tài khoản

```bash
AUTH_EMAIL=admin@smartbook.vn AUTH_PASSWORD='...' AUTH_ROLE=admin npm run auth:set-password
```

Script hash mật khẩu bằng scrypt và thu hồi session cũ của tài khoản.

## Dữ liệu & migration

- `supabase/migrations/0001_schema.sql` — schema gốc.
- `0002_auth_sessions.sql` — session auth.
- `0003_rls_hardening.sql` — bỏ policy demo, chặn browser role đọc bảng cá nhân.
- `0004`–`0007` — tồn kho, idempotency, hủy booking, event log, email outbox.
- `0008`–`0009` — host product liên kết hotel/room_types, audit log.
- `0010`–`0011` — moderation review, review gắn user/booking.
- `supabase/seed.sql` — 144 hotel (120 synthetic + 24 OSM) / 864 phòng / 1.728 rate plan / 1.152 review / 12.000 booking.

```bash
npm run db:migrate      # áp dụng toàn bộ migration
npm run db:validate     # schema + seed trên PGlite
npm run db:import       # import seed rồi áp dụng migration (destructive)
npm run db:sync-stats   # đồng bộ reviewCount/rating/priceFrom trong JSON local
```

Sau `db:import`, chạy lại `auth:set-password` để tạo tài khoản admin.

## SEO, vận hành & kiểm thử

- Metadata động, canonical, Open Graph/Twitter cho trang chỗ nghỉ; search page `noindex`.
- `robots.txt` chặn khu vực riêng; `sitemap.xml` gồm trang tĩnh + 144 chỗ nghỉ + host listing đã duyệt.
- JSON-LD `Hotel` + `BreadcrumbList` trên trang chỗ nghỉ.
- `GET /api/health` trả trạng thái DB, latency, uptime; mọi response có `X-Request-Id` để đối chiếu log.
- Axe audit: public + account/host/admin, 390px và 1440px — 0 violation.

```bash
npm run lint
npm run typecheck
npm run verify                  # lint + typecheck + build
npm run test:smoke              # route/API/security, cần server chạy
npm run test:booking-integrity  # idempotency, overbooking đồng thời, hủy, outbox
npm run test:host-flow          # tạo listing → duyệt → calendar → booking → pause/resume
npm run test:admin-flow         # role, moderation, admin cancel, audit
```

Các bài smoke, booking-integrity, host-flow và admin-flow cần môi trường thử nghiệm riêng với tài khoản demo và `DATABASE_URL`; không dùng cơ sở dữ liệu production.

CI sinh kiểu route trước typecheck, chạy build và các bài kiểm thử hồi quy cô lập dưới đây. Bài kiểm luồng demo áp dụng migration trên PGlite trong bộ nhớ và gọi các route với phiên thử giả lập; nó không mở trình duyệt hoặc kết nối Supabase:

```bash
node scripts/test-availability.mjs
node scripts/test-room-quantity.mjs
node scripts/test-booking-confirmation.mjs
node scripts/test-demo-flow.mjs
```

## Tài khoản demo

- Admin: `admin@smartbook.vn` — mật khẩu trong `SMARTBOOK_DEMO_ADMIN_PASSWORD` ở `.env.local`.
- Host: `host.demo@smartbook.vn` — mật khẩu trong `SMARTBOOK_DEMO_HOST_PASSWORD` ở `.env.local`; sở hữu listing “Sông Hàn Riverside Hotel”.
- Khách: tự đăng ký tại `/login`.

## Giới hạn đã biết

- Chưa tích hợp cổng thanh toán thật; booking dùng phương thức thanh toán tại chỗ nghỉ.
- Email giao dịch mới được đưa vào `notification_outbox`, chưa có worker gửi email/SMTP.
- Ảnh host chọn từ thư viện demo; chưa upload Supabase Storage.
- Giao diện chỉ tiếng Việt/VND (không có selector ngôn ngữ/tiền tệ).
- Rate limit đang lưu trong bộ nhớ process; production cần Redis/Upstash hoặc edge limiter.
- Error tracking/APM/backup runbook chưa cấu hình; `/api/health` và `X-Request-Id` là lớp quan sát tối thiểu.
- Chưa có Lighthouse performance budget tự động; cần đo trên môi trường staging với CDN thật.

## Credits & pháp lý

- Ảnh: generated originals + Wikimedia Commons (CC0/CC BY/CC BY-SA) — xem [public/images/CREDITS.md](public/images/CREDITS.md).
- Dữ liệu: synthetic + OpenStreetMap (ODbL) + open data — xem [data/README.md](data/README.md).
- Không scrape, không sao chép ảnh/nội dung/dữ liệu từ Booking.com hoặc nền tảng thương mại khác.
- Chính sách quyền riêng tư, điều khoản và cookie có tại `/legal/privacy`, `/legal/terms`, `/legal/cookies`.
