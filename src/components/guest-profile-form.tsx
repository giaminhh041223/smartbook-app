"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Profile = { fullName: string; email: string; phone: string | null } | null;

const ERRORS: Record<string, string> = {
  invalid_guest_name: "Họ tên cần từ 2 đến 120 ký tự.",
  invalid_email: "Email chưa hợp lệ.",
  invalid_phone: "Số điện thoại chưa hợp lệ.",
  consent_required: "Bạn cần đồng ý lưu thông tin.",
  rate_limited: "Bạn thao tác quá nhanh. Vui lòng thử lại sau.",
};

/** BR-10: details kept for the next booking, only with the guest's consent. */
export function GuestProfileForm({ profile, fallbackName, fallbackEmail }: { profile: Profile; fallbackName: string; fallbackEmail: string }) {
  const router = useRouter();
  const [fullName, setFullName] = useState(profile?.fullName ?? fallbackName);
  const [email, setEmail] = useState(profile?.email ?? fallbackEmail);
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [consent, setConsent] = useState(Boolean(profile));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  async function call(method: "PUT" | "DELETE") {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/account/profile", {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: method === "PUT" ? JSON.stringify({ fullName, email, phone, consent: true }) : undefined,
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setFailed(true);
        setMessage(ERRORS[data.error ?? ""] ?? "Không lưu được. Vui lòng thử lại.");
        return;
      }
      setFailed(false);
      setMessage(method === "PUT" ? "Đã lưu. Lần đặt sau sẽ được điền sẵn." : "Đã xóa thông tin đã lưu.");
      if (method === "DELETE") setConsent(false);
      router.refresh();
    } catch {
      setFailed(true);
      setMessage("Không kết nối được máy chủ.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!consent) {
      if (profile) void call("DELETE");
      else {
        setFailed(true);
        setMessage(ERRORS.consent_required);
      }
      return;
    }
    void call("PUT");
  }

  return (
    <form onSubmit={submit} className="card mt-4 grid gap-4 p-5 sm:grid-cols-2" data-testid="guest-profile-form">
      <label>
        <span className="label">Họ và tên</span>
        <input className="input" value={fullName} onChange={(event) => setFullName(event.target.value)} data-testid="profile-name" />
      </label>
      <label>
        <span className="label">Email</span>
        <input type="email" className="input" value={email} onChange={(event) => setEmail(event.target.value)} data-testid="profile-email" />
      </label>
      <label>
        <span className="label">Số điện thoại</span>
        <input className="input" value={phone} onChange={(event) => setPhone(event.target.value)} data-testid="profile-phone" />
      </label>
      <label className="flex items-start gap-2 text-sm sm:col-span-2">
        <input type="checkbox" className="mt-1" checked={consent} onChange={(event) => setConsent(event.target.checked)} data-testid="profile-consent" />
        <span>
          Tôi đồng ý để SmartBook lưu họ tên, email và số điện thoại này để điền sẵn cho các lần đặt sau. Tôi có thể bỏ chọn và lưu lại bất cứ lúc nào để xóa thông tin đã lưu.
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={busy} className="btn btn-primary btn-sm" data-testid="profile-save">
          {consent ? "Lưu thông tin" : profile ? "Xóa thông tin đã lưu" : "Lưu thông tin"}
        </button>
        {message ? (
          <span role={failed ? "alert" : "status"} className={`text-xs font-semibold ${failed ? "text-coral-dark" : "text-teal-dark"}`} data-testid="profile-message">
            {message}
          </span>
        ) : null}
      </div>
    </form>
  );
}
