import type { HotelType } from "./types";

const vndFormatter = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});

export function vnd(value: number) {
  return vndFormatter.format(value);
}

export function shortVnd(value: number) {
  return `${new Intl.NumberFormat("vi-VN").format(value)} ₫`;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseISODate(value: string) {
  const match = ISO_DATE.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function isValidISODate(value: string) {
  return parseISODate(value) !== null;
}

export function formatDate(value: string) {
  const date = parseISODate(value);
  if (!date) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatDateShort(value: string) {
  const date = parseISODate(value);
  if (!date) return "—";
  return new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(date);
}

export function todayISO() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

export function addDaysISO(value: string, days: number) {
  const date = parseISODate(value);
  if (!date) return value;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function nightsBetween(checkIn: string, checkOut: string) {
  const start = parseISODate(checkIn)?.getTime();
  const end = parseISODate(checkOut)?.getTime();
  if (start === undefined || end === undefined || end <= start) return 0;
  return Math.round((end - start) / 86_400_000);
}

export function scoreLabel(score: number) {
  if (score >= 9.5) return "Xuất sắc";
  if (score >= 9) return "Tuyệt hảo";
  if (score >= 8.5) return "Tuyệt vời";
  if (score >= 8) return "Rất tốt";
  if (score >= 7) return "Tốt";
  if (score >= 6) return "Dễ chịu";
  return "Trung bình";
}

export const hotelTypeLabels: Record<HotelType, string> = {
  hotel: "Khách sạn",
  resort: "Resort",
  apartment: "Căn hộ",
  villa: "Biệt thự",
  homestay: "Homestay",
  hostel: "Hostel",
};

export function typeLabel(type: HotelType) {
  return hotelTypeLabels[type] ?? type;
}

export function statusLabel(status: string) {
  const labels: Record<string, string> = {
    pending: "Chờ xác nhận",
    confirmed: "Đã xác nhận",
    cancelled: "Đã hủy",
    completed: "Hoàn tất",
    draft: "Bản nháp",
    in_review: "Chờ duyệt",
    live: "Đang hoạt động",
    paused: "Tạm dừng",
  };
  return labels[status] ?? status;
}

export function statusTone(status: string) {
  const tones: Record<string, string> = {
    pending: "chip-gold",
    confirmed: "chip-teal",
    cancelled: "chip-coral",
    completed: "chip",
    draft: "chip",
    in_review: "chip-gold",
    live: "chip-teal",
    paused: "chip-coral",
  };
  return tones[status] ?? "chip";
}
