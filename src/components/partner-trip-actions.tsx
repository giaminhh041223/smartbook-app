"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Option = { id: string; label: string };

const ERRORS: Record<string, string> = {
  vehicle_busy: "Xe này đã có chuyến trùng giờ. Hãy chọn xe khác.",
  driver_busy: "Tài xế này đã có chuyến trùng giờ. Hãy chọn tài xế khác.",
  vehicle_too_small: "Xe không đủ chỗ cho số khách của chuyến.",
  vehicle_not_found: "Không tìm thấy xe.",
  driver_not_found: "Không tìm thấy tài xế.",
  trip_not_assignable: "Chuyến này không còn nhận được nữa.",
  pickup_passed: "Đã quá giờ đón.",
  too_early: "Chỉ báo đã đến hoặc hoàn thành từ 1 giờ trước giờ đón.",
  trip_not_assigned: "Chuyến chưa có xe và tài xế.",
  type_not_allowed: "Đối tác chỉ có thể báo khách vắng mặt.",
};

/** UC-07: assign a vehicle and a driver, decline, or report arrival and completion. */
export function PartnerTripActions({
  tripId,
  status,
  vehicleId,
  driverId,
  vehicles,
  drivers,
}: {
  tripId: string;
  status: string;
  vehicleId: string | null;
  driverId: string | null;
  vehicles: Option[];
  drivers: Option[];
}) {
  const router = useRouter();
  const [vehicle, setVehicle] = useState(vehicleId ?? "");
  const [driver, setDriver] = useState(driverId ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function act(action: string, extra: Record<string, unknown> = {}) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/partner/trips/${tripId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action, ...extra }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(ERRORS[data.error ?? ""] ?? "Không thực hiện được. Vui lòng thử lại.");
        return;
      }
      router.refresh();
    } catch {
      setError("Không kết nối được máy chủ.");
    } finally {
      setBusy(false);
    }
  }

  if (!["REQUESTED", "ASSIGNED", "UNASSIGNED"].includes(status)) return null;

  return (
    <div className="mt-3 space-y-2" data-testid="trip-actions">
      <div className="grid gap-2 sm:grid-cols-2">
        <select className="input h-9 py-1 text-sm" value={vehicle} onChange={(e) => setVehicle(e.target.value)} aria-label="Xe" data-testid="trip-vehicle">
          <option value="">Chọn xe…</option>
          {vehicles.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
        <select className="input h-9 py-1 text-sm" value={driver} onChange={(e) => setDriver(e.target.value)} aria-label="Tài xế" data-testid="trip-driver">
          <option value="">Chọn tài xế…</option>
          {drivers.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button" disabled={busy || !vehicle || !driver} data-testid="trip-assign"
          onClick={() => act("assign", { vehicleId: vehicle, driverId: driver })}
          className="btn btn-primary btn-sm disabled:opacity-50"
        >
          {status === "ASSIGNED" ? "Đổi xe / tài xế" : "Nhận chuyến"}
        </button>
        <button
          type="button" disabled={busy} data-testid="trip-decline"
          onClick={() => {
            const reason = window.prompt("Lý do không nhận được chuyến (không bắt buộc)") ?? null;
            if (reason !== null) void act("decline", { reason });
          }}
          className="btn btn-outline btn-sm"
        >
          Không nhận được
        </button>
        {status === "ASSIGNED" ? (
          <>
            <button type="button" disabled={busy} onClick={() => act("arrived")} className="btn btn-outline btn-sm" data-testid="trip-arrived">
              Đã đến điểm đón
            </button>
            <button type="button" disabled={busy} onClick={() => act("complete")} className="btn btn-outline btn-sm" data-testid="trip-complete">
              Hoàn thành
            </button>
            <button
              type="button" disabled={busy} data-testid="trip-guest-absent"
              onClick={() => {
                if (window.confirm("Báo khách không đến? Quản trị viên sẽ kiểm tra thời gian chờ miễn phí (15 phút, sân bay 60 phút sau giờ hạ cánh).")) void act("guest_absent");
              }}
              className="btn btn-outline btn-sm"
            >
              Khách vắng mặt
            </button>
          </>
        ) : null}
      </div>
      {error ? <p role="alert" className="text-xs font-semibold text-coral-dark" data-testid="trip-error">{error}</p> : null}
    </div>
  );
}
