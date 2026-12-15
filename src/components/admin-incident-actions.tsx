"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { vnd } from "@/lib/format";

type Alternative = {
  roomTypeId: string; roomName: string; hotelName: string; stars: number; distanceKm: number;
  pricePerNight: number; total: number; difference: number;
};

const ERRORS: Record<string, string> = {
  not_late_enough: "Giờ đến của xe cho thấy chuyến chưa muộn quá 15 phút.",
  free_wait_not_elapsed: "Chưa hết thời gian chờ miễn phí của khách.",
  replacement_unavailable: "Phòng này không còn trống cho đủ các đêm.",
  invalid_amount: "Số tiền không hợp lệ.",
  invalid_compensation: "Mức bồi thường không hợp lệ.",
  reason_required: "Cần nhập lý do.",
  incident_not_open: "Sự cố này đã được xử lý.",
  invalid_taxi_amount: "Chi phí taxi phải từ 0 đến 500.000đ.",
};

/** UC-09 and UC-12: the admin's decision buttons for one incident. */
export function AdminIncidentActions({
  id, kind, type, status,
}: { id: string; kind: "TRANSPORT" | "DOUBLE_BOOKED"; type: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [taxi, setTaxi] = useState("");
  const [compensation, setCompensation] = useState("");
  const [options, setOptions] = useState<Alternative[] | null>(null);

  async function act(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/incidents/${id}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(ERRORS[data.error ?? ""] ?? "Không thực hiện được. Vui lòng thử lại.");
        return;
      }
      setOptions(null);
      router.refresh();
    } catch {
      setError("Không kết nối được máy chủ.");
    } finally {
      setBusy(false);
    }
  }

  async function loadOptions() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/incidents/${id}/alternatives`, { credentials: "same-origin" });
      const data = (await response.json().catch(() => ({}))) as { alternatives?: Alternative[]; error?: string };
      if (!response.ok) setError(ERRORS[data.error ?? ""] ?? "Không tải được danh sách phòng.");
      else setOptions(data.alternatives ?? []);
    } catch {
      setError("Không kết nối được máy chủ.");
    } finally {
      setBusy(false);
    }
  }

  const reject = () => {
    const reason = window.prompt("Lý do không xác nhận sự cố (khách sẽ nhận được lý do này)");
    if (reason?.trim()) void act({ action: "reject", reason });
  };

  if (status === "CLOSED") return null;

  return (
    <div className="mt-3 space-y-2" data-testid="incident-actions">
      {status === "RESOLVED" ? (
        <button type="button" disabled={busy} className="btn btn-outline btn-sm" data-testid="incident-close" onClick={() => act({ action: "close" })}>
          Đóng sự cố
        </button>
      ) : null}

      {kind === "TRANSPORT" && status === "OPEN" ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {type === "DRIVER_NO_SHOW" ? (
              <input className="input h-8 w-44 py-1 text-xs" inputMode="numeric" placeholder="Taxi thay thế (≤ 500.000)" value={taxi}
                onChange={(e) => setTaxi(e.target.value.replace(/\D/g, ""))} aria-label="Chi phí taxi" data-testid="incident-taxi" />
            ) : null}
            <input className="input h-8 w-40 py-1 text-xs" inputMode="numeric" placeholder="Bồi thường (tùy chọn)" value={compensation}
              onChange={(e) => setCompensation(e.target.value.replace(/\D/g, ""))} aria-label="Bồi thường" data-testid="incident-compensation" />
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={busy} className="btn btn-primary btn-sm" data-testid="incident-confirm"
              onClick={() => act({
                action: "confirm",
                ...(taxi ? { taxiReimbursement: Number(taxi) } : {}),
                ...(compensation ? { compensation: Number(compensation) } : {}),
              })}>Xác nhận & xử lý</button>
            <button type="button" disabled={busy} className="btn btn-outline btn-sm" data-testid="incident-reject" onClick={reject}>Từ chối</button>
          </div>
        </>
      ) : null}

      {kind === "DOUBLE_BOOKED" && (status === "OPEN" || status === "VERIFIED") ? (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} className="btn btn-primary btn-sm" data-testid="incident-find-rooms" onClick={loadOptions}>
              Tìm phòng thay thế
            </button>
            <button type="button" disabled={busy} className="btn btn-outline btn-sm" data-testid="incident-no-room"
              onClick={() => {
                if (window.confirm("Không có phòng phù hợp? Khách sẽ được hoàn tiền đầy đủ kèm bồi thường.")) {
                  void act({ action: "no_room", ...(compensation ? { compensation: Number(compensation) } : {}) });
                }
              }}>
              Không có phòng → hoàn tiền
            </button>
            {status === "OPEN" ? (
              <button type="button" disabled={busy} className="btn btn-outline btn-sm" data-testid="incident-reject" onClick={reject}>Không xác nhận</button>
            ) : null}
          </div>
          {options ? (
            options.length ? (
              <ul className="space-y-1" data-testid="incident-options">
                {options.map((option) => (
                  <li key={option.roomTypeId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sand px-3 py-2 text-xs" data-testid="incident-option">
                    <span>
                      <strong>{option.hotelName}</strong> · {option.roomName} · {option.stars}★ · {option.distanceKm} km · {vnd(option.total)}
                      {option.difference > 0 ? ` (quỹ bù ${vnd(option.difference)})` : ""}
                    </span>
                    <button type="button" disabled={busy} className="btn btn-primary btn-sm" data-testid="incident-offer"
                      onClick={() => act({ action: "offer", roomTypeId: option.roomTypeId })}>Đề xuất</button>
                  </li>
                ))}
              </ul>
            ) : <p className="text-xs text-muted" data-testid="incident-no-options">Không có phòng tương đương còn trống.</p>
          ) : null}
        </>
      ) : null}

      {error ? <p role="alert" className="text-xs font-semibold text-coral-dark" data-testid="incident-error">{error}</p> : null}
    </div>
  );
}
