import type { RoomType, SearchQuery } from "./types";

export type Availability = Record<string, number> | null;
export const MAX_ROOMS = 5;
export const MAX_GUESTS = 8;

// A per-night inventory override can be higher OR lower than the default.
export function availableFor(room: RoomType, availability: Availability) {
  return availability === null ? room.roomsLeft : (availability[room.id] ?? 0);
}

export function roomIssue(room: RoomType, query: SearchQuery, availability: Availability) {
  const guests = query.adults + query.children;
  const available = availableFor(room, availability);
  if (!Number.isInteger(query.rooms) || query.rooms < 1 || query.rooms > MAX_ROOMS) {
    return `Vui lòng chọn từ 1 đến ${MAX_ROOMS} phòng`;
  }
  if (available < 1) return "Hết phòng cho khoảng ngày đã chọn";
  if (available < query.rooms) return `Chỉ còn ${available} phòng, không đủ ${query.rooms} phòng`;
  if (guests > MAX_GUESTS) return `Mỗi đơn tối đa ${MAX_GUESTS} khách`;
  if (guests > room.maxGuests * query.rooms) {
    return `${query.rooms} phòng không đủ chỗ cho ${guests} khách`;
  }
  return null;
}

export function cheapestRoom(rooms: RoomType[], query: SearchQuery, availability: Availability) {
  return rooms.reduce<RoomType | null>((best, room) => {
    if (roomIssue(room, query, availability)) return best;
    return !best || room.price < best.price ? room : best;
  }, null);
}

export function stayParams(query: SearchQuery) {
  return new URLSearchParams({
    checkin: query.checkin,
    checkout: query.checkout,
    adults: String(query.adults),
    children: String(query.children),
    rooms: String(query.rooms),
  });
}

export function bookingHref(slug: string, roomId: string, query: SearchQuery) {
  const params = stayParams(query);
  params.set("room", roomId);
  params.set("qty", String(query.rooms));
  return `/booking/${slug}?${params}`;
}
