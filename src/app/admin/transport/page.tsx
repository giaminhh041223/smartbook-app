import { AdminFareControls, AdminFareForm, AdminPartnerControls, AdminPartnerForm } from "@/components/admin-transport-forms";
import { dbQuery } from "@/lib/db";
import { vnd } from "@/lib/format";
import { listFares, listPartners } from "@/lib/transport/admin";

export const metadata = { title: "Vận chuyển" };
export const dynamic = "force-dynamic";

const STATUS_TONE: Record<string, string> = { ACTIVE: "chip-teal", INACTIVE: "chip-gold", TERMINATED: "chip-coral" };

/** UC-11: transport partners, their routes and fixed prices. */
export default async function AdminTransportPage() {
  const [partners, fares, destinations] = await Promise.all([
    listPartners(),
    listFares(),
    dbQuery<{ id: string; name: string }>("select id, name from destinations order by name"),
  ]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Vận chuyển</h1>
        <p className="mt-1 text-sm text-muted">
          Đối tác vận chuyển có giấy phép, tuyến và giá cố định dùng cho đặt xe đưa đón. Đối tác thiếu giấy phép hoặc hợp đồng không thể kích hoạt.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="font-display text-lg font-extrabold">Đối tác ({partners.length})</h2>
        <AdminPartnerForm />
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm" data-testid="partner-table">
            <thead className="text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3">Đối tác</th>
                <th className="px-4 py-3">Giấy phép / hợp đồng</th>
                <th className="px-4 py-3">Đội xe</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Quản lý</th>
              </tr>
            </thead>
            <tbody>
              {partners.map((partner) => (
                <tr key={partner.id} className="border-t border-line align-top" data-testid="partner-row">
                  <td className="px-4 py-3">
                    <p className="font-semibold">{partner.name}</p>
                    <p className="text-[11px] text-muted">Phản hồi trong {partner.slaResponseMinutes} phút · vi phạm {partner.violationCount}/3</p>
                    {partner.accounts.length ? <p className="text-[11px] text-muted">{partner.accounts.join(", ")}</p> : null}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <p>{partner.licenceNo ?? "Thiếu giấy phép"}</p>
                    <p className="text-muted">{partner.contractNo ?? "Thiếu hợp đồng"}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">{partner.vehicles} xe · {partner.drivers} tài xế · {partner.fares} giá</td>
                  <td className="px-4 py-3"><span className={`chip ${STATUS_TONE[partner.status]}`}>{partner.status}</span></td>
                  <td className="px-4 py-3">
                    <AdminPartnerControls id={partner.id} status={partner.status} terminated={partner.status === "TERMINATED"} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-lg font-extrabold">Tuyến và giá cố định ({fares.length})</h2>
        {partners.length ? (
          <AdminFareForm
            partners={partners.map((partner) => ({ id: partner.id, name: partner.name }))}
            destinations={destinations}
          />
        ) : null}
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm" data-testid="fare-table">
            <thead className="text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3">Khu vực</th>
                <th className="px-4 py-3">Tuyến</th>
                <th className="px-4 py-3">Loại xe</th>
                <th className="px-4 py-3">Đối tác</th>
                <th className="px-4 py-3">Giá</th>
                <th className="px-4 py-3">Chỉnh sửa</th>
              </tr>
            </thead>
            <tbody>
              {fares.map((fare) => (
                <tr key={fare.id} className={`border-t border-line align-top ${fare.active ? "" : "opacity-60"}`} data-testid="fare-row">
                  <td className="px-4 py-3 text-xs font-semibold">{fare.destinationName ?? "—"}</td>
                  <td className="px-4 py-3 text-xs">{fare.origin} → {fare.destination}</td>
                  <td className="px-4 py-3 text-xs">{fare.vehicleType} · {fare.capacity} khách · {fare.luggageLimit} hành lý</td>
                  <td className="px-4 py-3 text-xs">{fare.partnerName}</td>
                  <td className="px-4 py-3 text-xs font-bold">{vnd(fare.price)}{fare.active ? "" : " · tạm ngưng"}</td>
                  <td className="px-4 py-3"><AdminFareControls id={fare.id} price={fare.price} active={fare.active} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
