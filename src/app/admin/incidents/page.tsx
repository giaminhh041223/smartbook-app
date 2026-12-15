import { AdminIncidentActions } from "@/components/admin-incident-actions";
import { listIncidents } from "@/lib/guarantee/queries";
import { PARTNER_VIOLATION_LIMIT } from "@/lib/guarantee/policy";
import { formatDateTime, vnd } from "@/lib/format";

export const metadata = { title: "Sự cố" };
export const dynamic = "force-dynamic";

const TYPE: Record<string, string> = {
  CAR_UNAVAILABLE: "Không có xe",
  LATE_PICKUP: "Xe đến muộn (>15 phút)",
  DRIVER_NO_SHOW: "Tài xế không đến",
  GUEST_NO_SHOW: "Khách vắng mặt",
  DOUBLE_BOOKED: "Phòng bị đặt trùng",
};
const STATUS_TONE: Record<string, string> = { OPEN: "chip-coral", VERIFIED: "chip-gold", RESOLVED: "chip-teal", CLOSED: "chip" };
const BEARER: Record<string, string> = { FUND: "Quỹ bảo đảm", PROPERTY: "Chỗ nghỉ", PARTNER: "Đối tác" };

/** UC-09 and UC-12: the guarantee queue. Every incident is to be closed within 24 hours. */
export default async function AdminIncidentsPage() {
  const incidents = await listIncidents();
  const open = incidents.filter((item) => item.status === "OPEN" || item.status === "VERIFIED");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Sự cố và bảo đảm</h1>
        <p className="mt-1 text-sm text-muted">
          Xe đưa đón (UC-09) và phòng bị đặt trùng (UC-12). Mỗi sự cố cần được xử lý và đóng trong 24 giờ.
        </p>
        <p className="mt-2 text-sm font-semibold" data-testid="incident-count">
          {open.length} sự cố đang mở{open.some((item) => item.overdue) ? ` · ${open.filter((item) => item.overdue).length} quá hạn` : ""}
        </p>
      </div>

      {incidents.length === 0 ? <p className="card p-6 text-center text-sm text-muted">Chưa có sự cố nào.</p> : (
        <ul className="space-y-3" data-testid="incident-queue">
          {incidents.map((incident) => (
            <li key={incident.id} className="card p-4 text-sm" data-testid="incident-row" data-status={incident.status} data-type={incident.type}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-bold">{TYPE[incident.type] ?? incident.type} · <span className="font-mono text-xs">{incident.bookingCode}</span></p>
                  <p className="text-xs text-muted">
                    {incident.guestName} · {incident.guestPhone ?? "—"} · báo bởi {incident.reporter}
                    {incident.note ? ` · “${incident.note}”` : ""}
                  </p>
                </div>
                <div className="text-right">
                  <span className={`chip ${STATUS_TONE[incident.status]}`}>{incident.status}</span>
                  <p className={`mt-1 text-[11px] ${incident.overdue ? "font-bold text-coral-dark" : "text-muted"}`} data-testid="incident-due">
                    {incident.overdue ? "Quá hạn · " : "Hạn "}{formatDateTime(incident.dueAt)}
                  </p>
                </div>
              </div>

              {incident.kind === "TRANSPORT" ? (
                <p className="mt-2 text-xs">
                  {incident.route} · đón {incident.pickupTime ? formatDateTime(incident.pickupTime) : "—"}
                  {incident.landingTime ? ` · hạ cánh ${formatDateTime(incident.landingTime)}` : ""}
                  {incident.arrivedAt ? ` · xe đến ${formatDateTime(incident.arrivedAt)}` : ""} · {incident.partnerName}
                  {incident.partnerViolations !== null ? ` · vi phạm ${incident.partnerViolations}/${PARTNER_VIOLATION_LIMIT}` : ""}
                </p>
              ) : (
                <p className="mt-2 text-xs">
                  {incident.hotelName} · {incident.roomName} · {incident.checkIn} → {incident.checkOut} · đặt trùng lần {incident.doubleBookingCount ?? 0}
                  {incident.offeredRoomName ? ` · đã đề xuất ${incident.offeredHotelName} – ${incident.offeredRoomName}` : ""}
                </p>
              )}
              {incident.partnerViolations !== null && incident.partnerViolations >= PARTNER_VIOLATION_LIMIT ? (
                <p className="mt-2 rounded-lg bg-coral/10 px-3 py-2 text-xs font-semibold text-coral-dark" data-testid="partner-limit">
                  Đối tác đã vi phạm {incident.partnerViolations} lần: cần xem xét chấm dứt hợp đồng (UC-11, mục Vận chuyển).
                </p>
              ) : null}

              {incident.status === "RESOLVED" || incident.status === "CLOSED" ? (
                <p className="mt-2 text-xs text-muted" data-testid="incident-outcome">
                  {incident.resolution} · hoàn {vnd(incident.refundAmount)}
                  {incident.compensation ? ` + bồi thường ${vnd(incident.compensation)}` : ""}
                  {incident.costBearer ? ` · chi phí do ${BEARER[incident.costBearer] ?? incident.costBearer} chịu (${vnd(incident.costAmount)})` : ""}
                  {incident.penalty ? ` · phạt ${vnd(incident.penalty)}` : ""}
                </p>
              ) : null}

              <AdminIncidentActions id={incident.id} kind={incident.kind} type={incident.type} status={incident.status} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
