"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function AdminReviewToggle({ reviewId, hidden }: { reviewId: string; hidden: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function toggle() {
    let reason = "";
    if (!hidden) {
      if (!window.confirm("Ẩn đánh giá này khỏi trang công khai?")) return;
      reason = window.prompt("Lý do ẩn (tùy chọn):") ?? "";
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/reviews/${reviewId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ hidden: !hidden, reason }),
      });
      if (!response.ok) {
        setError("Không thể cập nhật đánh giá.");
        return;
      }
      router.refresh();
    } catch {
      setError("Không kết nối được máy chủ.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        className={`rounded-full px-3 py-1.5 text-xs font-bold disabled:opacity-50 ${
          hidden ? "bg-teal/10 text-teal-dark" : "bg-coral/10 text-coral-dark"
        }`}
      >
        {busy ? "Đang lưu…" : hidden ? "Hiện lại" : "Ẩn"}
      </button>
      {error ? <p role="alert" className="mt-1 text-[10px] font-semibold text-coral-dark">{error}</p> : null}
    </div>
  );
}
