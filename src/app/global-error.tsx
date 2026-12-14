"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="vi">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#fbf7f0",
          color: "#17222b",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <main style={{ maxWidth: 480, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 28, marginBottom: 12 }}>SmartBook đang gặp sự cố</h1>
          <p style={{ color: "#5b6770", lineHeight: 1.7 }}>
            Ứng dụng chưa thể khởi động. Vui lòng thử lại.
          </p>
          {error.digest ? (
            <p style={{ color: "#8a949b", fontSize: 12 }}>Mã lỗi: {error.digest}</p>
          ) : null}
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 20,
              border: 0,
              borderRadius: 999,
              padding: "12px 22px",
              background: "#0f766e",
              color: "white",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Thử lại
          </button>
        </main>
      </body>
    </html>
  );
}
