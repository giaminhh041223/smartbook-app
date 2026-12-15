import { addDaysISO, nightsBetween } from "./format";
import { type Availability, type Selection, selectedCount, selectionIssue } from "./room-selection";
import type { RoomType, SearchQuery } from "./types";

// BR-03: when the rooms a guest wants are gone, suggest other dates or other room types.
// These are plain functions over a table of free rooms per room and night.

/** Free rooms of each room type on each night: nightly[roomId][date]. */
export type Nightly = Record<string, Record<string, number>>;

export const MAX_SHIFT_DAYS = 7;

export type DateSuggestion = { checkin: string; checkout: string; shift: number };
export type RoomSuggestion = { roomId: string; name: string; price: number; free: number };

/** The fewest free rooms of each room over the nights [checkin, checkout). */
export function minFree(nightly: Nightly, checkin: string, checkout: string): Record<string, number> {
  const nights = nightsBetween(checkin, checkout);
  const result: Record<string, number> = {};
  for (const [roomId, days] of Object.entries(nightly)) {
    let lowest = Number.POSITIVE_INFINITY;
    for (let step = 0; step < nights; step += 1) {
      lowest = Math.min(lowest, days[addDaysISO(checkin, step)] ?? 0);
    }
    result[roomId] = Number.isFinite(lowest) ? Math.max(0, lowest) : 0;
  }
  return result;
}

/**
 * Stays of the same length, up to a week earlier or later, for which `ok` says the guest's
 * wish can be met. The nearest come first and, at the same distance, the later one.
 */
export function suggestDates(input: {
  nightly: Nightly;
  checkin: string;
  checkout: string;
  today: string;
  ok: (availability: Availability) => boolean;
  limit?: number;
}): DateSuggestion[] {
  const nights = nightsBetween(input.checkin, input.checkout);
  if (nights < 1) return [];
  const found: DateSuggestion[] = [];
  const shifts = Array.from({ length: MAX_SHIFT_DAYS * 2 }, (_, index) => {
    const distance = Math.floor(index / 2) + 1;
    return index % 2 === 0 ? distance : -distance;
  });
  for (const shift of shifts) {
    const checkin = addDaysISO(input.checkin, shift);
    if (checkin < input.today) continue;
    const checkout = addDaysISO(checkin, nights);
    if (input.ok(minFree(input.nightly, checkin, checkout))) found.push({ checkin, checkout, shift });
    if (found.length >= (input.limit ?? 3)) break;
  }
  return found;
}

/**
 * Other room types of the property for the same dates that can take the whole party, the
 * closest in price to what the guest chose first.
 */
export function suggestRooms(input: {
  rooms: RoomType[];
  selection: Selection;
  query: SearchQuery;
  availability: Availability;
  limit?: number;
}): RoomSuggestion[] {
  const total = selectedCount(input.selection);
  if (total < 1) return [];
  const chosen = input.rooms.filter((room) => (input.selection[room.id] ?? 0) > 0);
  const reference = chosen.length ? chosen.reduce((sum, room) => sum + room.price, 0) / chosen.length : 0;
  return input.rooms
    .filter((room) => !(input.selection[room.id] > 0))
    .filter((room) => selectionIssue(input.rooms, { [room.id]: total }, input.query, input.availability) === null)
    .sort((a, b) => Math.abs(a.price - reference) - Math.abs(b.price - reference) || a.price - b.price)
    .slice(0, input.limit ?? 3)
    .map((room) => ({ roomId: room.id, name: room.name, price: room.price, free: input.availability?.[room.id] ?? 0 }));
}
