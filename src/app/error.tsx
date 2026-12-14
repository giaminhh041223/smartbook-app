"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app] render error:", error);
  }, [error]);

  return (
    <main className="grid min-h-screen place-items-center bg-cream px-4">
      <div className="max-w-lg text-center">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-coral-dark">Đã xảy ra lỗi</p>
        <h1 className="mt-3 font-display text-3xl font-extrabold">SmartBook đang gặp sự cố</h1>
        <p className="mt-3 text-sm leading-7 text-muted">
          Bạn có thể thử tải lại. Nếu sự cố tiếp diễn, vui lòng quay lại sau.
        </p>
        {error.digest ? (
          <p className="mt-2 font-mono text-[11px] text-muted">Mã lỗi: {error.digest}</p>
        ) : null}
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={reset} className="btn btn-primary">
            Thử lại
          </button>
          <Link href="/" className="btn btn-outline">
            Về trang chủ
          </Link>
        </div>
      </div>
    </main>
  );
}
