"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { roleHome, type SessionUser } from "@/lib/auth-shared";
import { Icon, type IconName } from "./icons";

const BENEFITS: { icon: IconName; title: string; body: string }[] = [
  { icon: "calendarCheck", title: "Đặt phòng nhanh", body: "Thông tin khách được điền sẵn từ tài khoản." },
  { icon: "building", title: "Quản lý chỗ nghỉ", body: "Đăng chỗ nghỉ và theo dõi trạng thái duyệt." },
  {
    icon: "shield",
    title: "Phiên bảo mật",
    body: "Mật khẩu hash scrypt, cookie HttpOnly, phân quyền server-side.",
  },
];

const ERROR_TEXT: Record<string, string> = {
  invalid_credentials: "Email hoặc mật khẩu không đúng.",
  email_taken: "Email này đã có tài khoản. Hãy đăng nhập.",
  weak_password: "Mật khẩu cần ít nhất 10 ký tự.",
  invalid_email: "Email chưa đúng định dạng.",
  invalid_name: "Họ tên cần ít nhất 2 ký tự.",
  rate_limited: "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
  database_unavailable: "Hệ thống đăng nhập tạm thời không sẵn sàng.",
};

export function AuthForm({ nextPath }: { nextPath: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function switchMode(next: "login" | "register") {
    setMode(next);
    setError("");
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const response = await fetch(`/api/auth/${mode === "login" ? "login" : "register"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "login" ? { email, password } : { fullName, email, password },
        ),
      });
      const data = (await response.json().catch(() => ({}))) as {
        user?: SessionUser;
        error?: string;
      };

      if (!response.ok || !data.user) {
        setError(ERROR_TEXT[data.error ?? ""] ?? "Không thể đăng nhập lúc này. Vui lòng thử lại.");
        return;
      }

      const target = nextPath !== "/" ? nextPath : roleHome(data.user.role);
      router.push(target);
      router.refresh();
    } catch {
      setError("Không kết nối được máy chủ. Kiểm tra mạng và thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-8 py-10 lg:grid-cols-[1fr_420px] lg:items-center">
      <section className="hidden lg:block">
        <span className="chip chip-teal">Tài khoản SmartBook</span>
        <h1 className="mt-4 font-display text-4xl font-extrabold leading-tight">
          Một tài khoản cho
          <br />
          mọi hành trình.
        </h1>
        <p className="mt-3 max-w-md text-sm leading-7 text-muted">
          Đăng nhập để đặt phòng, xem lại chuyến đi và quản lý chỗ nghỉ của bạn. Thông tin đặt
          phòng được bảo vệ bằng phiên đăng nhập phía máy chủ.
        </p>

        <ul className="mt-7 space-y-4">
          {BENEFITS.map((benefit) => (
            <li key={benefit.title} className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-teal/10 text-teal-dark">
                <Icon name={benefit.icon} size={18} />
              </span>
              <div>
                <p className="text-sm font-bold">{benefit.title}</p>
                <p className="text-xs leading-5 text-muted">{benefit.body}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="card p-6 sm:p-8">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal text-white">
            <Icon name="book" size={19} />
          </span>
          <p className="font-display text-lg font-extrabold">SmartBook</p>
        </div>

        <div className="mt-5 grid grid-cols-2 rounded-xl bg-sand p-1">
          <button
            type="button"
            onClick={() => switchMode("login")}
            aria-pressed={mode === "login"}
            className={`rounded-lg px-3 py-2 text-sm font-bold transition ${
              mode === "login" ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            onClick={() => switchMode("register")}
            aria-pressed={mode === "register"}
            className={`rounded-lg px-3 py-2 text-sm font-bold transition ${
              mode === "register" ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            Tạo tài khoản
          </button>
        </div>

        <h2 className="mt-5 font-display text-2xl font-extrabold">
          {mode === "login" ? "Chào mừng trở lại" : "Bắt đầu với SmartBook"}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {mode === "login"
            ? "Đăng nhập để tiếp tục hành trình của bạn."
            : "Tạo tài khoản miễn phí để đặt phòng và quản lý chỗ nghỉ."}
        </p>

        <form onSubmit={submit} className="mt-5 space-y-4">
          {mode === "register" ? (
            <label className="block">
              <span className="label">Họ và tên</span>
              <input
                className="input"
                data-testid="auth-name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                autoComplete="name"
                placeholder="Nguyễn Minh Anh"
                required
                minLength={2}
                maxLength={120}
              />
            </label>
          ) : null}

          <label className="block">
            <span className="label">Email</span>
            <input
              className="input"
              data-testid="auth-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              placeholder="ban@example.com"
              required
            />
          </label>

          <label className="block">
            <span className="label">Mật khẩu</span>
            <input
              className="input"
              data-testid="auth-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              placeholder={mode === "register" ? "Tối thiểu 10 ký tự" : "Mật khẩu của bạn"}
              required
              minLength={mode === "register" ? 10 : undefined}
              maxLength={200}
            />
          </label>

          {error ? (
            <p role="alert" className="rounded-lg bg-coral/10 px-3 py-2 text-sm font-semibold text-coral-dark">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            data-testid="auth-submit"
            disabled={submitting}
            className="btn btn-primary w-full disabled:opacity-60"
          >
            {submitting
              ? "Đang xử lý..."
              : mode === "login"
                ? "Đăng nhập"
                : "Tạo tài khoản"}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-muted">
          {mode === "login" ? (
            <>
              Chưa có tài khoản?{" "}
              <button type="button" onClick={() => switchMode("register")} className="font-bold text-teal-dark hover:underline">
                Đăng ký ngay
              </button>
            </>
          ) : (
            <>
              Đã có tài khoản?{" "}
              <button type="button" onClick={() => switchMode("login")} className="font-bold text-teal-dark hover:underline">
                Đăng nhập
              </button>
            </>
          )}
        </p>

        <p className="mt-5 border-t border-line pt-4 text-[11px] leading-5 text-muted">
          Bằng việc tiếp tục, bạn đồng ý với{" "}
          <Link href="/legal/terms" className="font-semibold text-teal-dark hover:underline">
            Điều khoản
          </Link>{" "}
          và{" "}
          <Link href="/legal/privacy" className="font-semibold text-teal-dark hover:underline">
            Chính sách quyền riêng tư
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
