"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function AdminRoleSelect({
  userId,
  role,
  isSelf,
}: {
  userId: string;
  role: "customer" | "host" | "admin" | "partner";
  isSelf: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState(role);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/users/${userId}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ role: value }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(
          data.error === "last_admin"
            ? "Không thể bỏ quyền admin cuối cùng."
            : data.error === "self_role_change"
              ? "Không thể tự đổi vai của chính mình."
              : "Không thể đổi vai. Vui lòng thử lại.",
        );
        return;
      }
      router.refresh();
    } catch {
      setError("Không kết nối được máy chủ.");
    } finally {
      setBusy(false);
    }
  }

  if (isSelf) {
    return <span className="chip">{role} · Bạn</span>;
  }

  return (
    <div>
      <div className="flex items-center gap-1.5">
        <select
          className="input h-8 max-w-32 py-1 text-xs"
          value={value}
          onChange={(event) => setValue(event.target.value as typeof value)}
          disabled={busy}
          aria-label="Đổi vai người dùng"
        >
          <option value="customer">customer</option>
          <option value="host">host</option>
          <option value="admin">admin</option>
          {role === "partner" ? <option value="partner" disabled>partner (gán ở Vận chuyển)</option> : null}
        </select>
        <button
          type="button"
          onClick={save}
          disabled={busy || value === role}
          className="rounded-full bg-ink px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-30"
        >
          Lưu
        </button>
      </div>
      {error ? <p role="alert" className="mt-1 text-[10px] font-semibold text-coral-dark">{error}</p> : null}
    </div>
  );
}
