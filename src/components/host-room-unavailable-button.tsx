"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const ERRORS: Record<string, string> = {
  item_required: "Booking có nhiều phòng; hãy báo qua quản trị viên.",
  booking_not_active: "Booking này không còn hiệu lực.",
  booking_not_found: "Không tìm thấy booking.",
};

/** UC-12 step 1: the property reports that it cannot give the room it confirmed. */
export function HostRoomUnavailableButton({ bookingId }: { bookingId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function report() {
    const note = window.prompt("Mô tả ngắn lý do không còn phòng (ví dụ: phòng đã bán qua kênh khác)");
    if (note === null) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/host/bookings/${bookingId}/room-unavailable`, {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ note }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) setMessage(ERRORS[data.error ?? ""] ?? "Không gửi được báo cáo.");
      else {
        setMessage("Đã báo quản trị viên. Họ sẽ tìm phòng thay thế cho khách.");
        router.refresh();
      }
    } catch {
      setMessage("Không kết nối được máy chủ.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" disabled={busy} onClick={report} className="text-xs font-semibold text-coral-dark underline-offset-2 hover:underline" data-testid="host-room-unavailable">
        Không còn phòng
      </button>
      {message ? <p className="mt-1 text-[11px] text-muted" data-testid="host-room-unavailable-message">{message}</p> : null}
    </div>
  );
}
