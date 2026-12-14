import Link from "next/link";
import { requireUser } from "@/lib/auth-server";
import { getHostProperties } from "@/lib/host";
import { statusLabel, statusTone, typeLabel } from "@/lib/format";

export const metadata = { title: "Chỗ nghỉ của tôi" };

export default async function HostPropertiesPage() {
  const user = await requireUser("/host/properties");
  const properties = await getHostProperties(user.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Chỗ nghỉ của bạn</h1>
          <p className="mt-1 text-sm text-muted">{properties.length} chỗ nghỉ trong tài khoản của bạn.</p>
        </div>
        <Link href="/host/onboarding" className="btn btn-primary">+ Đăng chỗ nghỉ</Link>
      </div>

      {properties.length === 0 ? (
        <div className="card p-10 text-center">
          <h2 className="font-display text-xl font-extrabold">Chưa có chỗ nghỉ</h2>
          <p className="mt-2 text-sm text-muted">
            Hoàn tất quy trình đăng chỗ nghỉ để gửi hồ sơ cho quản trị viên duyệt.
          </p>
          <Link href="/host/onboarding" className="btn btn-primary mt-5">
            Bắt đầu đăng chỗ nghỉ
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {properties.map((property) => (
            <article key={property.id} className="card flex flex-col p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-extrabold">{property.name}</h2>
                  <p className="mt-1 text-xs text-muted">{property.address}</p>
                </div>
                <span className={`chip ${statusTone(property.status)}`}>{statusLabel(property.status)}</span>
              </div>

              {property.status === "rejected" && property.rejectionReason ? (
                <p className="mt-3 rounded-lg bg-coral/10 px-3 py-2 text-xs text-coral-dark">
                  Lý do từ chối: {property.rejectionReason}
                </p>
              ) : null}

              <div className="mt-4">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>Hoàn thiện hồ sơ</span>
                  <span className="font-bold text-ink">{property.completion}%</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-sand">
                  <div className="h-full rounded-full bg-teal" style={{ width: `${property.completion}%` }} />
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-lg bg-sand px-3 py-2">
                  <p className="text-xs text-muted">Loại</p>
                  <p className="font-bold">{typeLabel(property.type)}</p>
                </div>
                <div className="rounded-lg bg-sand px-3 py-2">
                  <p className="text-xs text-muted">Phòng</p>
                  <p className="font-bold">{property.rooms.length}</p>
                </div>
              </div>

              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                <Link href={`/host/properties/${property.id}`} className="btn btn-outline btn-sm flex-1">
                  Quản lý
                </Link>
                {property.status === "live" && property.hotelSlug ? (
                  <Link href={`/hotel/${property.hotelSlug}`} className="btn btn-dark btn-sm flex-1">
                    Xem trên web
                  </Link>
                ) : (
                  <Link href="/host/calendar" className="btn btn-dark btn-sm flex-1">
                    Lịch & giá
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
