"use client";

import Link from "next/link";
import { useState } from "react";
import type { HostProperty } from "@/lib/types";
import { formatDateShort, parseISODate, shortVnd } from "@/lib/format";

type Day = { available: boolean; inventory: number | null };
type CalendarRow = Day & { roomTypeId: string; date: string };

function isWeekend(date: string) {
  const day = parseISODate(date)?.getUTCDay();
  return day === 0 || day === 6;
}

export function HostCalendar({
  properties,
  dates,
  calendar,
}: {
  properties: HostProperty[];
  dates: string[];
  calendar: CalendarRow[];
}) {
  const [selectedId, setSelectedId] = useState(properties[0]?.id ?? "");
  const property = properties.find((item) => item.id === selectedId) ?? properties[0];
  const [days, setDays] = useState<Record<string, Day>>(() =>
    Object.fromEntries(calendar.map((row) => [`${row.roomTypeId}-${row.date}`, row])),
  );
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");

  async function updateDay(
    roomTypeId: string,
    date: string,
    change: { available: boolean } | { resetInventory: true },
  ) {
    const key = `${roomTypeId}-${date}`;
    setSaving((state) => ({ ...state, [key]: true }));
    setError("");

    try {
      const response = await fetch("/api/host-calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ roomTypeId, date, ...change }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        calendar?: { available: boolean; inventoryOverride: number | null };
      };
      if (!response.ok || !data.calendar) {
        setError(
          data.error === "rate_limited"
            ? "Bạn thao tác quá nhanh. Vui lòng thử lại sau."
            : "Không thể lưu lịch. Vui lòng thử lại.",
        );
        return;
      }
      const { available, inventoryOverride } = data.calendar;
      setDays((state) => ({ ...state, [key]: { available, inventory: inventoryOverride } }));
    } catch {
      setError("Không kết nối được máy chủ. Vui lòng thử lại.");
    } finally {
      setSaving((state) => ({ ...state, [key]: false }));
    }
  }

  if (!property) {
    return (
      <div className="card p-10 text-center">
        <h1 className="font-display text-xl font-extrabold">Chưa có chỗ nghỉ</h1>
        <p className="mt-2 text-sm text-muted">Đăng chỗ nghỉ trước khi quản lý lịch và giá.</p>
        <Link href="/host/onboarding" className="btn btn-primary mt-5">Đăng chỗ nghỉ</Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Lịch & giá</h1>
          <p className="mt-1 text-sm text-muted">
            Đóng/mở phòng theo từng đêm. Thay đổi được lưu vào cơ sở dữ liệu và áp dụng ngay khi khách đặt.
          </p>
        </div>
        <select
          className="input max-w-xs"
          value={selectedId}
          onChange={(event) => setSelectedId(event.target.value)}
          aria-label="Chọn chỗ nghỉ để quản lý lịch"
        >
          {properties.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </div>

      <div className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-extrabold">{property.name}</h2>
            <p className="text-xs text-muted">{property.address}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="chip chip-teal">Tự động lưu</span>
            <Link href={`/host/properties/${property.id}`} className="btn btn-outline btn-sm">
              Sửa giá cơ bản
            </Link>
          </div>
        </div>

        {error ? (
          <p role="alert" className="mt-3 rounded-lg bg-coral/10 px-3 py-2 text-xs font-semibold text-coral-dark">
            {error}
          </p>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-3 text-[11px] font-semibold text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-6 rounded bg-teal/10" /> Đang mở
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-6 rounded bg-coral/15" /> Đã đóng
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-6 rounded bg-sand" /> Cuối tuần
          </span>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-xs">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 bg-white px-2 py-2 text-left text-muted">Phòng</th>
                {dates.map((date) => (
                  <th
                    key={date}
                    className={`px-1 py-2 text-center font-semibold text-muted ${
                      isWeekend(date) ? "bg-sand" : ""
                    }`}
                  >
                    {formatDateShort(date)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {property.rooms.map((room) => (
                <tr key={room.id} className="border-t border-line">
                  <td className="sticky left-0 z-10 bg-white px-2 py-3">
                    <p className="font-bold">{room.name}</p>
                    <p className="text-[11px] text-muted">
                      {shortVnd(room.price)} · {room.inventory} phòng
                    </p>
                  </td>
                  {dates.map((date) => {
                    if (!room.roomTypeId) {
                      return (
                        <td key={date} className="px-1 py-2 text-center text-[10px] text-muted">
                          —
                        </td>
                      );
                    }
                    const key = `${room.roomTypeId}-${date}`;
                    const isOpen = days[key]?.available ?? true;
                    const override = days[key]?.inventory;
                    const isSaving = saving[key] ?? false;
                    return (
                      <td key={date} className={`px-1 py-2 text-center ${isWeekend(date) ? "bg-sand/40" : ""}`}>
                        <button
                          type="button"
                          onClick={() => updateDay(room.roomTypeId as string, date, { available: !isOpen })}
                          disabled={isSaving}
                          aria-pressed={!isOpen}
                          aria-label={`${room.name} ${formatDateShort(date)}: ${isOpen ? "đang mở" : "đã đóng"}`}
                          className={`h-8 w-full rounded-md text-[11px] font-bold transition disabled:opacity-50 ${
                            isOpen ? "bg-teal/10 text-teal-dark hover:bg-teal/20" : "bg-coral/15 text-coral-dark"
                          }`}
                          title={isOpen ? "Đang mở" : "Đang đóng"}
                        >
                          {isSaving ? "…" : isOpen ? "Mở" : "Đóng"}
                        </button>
                        {override != null ? (
                          <div className="mt-1 text-[10px]">
                            <p>Mức riêng: {override}</p>
                            <button
                              type="button"
                              className="font-bold text-teal-dark underline disabled:opacity-50"
                              disabled={isSaving}
                              aria-label={`${room.name} ${formatDateShort(date)}: dùng số phòng mặc định`}
                              onClick={() => updateDay(room.roomTypeId as string, date, { resetInventory: true })}
                            >
                              Về mặc định
                            </button>
                          </div>
                        ) : null}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted">
          Đóng hoặc mở không đổi số phòng riêng của ngày đó. Chọn “Về mặc định” để dùng số phòng
          cơ bản, kể cả khi số này thay đổi sau đó. Ngày đang đóng vẫn đóng.
          Giá cơ bản của phòng được dùng cho mọi đêm.
        </p>
      </div>
    </div>
  );
}
