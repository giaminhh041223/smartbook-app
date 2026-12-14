"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { HostProperty } from "@/lib/types";
import { statusLabel, statusTone, typeLabel } from "@/lib/format";
import { Icon } from "./icons";

type RoomDraft = {
  id: string;
  name: string;
  price: number;
  inventory: number;
  maxGuests: number;
};

export function HostPropertyEditor({ property }: { property: HostProperty }) {
  const router = useRouter();
  const [name, setName] = useState(property.name);
  const [address, setAddress] = useState(property.address);
  const [description, setDescription] = useState(property.description ?? "");
  const [refundable, setRefundable] = useState(property.refundable !== false);
  const [breakfast, setBreakfast] = useState(property.breakfast === true);
  const [pets, setPets] = useState(property.pets === true);
  const [rooms, setRooms] = useState<RoomDraft[]>(
    property.rooms.map((room) => ({
      id: room.id,
      name: room.name,
      price: room.price,
      inventory: room.inventory,
      maxGuests: room.maxGuests ?? 2,
    })),
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  function updateRoom(id: string, partial: Partial<RoomDraft>) {
    setRooms((current) => current.map((room) => (room.id === id ? { ...room, ...partial } : room)));
    setNotice("");
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/host-properties/${property.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          name,
          address,
          description,
          refundable,
          breakfast,
          pets,
          rooms,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(
          data.error === "rate_limited"
            ? "Bạn thao tác quá nhanh. Vui lòng thử lại sau."
            : "Không thể lưu thay đổi. Vui lòng kiểm tra dữ liệu.",
        );
        return;
      }
      setNotice("Đã lưu thay đổi.");
      router.refresh();
    } catch {
      setError("Không kết nối được máy chủ. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(action: "pause" | "resume") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/host-properties/${property.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action }),
      });
      if (!response.ok) {
        setError("Không thể đổi trạng thái chỗ nghỉ.");
        return;
      }
      setNotice(action === "pause" ? "Đã tạm dừng hiển thị." : "Đã tiếp tục hiển thị.");
      router.refresh();
    } catch {
      setError("Không kết nối được máy chủ. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Xóa vĩnh viễn "${property.name}"? Hành động này không thể hoàn tác.`)) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/host-properties/${property.id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(
          data.error === "property_has_bookings"
            ? "Chỗ nghỉ đã có booking nên không thể xóa."
            : "Không thể xóa chỗ nghỉ.",
        );
        return;
      }
      router.push("/host/properties");
    } catch {
      setError("Không kết nối được máy chủ. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  const canDelete = property.status === "draft" || property.status === "rejected";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/host/properties" className="text-xs font-semibold text-muted hover:text-ink">
            ← Chỗ nghỉ của bạn
          </Link>
          <h1 className="mt-1 font-display text-2xl font-extrabold">{property.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span>{typeLabel(property.type)} · {property.city}</span>
            <span className={`chip ${statusTone(property.status)}`}>{statusLabel(property.status)}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {property.status === "live" && property.hotelSlug ? (
            <Link href={`/hotel/${property.hotelSlug}`} className="btn btn-outline btn-sm">
              Xem trên web
            </Link>
          ) : null}
          {property.status === "live" ? (
            <button type="button" onClick={() => changeStatus("pause")} disabled={busy} className="btn btn-outline btn-sm">
              Tạm dừng
            </button>
          ) : null}
          {property.status === "paused" ? (
            <button type="button" onClick={() => changeStatus("resume")} disabled={busy} className="btn btn-primary btn-sm">
              Tiếp tục hiển thị
            </button>
          ) : null}
        </div>
      </div>

      {property.status === "rejected" && property.rejectionReason ? (
        <p className="rounded-xl bg-coral/10 px-4 py-3 text-sm text-coral-dark">
          Hồ sơ bị từ chối: {property.rejectionReason}. Chỉnh sửa và lưu để gửi duyệt lại.
        </p>
      ) : null}
      {property.status === "in_review" ? (
        <p className="rounded-xl bg-gold/15 px-4 py-3 text-sm text-[#8a5a00]">
          Hồ sơ đang chờ quản trị viên duyệt. Bạn vẫn có thể chỉnh sửa thông tin.
        </p>
      ) : null}
      {property.hotelSlug && property.status === "live" ? (
        <p className="text-xs text-muted">Đường dẫn công khai: /hotel/{property.hotelSlug}</p>
      ) : null}

      {notice ? <p role="status" className="rounded-lg bg-teal/10 px-3 py-2 text-sm font-semibold text-teal-dark">{notice}</p> : null}
      {error ? <p role="alert" className="rounded-lg bg-coral/10 px-3 py-2 text-sm font-semibold text-coral-dark">{error}</p> : null}

      <form onSubmit={save} className="card p-5">
        <h2 className="font-display text-xl font-extrabold">Thông tin chỗ nghỉ</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label>
            <span className="label">Tên chỗ nghỉ</span>
            <input className="input" value={name} onChange={(event) => setName(event.target.value)} required />
          </label>
          <label>
            <span className="label">Địa chỉ</span>
            <input className="input" value={address} onChange={(event) => setAddress(event.target.value)} required />
          </label>
          <label className="sm:col-span-2">
            <span className="label">Mô tả</span>
            <textarea className="input min-h-28" value={description} onChange={(event) => setDescription(event.target.value)} />
          </label>
        </div>

        <h3 className="mt-6 font-display text-lg font-extrabold">Chính sách</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {[
            [refundable, setRefundable, "Hủy miễn phí", "Khách được hủy theo chính sách."],
            [breakfast, setBreakfast, "Bữa sáng", "Giá phòng đã gồm bữa sáng."],
            [pets, setPets, "Thú nuôi", "Cho phép mang thú nuôi."],
          ].map(([checked, setter, title, body]) => (
            <label key={String(title)} className="rounded-xl border border-line p-4">
              <span className="flex items-center gap-2 text-sm font-bold">
                <input
                  type="checkbox"
                  checked={Boolean(checked)}
                  onChange={(event) => (setter as (value: boolean) => void)(event.target.checked)}
                  className="h-4 w-4 accent-teal"
                />
                {String(title)}
              </span>
              <span className="mt-1 block text-xs text-muted">{String(body)}</span>
            </label>
          ))}
        </div>

        <h3 className="mt-6 font-display text-lg font-extrabold">Phòng & giá cơ bản</h3>
        <div className="mt-3 space-y-3">
          {rooms.map((room) => (
            <div key={room.id} className="rounded-xl border border-line p-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
                <label>
                  <span className="label">Tên phòng</span>
                  <input className="input" value={room.name} onChange={(event) => updateRoom(room.id, { name: event.target.value })} />
                </label>
                <label>
                  <span className="label">Giá / đêm</span>
                  <input
                    type="number"
                    className="input"
                    value={room.price}
                    onChange={(event) => updateRoom(room.id, { price: Number(event.target.value) })}
                  />
                </label>
                <label>
                  <span className="label">Tồn kho</span>
                  <input
                    type="number"
                    className="input"
                    value={room.inventory}
                    onChange={(event) => updateRoom(room.id, { inventory: Number(event.target.value) })}
                  />
                </label>
                <label>
                  <span className="label">Khách tối đa</span>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    className="input"
                    value={room.maxGuests}
                    onChange={(event) => updateRoom(room.id, { maxGuests: Number(event.target.value) })}
                  />
                </label>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted">
            Giá cơ bản được dùng cho mọi đêm; lịch đóng/mở quản lý tại{" "}
            <Link href="/host/calendar" className="font-semibold text-teal-dark hover:underline">Lịch & giá</Link>.
          </p>
          <button type="submit" disabled={busy} className="btn btn-primary disabled:opacity-60">
            {busy ? "Đang lưu..." : "Lưu thay đổi"}
          </button>
        </div>
      </form>

      <section className="card border border-coral/20 p-5">
        <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-coral-dark">
          <Icon name="shield" size={18} />
          Vùng nguy hiểm
        </h2>
        <p className="mt-2 text-sm text-muted">
          Chỉ có thể xóa chỗ nghỉ ở trạng thái nháp hoặc bị từ chối và chưa có booking.
        </p>
        <button
          type="button"
          onClick={remove}
          disabled={busy || !canDelete}
          className="btn btn-outline btn-sm mt-3 border-coral/40 text-coral-dark disabled:opacity-40"
        >
          Xóa chỗ nghỉ
        </button>
      </section>
    </div>
  );
}
