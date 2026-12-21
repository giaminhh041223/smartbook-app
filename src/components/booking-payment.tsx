"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const ERRORS: Record<string, string> = {
  not_payable: "Đặt phòng này không còn ở trạng thái chờ thanh toán.",
  hold_expired: "Đã hết thời gian giữ phòng. Vui lòng đặt lại.",
  rate_limited: "Bạn thao tác quá nhanh. Vui lòng thử lại sau.",
  forbidden: "Bạn không có quyền với đặt phòng này.",
  hold_store_unavailable: "Hệ thống giữ phòng tạm thời không sẵn sàng. Vui lòng thử lại.",
  payment_not_configured: "Cổng thanh toán chưa được cấu hình.",
};

function remaining(expiresAt: string | null, now: number) {
  if (!expiresAt) return null;
  return Math.max(0, Math.floor((Date.parse(expiresAt) - now) / 1000));
}

/**
 * Checkout step after the rooms are held. The countdown mirrors the hold; the server
 * decides what really happens when it ends (UC-08).
 */
export function BookingPayment({
  bookingId,
  expiresAt,
  paymentStatus,
  rideOnly = false,
}: {
  bookingId: string;
  expiresAt: string | null;
  paymentStatus: "PENDING" | "SUCCESS" | "FAILED" | null;
  /** The booking holds a ride and no room, so the wording talks about the car. */
  rideOnly?: boolean;
}) {
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const seconds = remaining(expiresAt, now);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // The gateway tells the server, not the browser, whether the payment worked. While the
  // answer is on its way, look again every few seconds.
  const waiting = paymentStatus === "PENDING";
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => router.refresh(), 4000);
    return () => window.clearInterval(timer);
  }, [waiting, router]);

  async function pay() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/bookings/${bookingId}/pay`, {
        method: "POST",
        credentials: "same-origin",
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        payment?: { paymentUrl?: string };
      };
      if (!response.ok || !data.payment?.paymentUrl) {
        setError(ERRORS[data.error ?? ""] ?? "Không thể mở cổng thanh toán. Vui lòng thử lại.");
        setBusy(false);
        return;
      }
      window.location.assign(data.payment.paymentUrl);
    } catch {
      setError("Không kết nối được máy chủ. Vui lòng thử lại.");
      setBusy(false);
    }
  }

  const expired = seconds === 0;
  const minutes = seconds === null ? 0 : Math.floor(seconds / 60);
  const rest = seconds === null ? 0 : seconds % 60;

  return (
    <div className="mt-5 rounded-xl border border-line p-4" data-testid="booking-payment">
      {seconds !== null ? (
        <p
          className={`text-sm font-semibold ${expired ? "text-coral-dark" : "text-teal-dark"}`}
          role="timer"
          aria-live="off"
          data-testid="hold-countdown"
        >
          {expired
            ? rideOnly
              ? "Đã hết thời gian giữ chuyến xe. Bạn vẫn có thể thử xác nhận nếu xe còn nhận chuyến."
              : "Đã hết thời gian giữ phòng. Bạn vẫn có thể thử xác nhận nếu phòng còn trống."
            : `${rideOnly ? "Chuyến xe" : "Phòng"} đang được giữ cho bạn: ${minutes}:${String(rest).padStart(2, "0")}`}
        </p>
      ) : null}
      {paymentStatus === "PENDING" ? (
        <p className="mt-2 text-sm font-semibold text-gold-dark" role="status" data-testid="payment-waiting">
          Đang chờ cổng thanh toán xác nhận giao dịch của bạn…
        </p>
      ) : null}
      {paymentStatus === "FAILED" ? (
        <p className="mt-2 text-sm font-semibold text-coral-dark" role="status" data-testid="payment-failed">
          Thanh toán không thành công. Bạn có thể thử lại trong thời gian giữ {rideOnly ? "chuyến xe" : "phòng"}.
        </p>
      ) : null}
      <p className="mt-2 text-xs text-muted">
        Thanh toán trực tuyến qua VNPay. Chúng tôi không lưu số thẻ của bạn.
      </p>
      {error ? (
        <p role="alert" className="mt-2 rounded-lg bg-coral/10 px-3 py-2 text-sm font-semibold text-coral-dark">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        onClick={pay}
        disabled={busy}
        data-testid="booking-pay"
        className="btn btn-primary mt-3 disabled:opacity-60"
      >
        {busy ? "Đang chuyển đến cổng thanh toán..." : paymentStatus === "FAILED" ? "Thanh toán lại" : "Thanh toán"}
      </button>
    </div>
  );
}
