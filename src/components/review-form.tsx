"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const ERRORS: Record<string, string> = {
  stay_not_finished: "Bạn chỉ có thể đánh giá sau khi trả phòng.",
  booking_not_eligible: "Booking này không đủ điều kiện đánh giá.",
  already_reviewed: "Bạn đã đánh giá booking này.",
  rate_limited: "Bạn thao tác quá nhanh. Vui lòng thử lại sau.",
  invalid_content: "Tiêu đề cần ít nhất 3 ký tự và nội dung ít nhất 10 ký tự.",
};

export function ReviewForm({
  bookingId,
  hotelName,
}: {
  bookingId: string;
  hotelName: string;
}) {
  const router = useRouter();
  const [score, setScore] = useState(9);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ bookingId, score, title, body }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(ERRORS[data.error ?? ""] ?? "Không thể gửi đánh giá. Vui lòng thử lại.");
        return;
      }
      router.refresh();
    } catch {
      setError("Không kết nối được máy chủ. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="mt-4 rounded-xl border border-line bg-sand/60 p-3">
      <summary className="cursor-pointer text-xs font-bold text-teal-dark">
        Viết đánh giá cho {hotelName}
      </summary>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <label className="block">
          <span className="label">Điểm</span>
          <select className="input" value={score} onChange={(event) => setScore(Number(event.target.value))}>
            {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((value) => (
              <option key={value} value={value}>
                {value} / 10
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Tiêu đề</span>
          <input
            className="input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Trải nghiệm của bạn"
            maxLength={120}
            required
          />
        </label>
        <label className="block">
          <span className="label">Nội dung</span>
          <textarea
            className="input min-h-24"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder="Điều bạn thích, điều cần cải thiện…"
            maxLength={2000}
            required
          />
        </label>
        {error ? <p role="alert" className="text-xs font-semibold text-coral-dark">{error}</p> : null}
        <button type="submit" disabled={busy} className="btn btn-primary btn-sm disabled:opacity-60">
          {busy ? "Đang gửi..." : "Gửi đánh giá"}
        </button>
      </form>
    </details>
  );
}
