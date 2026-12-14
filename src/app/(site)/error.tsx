"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function SiteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[site] render error:", error);
  }, [error]);

  return (
    <div className="container-page py-20">
      <div className="mx-auto max-w-xl text-center">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-coral-dark">Đã xảy ra lỗi</p>
        <h1 className="mt-3 font-display text-3xl font-extrabold">Trang này chưa tải được</h1>
        <p className="mt-3 text-sm leading-7 text-muted">
          Vui lòng thử lại. Nếu lỗi tiếp diễn, hãy quay về trang chủ hoặc liên hệ bộ phận hỗ trợ.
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
    </div>
  );
}
