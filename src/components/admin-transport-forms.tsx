"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { vnd } from "@/lib/format";

const ERRORS: Record<string, string> = {
  partner_incomplete: "Cần số giấy phép và số hợp đồng trước khi kích hoạt.",
  partner_terminated: "Đối tác đã chấm dứt hợp tác, không thể mở lại.",
  duplicate_partner: "Số giấy phép hoặc hợp đồng đã được dùng.",
  duplicate_route: "Tuyến, loại xe này đã có giá cho đối tác.",
  invalid_price: "Giá không hợp lệ (1.000 – 50.000.000 ₫).",
  invalid_route: "Điểm đón, điểm đến hoặc loại xe chưa hợp lệ.",
  invalid_capacity: "Số chỗ hoặc hành lý chưa hợp lệ.",
  invalid_partner_name: "Tên đối tác quá ngắn.",
  invalid_sla: "Thời gian phản hồi phải từ 1 đến 1440 phút.",
  user_not_found: "Không tìm thấy tài khoản với email này.",
  cannot_change_admin: "Không thể gán tài khoản admin.",
};

async function call(url: string, method: string, body: unknown) {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  return response.ok ? "" : (ERRORS[data.error ?? ""] ?? "Không thực hiện được. Vui lòng thử lại.");
}

function useAction() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(url: string, method: string, body: unknown, after?: () => void) {
    setBusy(true);
    const message = await call(url, method, body);
    setBusy(false);
    setError(message);
    if (!message) {
      after?.();
      router.refresh();
    }
  }
  return { error, busy, run };
}

export function AdminPartnerForm() {
  const { error, busy, run } = useAction();
  return (
    <form
      className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5"
      data-testid="partner-form"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const values = Object.fromEntries(new FormData(form).entries());
        void run("/api/admin/partners", "POST", values, () => form.reset());
      }}
    >
      <input name="name" className="input" placeholder="Tên công ty vận chuyển" required />
      <input name="licenceNo" className="input" placeholder="Số giấy phép kinh doanh vận tải" />
      <input name="contractNo" className="input" placeholder="Số hợp đồng / SLA" />
      <input name="slaResponseMinutes" type="number" min={1} max={1440} defaultValue={30} className="input" aria-label="Phút phản hồi" />
      <select name="status" className="input" defaultValue="INACTIVE" aria-label="Trạng thái">
        <option value="INACTIVE">Chưa kích hoạt</option>
        <option value="ACTIVE">Kích hoạt ngay</option>
      </select>
      <div className="sm:col-span-2 lg:col-span-5">
        <button type="submit" disabled={busy} className="btn btn-primary btn-sm">Thêm đối tác</button>
        {error ? <span role="alert" className="ml-3 text-xs font-semibold text-coral-dark" data-testid="partner-error">{error}</span> : null}
      </div>
    </form>
  );
}

export function AdminPartnerControls({ id, status, terminated }: { id: string; status: string; terminated: boolean }) {
  const { error, busy, run } = useAction();
  const [value, setValue] = useState(status);
  const [email, setEmail] = useState("");
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5">
        <select
          className="input h-8 max-w-36 py-1 text-xs" value={value} disabled={terminated || busy}
          onChange={(event) => setValue(event.target.value)} aria-label="Trạng thái đối tác"
        >
          <option value="ACTIVE">ACTIVE</option>
          <option value="INACTIVE">INACTIVE</option>
          <option value="TERMINATED">TERMINATED</option>
        </select>
        <button
          type="button" disabled={terminated || busy || value === status}
          onClick={() => run(`/api/admin/partners/${id}`, "PATCH", { status: value })}
          className="rounded-full bg-ink px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-30"
        >
          Lưu
        </button>
      </div>
      <div className="flex items-center gap-1.5">
        <input
          className="input h-8 max-w-44 py-1 text-xs" placeholder="Email tài khoản đối tác" type="email"
          value={email} onChange={(event) => setEmail(event.target.value)}
        />
        <button
          type="button" disabled={busy || !email}
          onClick={() => run(`/api/admin/partners/${id}/accounts`, "POST", { email }, () => setEmail(""))}
          className="rounded-full border border-line px-2.5 py-1 text-[11px] font-bold disabled:opacity-30"
        >
          Gán
        </button>
      </div>
      {error ? <p role="alert" className="text-[11px] font-semibold text-coral-dark">{error}</p> : null}
    </div>
  );
}

export function AdminFareForm({
  partners,
  destinations,
}: {
  partners: { id: string; name: string }[];
  destinations: { id: string; name: string }[];
}) {
  const { error, busy, run } = useAction();
  return (
    <form
      className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4"
      data-testid="fare-form"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const values = Object.fromEntries(new FormData(form).entries());
        void run("/api/admin/route-fares", "POST", values, () => form.reset());
      }}
    >
      <select name="partnerId" className="input" required aria-label="Đối tác">
        {partners.map((partner) => <option key={partner.id} value={partner.id}>{partner.name}</option>)}
      </select>
      <select name="destinationId" className="input" required aria-label="Khu vực">
        {destinations.map((destination) => <option key={destination.id} value={destination.id}>{destination.name}</option>)}
      </select>
      <select name="direction" className="input" aria-label="Chiều">
        <option value="to_property">Đến chỗ nghỉ</option>
        <option value="from_property">Từ chỗ nghỉ</option>
      </select>
      <input name="vehicleType" className="input" placeholder="Loại xe, ví dụ Xe 4 chỗ" required />
      <input name="origin" className="input" placeholder="Điểm đón (sân bay, ga, bến xe)" required />
      <input name="destination" className="input" placeholder="Điểm đến" required />
      <input name="capacity" type="number" min={1} max={60} className="input" placeholder="Số chỗ" required />
      <input name="luggageLimit" type="number" min={0} max={100} className="input" placeholder="Số hành lý tối đa" required />
      <input name="price" type="number" min={1000} step={1000} className="input" placeholder="Giá cố định (₫)" required />
      <div className="sm:col-span-2 lg:col-span-3">
        <button type="submit" disabled={busy} className="btn btn-primary btn-sm">Thêm tuyến</button>
        {error ? <span role="alert" className="ml-3 text-xs font-semibold text-coral-dark" data-testid="fare-error">{error}</span> : null}
      </div>
    </form>
  );
}

export function AdminFareControls({ id, price, active }: { id: string; price: number; active: boolean }) {
  const { error, busy, run } = useAction();
  const [value, setValue] = useState(String(price));
  return (
    <div>
      <div className="flex items-center gap-1.5">
        <input
          className="input h-8 w-28 py-1 text-xs" type="number" min={1000} step={1000}
          value={value} onChange={(event) => setValue(event.target.value)} aria-label={`Giá hiện tại ${vnd(price)}`}
        />
        <button
          type="button" disabled={busy || Number(value) === price}
          onClick={() => run(`/api/admin/route-fares/${id}`, "PATCH", { price: Number(value) })}
          className="rounded-full bg-ink px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-30"
        >
          Lưu
        </button>
        <button
          type="button" disabled={busy}
          onClick={() => run(`/api/admin/route-fares/${id}`, "PATCH", { active: !active })}
          className="rounded-full border border-line px-2.5 py-1 text-[11px] font-bold whitespace-nowrap"
        >
          {active ? "Tạm ngưng" : "Bật lại"}
        </button>
      </div>
      {error ? <p role="alert" className="mt-1 text-[11px] font-semibold text-coral-dark">{error}</p> : null}
    </div>
  );
}
