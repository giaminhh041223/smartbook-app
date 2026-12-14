"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const ERRORS: Record<string, string> = {
  already_cancelled: "Đặt phòng này đã được hủy.",
  cannot_cancel_after_checkin: "Không thể hủy sau ngày nhận phòng.",
  not_cancellable: "Trạng thái đặt phòng này không thể hủy.",
  forbidden: "Bạn không có quyền hủy đặt phòng này.",
  rate_limited: "Bạn thao tác quá nhanh. Vui lòng thử lại sau.",
};

export function CancelBookingButton({
  bookingId,
  code,
}: {
  bookingId: string;
  code: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function cancel() {
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/bookings/${bookingId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ reason: "Khách hủy từ trang tài khoản" }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(ERRORS[data.error ?? ""] ?? "Không thể hủy đặt phòng. Vui lòng thử lại.");
        return;
      }
      setConfirming(false);
      router.refresh();
    } catch {
      setError("Không kết nối được máy chủ. Vui lòng thử lại.");
    } finally {
      setPending(false);
    }
  }

  if (!confirming) {
    return (
      <div>
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="text-xs font-semibold text-coral-dark underline-offset-2 hover:underline"
        >
          Hủy đặt phòng
        </button>
        {error ? (
          <p role="alert" className="mt-1 text-xs font-semibold text-coral-dark">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-coral/20 bg-coral/5 p-3">
      <p className="text-xs font-semibold text-ink">
        Hủy booking {code}? Hoàn tiền dự kiến tùy thời điểm hủy.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={cancel}
          disabled={pending}
          className="rounded-full bg-coral px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
        >
          {pending ? "Đang hủy..." : "Xác nhận hủy"}
        </button>
        <button
          type="button"
          onClick={() => {
            setConfirming(false);
            setError("");
          }}
          disabled={pending}
          className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-ink ring-1 ring-line disabled:opacity-60"
        >
          Giữ booking
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-xs font-semibold text-coral-dark">
          {error}
        </p>
      ) : null}
    </div>
  );
}
