"use client";

import { useState } from "react";
import { formatDate, formatDateTime } from "@/lib/format";

type Result = {
  code: string;
  guestName: string;
  alreadyCheckedIn: boolean;
  rooms: { name: string; quantity: number; checkIn: string; checkOut: string }[];
  rides: { pickupTime: string; status: string; driverName: string | null; driverPhone: string | null; plateNumber: string | null }[];
};

const ERRORS: Record<string, string> = {
  invalid_code: "Mã đặt chỗ chưa đúng định dạng.",
  booking_not_found: "Không tìm thấy mã này tại chỗ nghỉ. Vui lòng kiểm tra lại hoặc gặp lễ tân.",
  booking_not_active: "Đặt chỗ này không còn hiệu lực. Vui lòng gặp lễ tân.",
  too_early: "Chưa đến ngày nhận phòng.",
  stay_over: "Kỳ lưu trú của mã này đã kết thúc.",
  rate_limited: "Quá nhiều lần thử. Vui lòng gặp lễ tân.",
};

/** BR-12: a large, simple screen for a guest at the lobby. */
export function KioskCheckIn() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/host/kiosk/check-in", {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ code }),
      });
      const data = (await response.json().catch(() => ({}))) as { checkIn?: Result; error?: string; };
      if (!response.ok || !data.checkIn) {
        setError(ERRORS[data.error ?? ""] ?? "Không thực hiện được. Vui lòng gặp lễ tân.");
        return;
      }
      setResult(data.checkIn);
    } catch {
      setError("Không kết nối được máy chủ. Vui lòng gặp lễ tân.");
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <div className="card mx-auto max-w-2xl p-8 text-center" data-testid="kiosk-result">
        <h2 className="font-display text-3xl font-extrabold">Xin chào {result.guestName}</h2>
        <p className="mt-2 text-lg font-semibold text-teal-dark" data-testid="kiosk-status">
          {result.alreadyCheckedIn ? "Bạn đã nhận phòng trước đó." : "Nhận phòng thành công."}
        </p>
        <ul className="mt-6 space-y-2 text-lg" data-testid="kiosk-rooms">
          {result.rooms.map((room) => (
            <li key={`${room.name}${room.checkIn}`}>
              {room.quantity} × <strong>{room.name}</strong>, {formatDate(room.checkIn)} – {formatDate(room.checkOut)}
            </li>
          ))}
        </ul>
        {result.rides.length ? (
          <div className="mt-6 rounded-xl bg-sand/70 p-4 text-left" data-testid="kiosk-rides">
            <p className="font-bold">Xe đưa đón</p>
            <ul className="mt-2 space-y-1 text-sm">
              {result.rides.map((ride) => (
                <li key={ride.pickupTime}>
                  Giờ đón <strong>{formatDateTime(ride.pickupTime)}</strong>
                  {ride.driverName ? ` · Tài xế ${ride.driverName} (${ride.driverPhone}), biển số ${ride.plateNumber}` : " · Chưa có thông tin tài xế, chúng tôi sẽ gửi khi có."}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <button type="button" className="btn btn-primary mt-8" data-testid="kiosk-done" onClick={() => { setResult(null); setCode(""); }}>
          Xong
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="card mx-auto max-w-xl p-8 text-center">
      <h2 className="font-display text-2xl font-extrabold">Nhận phòng tự động</h2>
      <p className="mt-2 text-sm text-muted">Nhập mã đặt chỗ trong email xác nhận của bạn.</p>
      <input
        className="input mt-6 text-center font-mono text-2xl uppercase tracking-widest"
        value={code}
        onChange={(event) => setCode(event.target.value)}
        placeholder="SB-2612-ABC123"
        autoFocus
        autoComplete="off"
        data-testid="kiosk-code"
      />
      {error ? <p role="alert" className="mt-3 text-sm font-semibold text-coral-dark" data-testid="kiosk-error">{error}</p> : null}
      <button type="submit" disabled={busy || code.trim().length < 6} className="btn btn-primary mt-6 w-full" data-testid="kiosk-submit">
        Nhận phòng
      </button>
    </form>
  );
}
