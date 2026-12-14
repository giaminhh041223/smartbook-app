"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { HostProperty } from "@/lib/types";

export function AdminHostActions({
  propertyId,
  status,
}: {
  propertyId: string;
  status: HostProperty["status"];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");

  async function act(action: "approve" | "reject" | "pause" | "resume") {
    if (action === "reject" && reason.trim().length < 3) {
      setError("Nhập lý do từ chối (ít nhất 3 ký tự).");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/host-properties/${propertyId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action, reason: reason.trim() }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(
          data.error === "reason_required"
            ? "Cần nhập lý do từ chối."
            : "Không thể thực hiện thao tác. Vui lòng thử lại.",
        );
        return;
      }
      setRejecting(false);
      setReason("");
      router.refresh();
    } catch {
      setError("Không kết nối được máy chủ.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-w-52">
      <div className="flex flex-wrap gap-1.5">
        {status === "in_review" || status === "rejected" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => act("approve")}
            className="rounded-full bg-teal-dark px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
          >
            Duyệt
          </button>
        ) : null}
        {status === "live" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => act("pause")}
            className="rounded-full bg-gold/20 px-3 py-1.5 text-xs font-bold text-[#8a5a00] disabled:opacity-50"
          >
            Tạm dừng
          </button>
        ) : null}
        {status === "paused" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => act("resume")}
            className="rounded-full bg-teal-dark px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
          >
            Tiếp tục
          </button>
        ) : null}
        {status !== "rejected" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => setRejecting((value) => !value)}
            className="rounded-full bg-coral/10 px-3 py-1.5 text-xs font-bold text-coral-dark disabled:opacity-50"
          >
            Từ chối
          </button>
        ) : null}
      </div>

      {rejecting ? (
        <div className="mt-2">
          <textarea
            className="input min-h-16 text-xs"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Lý do từ chối…"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => act("reject")}
            className="mt-1.5 rounded-full bg-coral px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
          >
            Xác nhận từ chối
          </button>
        </div>
      ) : null}

      {error ? <p role="alert" className="mt-1.5 text-[11px] font-semibold text-coral-dark">{error}</p> : null}
    </div>
  );
}
