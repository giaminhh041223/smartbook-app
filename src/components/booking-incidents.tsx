"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { vnd } from "@/lib/format";

type Ride = { id: string; tripId: string | null; label: string; pickupPassed: boolean; tripStatus: string | null };
type Room = { id: string; name: string };
type Incident = {
  id: string; type: string; status: string; resolution: string | null;
  refundAmount: number; compensation: number; offeredRoomName: string | null; offeredHotelName: string | null;
};

const TYPE: Record<string, string> = {
  CAR_UNAVAILABLE: "Không có xe",
  LATE_PICKUP: "Xe đến muộn",
  DRIVER_NO_SHOW: "Tài xế không đến",
  GUEST_NO_SHOW: "Khách vắng mặt",
  DOUBLE_BOOKED: "Phòng không khả dụng",
};
const STATUS: Record<string, string> = {
  OPEN: "Đang xử lý", VERIFIED: "Chờ bạn trả lời", RESOLVED: "Đã giải quyết", CLOSED: "Đã đóng",
};
const ERRORS: Record<string, string> = {
  too_early: "Chỉ báo được sau giờ đón.",
  not_at_check_in: "Chỉ báo được từ ngày nhận phòng.",
  report_window_closed: "Đã quá thời hạn báo sự cố (48 giờ).",
  trip_cancelled: "Chuyến này đã hủy.",
  booking_not_active: "Đặt phòng này không còn hiệu lực.",
  no_offer: "Đề xuất này không còn hiệu lực.",
};

/** UC-09 / UC-12 from the guest's side: report a problem, then answer a replacement room. */
export function BookingIncidents({
  bookingId, rides, rooms, incidents,
}: { bookingId: string; rides: Ride[]; rooms: Room[]; incidents: Incident[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function call(url: string, body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(ERRORS[data.error ?? ""] ?? "Không gửi được. Vui lòng thử lại.");
        return;
      }
      router.refresh();
    } catch {
      setError("Không kết nối được máy chủ.");
    } finally {
      setBusy(false);
    }
  }

  const report = (body: Record<string, unknown>) => call(`/api/bookings/${bookingId}/incidents`, body);
  const reportable = rides.filter((ride) => ride.tripId && !["COMPLETED", "CANCELLED"].includes(ride.tripStatus ?? ""));
  if (!reportable.length && !rooms.length && !incidents.length) return null;

  return (
    <section className="mt-6 rounded-xl border border-line p-4" data-testid="incident-panel" aria-label="Sự cố">
      <h3 className="font-display text-base font-extrabold">Gặp sự cố?</h3>

      {incidents.length ? (
        <ul className="mt-3 space-y-3" data-testid="incident-list">
          {incidents.map((incident) => (
            <li key={incident.id} className="rounded-lg bg-sand p-3 text-sm" data-testid="incident-item">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold">{TYPE[incident.type] ?? incident.type}</span>
                <span className="chip chip-gold" data-testid="incident-status">{STATUS[incident.status] ?? incident.status}</span>
              </div>
              {incident.status === "VERIFIED" && incident.offeredRoomName ? (
                <div className="mt-2 space-y-2" data-testid="incident-offer">
                  <p>
                    Chúng tôi đề xuất phòng <strong>{incident.offeredRoomName}</strong> tại <strong>{incident.offeredHotelName}</strong> cho cùng ngày ở,
                    không phát sinh thêm chi phí cho bạn. Nếu không đồng ý, bạn sẽ được hoàn tiền đầy đủ kèm bồi thường.
                  </p>
                  <div className="flex gap-2">
                    <button type="button" disabled={busy} className="btn btn-primary btn-sm" data-testid="incident-accept"
                      onClick={() => call(`/api/incidents/${incident.id}/answer`, { accept: true })}>Đồng ý chuyển phòng</button>
                    <button type="button" disabled={busy} className="btn btn-outline btn-sm" data-testid="incident-decline"
                      onClick={() => call(`/api/incidents/${incident.id}/answer`, { accept: false })}>Không, hoàn tiền</button>
                  </div>
                </div>
              ) : null}
              {incident.status !== "OPEN" && incident.status !== "VERIFIED" && (incident.refundAmount > 0 || incident.compensation > 0) ? (
                <p className="mt-1 text-xs text-muted" data-testid="incident-money">
                  Hoàn {vnd(incident.refundAmount)}{incident.compensation > 0 ? ` + bồi thường ${vnd(incident.compensation)}` : ""}
                </p>
              ) : null}
              {incident.status === "CLOSED" && incident.resolution ? <p className="mt-1 text-xs text-muted">{incident.resolution}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}

      {reportable.map((ride) => (
        <div key={ride.id} className="mt-3 text-sm" data-testid="report-ride">
          <p className="font-semibold">{ride.label}</p>
          <div className="mt-1 flex flex-wrap gap-2">
            <button type="button" disabled={busy} className="btn btn-outline btn-sm" data-testid="report-car-unavailable"
              onClick={() => report({ type: "CAR_UNAVAILABLE", tripId: ride.tripId })}>Chưa có xe</button>
            {ride.pickupPassed ? (
              <>
                <button type="button" disabled={busy} className="btn btn-outline btn-sm" data-testid="report-late"
                  onClick={() => report({ type: "LATE_PICKUP", tripId: ride.tripId })}>Xe đến muộn</button>
                <button type="button" disabled={busy} className="btn btn-outline btn-sm" data-testid="report-no-show"
                  onClick={() => report({ type: "DRIVER_NO_SHOW", tripId: ride.tripId })}>Tài xế không đến</button>
              </>
            ) : null}
          </div>
        </div>
      ))}

      {rooms.map((room) => (
        <div key={room.id} className="mt-3 text-sm">
          <p className="font-semibold">{room.name}</p>
          <button type="button" disabled={busy} className="btn btn-outline btn-sm mt-1" data-testid="report-room-unavailable"
            onClick={() => report({ type: "DOUBLE_BOOKED", itemId: room.id })}>Chỗ nghỉ không có phòng cho tôi</button>
        </div>
      ))}

      {error ? <p role="alert" className="mt-3 text-xs font-semibold text-coral-dark" data-testid="incident-error">{error}</p> : null}
    </section>
  );
}
