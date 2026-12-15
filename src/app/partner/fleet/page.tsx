import { PartnerFleetForms, RemoveFleetItem } from "@/components/partner-fleet-forms";
import { requireRole } from "@/lib/auth-server";
import { getPartnerOfUser, loadFleet } from "@/lib/transport/admin";

export const metadata = { title: "Xe & tài xế" };
export const dynamic = "force-dynamic";

export default async function PartnerFleetPage() {
  const user = await requireRole("partner", "/partner/fleet");
  const partner = await getPartnerOfUser(user.id);
  if (!partner) return <div className="card p-6 text-sm text-muted">Tài khoản chưa gắn với đối tác vận chuyển.</div>;
  const fleet = await loadFleet(partner.id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Xe & tài xế</h1>
        <p className="mt-1 text-sm text-muted">
          Bạn tự điều xe và tài xế của mình cho từng chuyến. Một xe hoặc tài xế không thể nhận hai chuyến trùng giờ.
        </p>
      </div>
      <PartnerFleetForms />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-4">
          <h2 className="font-display text-lg font-extrabold">Xe ({fleet.vehicles.length})</h2>
          <ul className="mt-3 divide-y divide-line text-sm" data-testid="vehicle-list">
            {fleet.vehicles.map((vehicle) => (
              <li key={vehicle.id} className="flex items-center justify-between gap-3 py-2">
                <span><span className="font-bold">{vehicle.plateNumber}</span> · {vehicle.vehicleType} · {vehicle.capacity} chỗ</span>
                <RemoveFleetItem kind="vehicles" id={vehicle.id} />
              </li>
            ))}
            {fleet.vehicles.length === 0 ? <li className="py-2 text-muted">Chưa có xe.</li> : null}
          </ul>
        </section>
        <section className="card p-4">
          <h2 className="font-display text-lg font-extrabold">Tài xế ({fleet.drivers.length})</h2>
          <ul className="mt-3 divide-y divide-line text-sm" data-testid="driver-list">
            {fleet.drivers.map((driver) => (
              <li key={driver.id} className="flex items-center justify-between gap-3 py-2">
                <span><span className="font-bold">{driver.name}</span> · {driver.phone}</span>
                <RemoveFleetItem kind="drivers" id={driver.id} />
              </li>
            ))}
            {fleet.drivers.length === 0 ? <li className="py-2 text-muted">Chưa có tài xế.</li> : null}
          </ul>
        </section>
      </div>
    </div>
  );
}
