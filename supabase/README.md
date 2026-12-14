# SmartBook cloud dataset

Bộ dữ liệu **synthetic** cho đồ án SmartBook, không chứa nội dung/ảnh của Booking.com.

## Quy mô

| Bảng | Số dòng |
|---|---:|
| destinations | 12 |
| amenities | 24 |
| hotels | 144 (120 synthetic + 24 OSM) |
| hotel_images | 576 (9 ảnh Commons được luân phiên; credit trong bảng) |
| hotel_amenities | 1.418 |
| room_types | 864 |
| rate_plans | 1.728 |
| reviews | 1.152 |
| users | 47 |
| bookings | 12.000 |
| host_properties | 12 |
| host_rooms | 36 |
| calendar_days | 720 |
| promotions | 8 |
| genius_tiers | 3 |

## Cấu trúc

- `supabase/migrations/0001_schema.sql` — schema Postgres/Supabase, index, trigger `updated_at`, RLS demo.
- `supabase/seed.sql` — seed đầy đủ; chạy `truncate ... restart identity` trước khi insert.
- `scripts/fetch-osm-hotels.mjs` — lấy 24 khách sạn thật từ OSM (ODbL).
- `scripts/fetch-commons-images.mjs` — lấy ảnh CC từ Wikimedia Commons kèm license/author.
- `scripts/generate-synthetic-data.mjs` — sinh lại SQL + JSON (deterministic seed `20261028`).
- `scripts/validate-db.mjs` — chạy schema + seed trong PGlite (Postgres WASM) để kiểm tra.
- `src/data/hotels.json` — 144 hotel kèm phòng/review cho Next.js.
- `src/data/bookings-sample.json` — 300 booking mẫu cho bảng admin.
- `src/data/host-properties.json` — 12 host property mẫu.
- `src/data/admin-stats.json` — aggregate từ open dataset (không phải dữ liệu Booking.com).

### Nguồn dữ liệu

- Trường `name/address/lat/lng` của 24 hotel có `source='osm'` lấy từ OpenStreetMap, license **ODbL 1.0**, attribution `© OpenStreetMap contributors`.
- Ảnh `source_url/author/license/license_url` lưu trong `hotel_images`; ảnh Commons dùng minh họa và có credit.
- Phần phòng/giá/review còn lại là synthetic, không phải dữ liệu Booking.com.

## Import lên Supabase (khuyến nghị cho đồ án)

### Cách A — chạy script từ máy (nhanh, không cần paste SQL)

1. Supabase Dashboard → project → **Connect** → **Session pooler** → copy URI.
2. Tạo file `.env.local` trong `smartbook-app/` (file này đã nằm trong `.gitignore`):
   ```env
   DATABASE_URL=postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
   ```
   Không gửi URI/mật khẩu qua chat; chỉ lưu local.
3. Chạy:
   ```bash
   npm run db:import
   ```
   Script chạy schema + seed, sau đó in số dòng từng bảng. Seed có `truncate` nên chạy lại sẽ reset dữ liệu demo.

### Cách B — SQL Editor thủ công

1. Tạo project tại [supabase.com](https://supabase.com) (Free: 500 MB DB + 1 GB storage).
2. Mở **SQL Editor**, dán toàn bộ `supabase/migrations/0001_schema.sql` → Run.
3. Dán toàn bộ `supabase/seed.sql` → Run.
4. Lấy `Project URL` + `anon public key` cho `.env.local`:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   ```
5. Ảnh: upload `public/images/*` lên **Storage** (bucket `hotel-images`) hoặc Cloudflare R2, rồi cập nhật `hotel_images.url` nếu cần.

## Import lên Neon / Postgres khác

```bash
# Tạo project Neon Free (1 GB/project), lấy DATABASE_URL
psql "$DATABASE_URL" -f supabase/migrations/0001_schema.sql
psql "$DATABASE_URL" -f supabase/seed.sql
```

> Nếu dùng Supabase, SQL Editor chạy với role `postgres` nên bỏ qua RLS. Khi app dùng `anon key`, các policy demo cho phép đọc catalog và insert booking — **chỉ phù hợp demo**, cần siết lại bằng `auth.uid()` trước khi production.

## Validate local (không cần Docker)

```bash
npm run db:validate
```

Script dùng `@electric-sql/pglite` để chạy schema + seed trong Postgres WASM và in số dòng từng bảng.

## App integration

- `src/lib/db.ts` dùng `DATABASE_URL` server-side (`pg`), có fallback JSON local nếu DB lỗi.
- Catalog (home/search/hotel/booking) đọc từ Supabase qua `getHotelSummaries` / `getHotelFull`.
- `POST /api/bookings` — tạo booking trong bảng `bookings`.
- `POST /api/host-properties` — tạo `host_properties` + `host_rooms`.
- `npm run db:check` — in counts, OSM sample, latest booking/host property.
- Auth/RLS vẫn là demo; API dùng role server, cần Supabase Auth + policy chặt trước production.

## Free tier tham khảo (28/10/2026)

| Dịch vụ | Free | Ghi chú |
|---|---|---|
| Supabase | 500 MB DB + 1 GB storage + 5 GB egress, 2 project | All-in-one, dễ nhất |
| Neon | 1 GB/project, 100 CU-hours, 10 project | Postgres serverless |
| Turso | 5 GB, 100 DB, 500M reads + 10M writes/tháng | SQLite/libSQL |
| Cloudflare R2 | 10 GB storage, egress free | Lưu ảnh |

Nguồn: [Supabase](https://supabase.com/pricing), [Neon](https://neon.com/pricing), [Turso](https://turso.tech/pricing), [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/), [Cloudflare D1](https://developers.cloudflare.com/d1/platform/limits/).

## Ghi chú pháp lý

- Dữ liệu hotel/room/review/booking trong seed là **sinh tự động**, không sao chép từ Booking.com.
- `admin-stats.json` chỉ chứa số liệu tổng hợp từ open dataset TidyTuesday (xem `../data/README.md`); không redistribute CSV gốc.
- Ảnh trong `public/images` được tạo bằng ImageGen, không dùng ảnh của Booking.com.
