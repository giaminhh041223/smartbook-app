"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const ERRORS: Record<string, string> = {
  duplicate_plate: "Biển số này đã tồn tại.",
  invalid_vehicle: "Nhập biển số, loại xe và số chỗ hợp lệ.",
  invalid_driver: "Nhập tên và số điện thoại hợp lệ.",
  in_use: "Đã có chuyến gắn với mục này nên không xóa được.",
};

async function send(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  return response.ok ? "" : (ERRORS[data.error ?? ""] ?? "Không thực hiện được. Vui lòng thử lại.");
}

export function PartnerFleetForms() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>, kind: "vehicles" | "drivers") {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    setBusy(true);
    const message = await send(`/api/partner/${kind}`, "POST", values);
    setBusy(false);
    setError(message);
    if (!message) {
      form.reset();
      router.refresh();
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <form onSubmit={(event) => submit(event, "vehicles")} className="card space-y-3 p-4" data-testid="vehicle-form">
        <h2 className="font-display text-lg font-extrabold">Thêm xe</h2>
        <input name="plateNumber" className="input" placeholder="Biển số, ví dụ 43A-123.45" required />
        <input name="vehicleType" className="input" placeholder="Loại xe, ví dụ Xe 4 chỗ" required />
        <input name="capacity" type="number" min={1} max={60} className="input" placeholder="Số chỗ" required />
        <button type="submit" disabled={busy} className="btn btn-primary btn-sm">Thêm xe</button>
      </form>
      <form onSubmit={(event) => submit(event, "drivers")} className="card space-y-3 p-4" data-testid="driver-form">
        <h2 className="font-display text-lg font-extrabold">Thêm tài xế</h2>
        <input name="name" className="input" placeholder="Họ tên" required />
        <input name="phone" className="input" placeholder="Số điện thoại" required />
        <button type="submit" disabled={busy} className="btn btn-primary btn-sm">Thêm tài xế</button>
      </form>
      {error ? <p role="alert" className="text-sm font-semibold text-coral-dark lg:col-span-2">{error}</p> : null}
    </div>
  );
}

export function RemoveFleetItem({ kind, id }: { kind: "vehicles" | "drivers"; id: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  return (
    <span>
      <button
        type="button"
        className="text-xs font-semibold text-coral-dark hover:underline"
        onClick={async () => {
          const message = await send(`/api/partner/${kind}/${id}`, "DELETE");
          setError(message);
          if (!message) router.refresh();
        }}
      >
        Xóa
      </button>
      {error ? <span role="alert" className="ml-2 text-[11px] text-coral-dark">{error}</span> : null}
    </span>
  );
}
