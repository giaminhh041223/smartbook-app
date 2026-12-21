import hotelsJson from "@/data/hotels.json";
import type { Hotel } from "./types";
import { getHotelFull, getHotelSummaries, hasDatabase } from "./db";

export const hotels = hotelsJson as unknown as Hotel[];

export const destinations = Array.from(
  new Map(hotels.map((hotel) => [hotel.destination.slug, hotel.destination])).values(),
).sort((a, b) => a.name.localeCompare(b.name, "vi"));

async function fetchCatalog(): Promise<Hotel[]> {
  if (hasDatabase()) {
    try {
      return await getHotelSummaries();
    } catch (error) {
      console.warn(
        "[data] Supabase catalog unavailable; using local JSON fallback:",
        error instanceof Error ? error.message : error,
      );
    }
  }
  return hotels;
}

type CatalogEntry = { at: number; value: Promise<Hotel[]> };
const globalForCatalog = globalThis as unknown as { smartbookCatalog?: CatalogEntry };

/**
 * The catalog changes only when a host edits or an admin approves a property, so listing pages
 * can reuse a copy for a few seconds instead of paying several database round trips per request
 * (sorting and filtering re-render the page each time). Callers that need the latest rows,
 * such as tests and writes, leave maxAgeMs unset and always read the database.
 */
export async function loadHotels(options: { maxAgeMs?: number } = {}): Promise<Hotel[]> {
  const maxAgeMs = options.maxAgeMs ?? 0;
  if (maxAgeMs <= 0 || !hasDatabase()) return fetchCatalog();

  const cached = globalForCatalog.smartbookCatalog;
  if (cached && Date.now() - cached.at < maxAgeMs) return cached.value;

  const value = fetchCatalog();
  globalForCatalog.smartbookCatalog = { at: Date.now(), value };
  value.catch(() => {
    if (globalForCatalog.smartbookCatalog?.value === value) globalForCatalog.smartbookCatalog = undefined;
  });
  return value;
}

export async function loadHotelBySlug(slug: string): Promise<Hotel | undefined> {
  if (hasDatabase()) {
    try {
      return (await getHotelFull(slug)) ?? undefined;
    } catch (error) {
      console.warn(
        "[data] Supabase hotel unavailable; using local JSON fallback:",
        error instanceof Error ? error.message : error,
      );
    }
  }
  return hotels.find((hotel) => hotel.slug === slug);
}

export function getHotelBySlug(slug: string) {
  return hotels.find((hotel) => hotel.slug === slug);
}

export function getFeaturedHotels(list: Hotel[], limit = 8) {
  return [...list]
    .sort((a, b) => b.rating * Math.log10(b.reviewCount + 10) - a.rating * Math.log10(a.reviewCount + 10))
    .slice(0, limit);
}

export function getHotelsByDestination(slug: string, limit = 4) {
  return hotels.filter((hotel) => hotel.destination.slug === slug).slice(0, limit);
}

export function getDestinationCount(slug: string) {
  return hotels.filter((hotel) => hotel.destination.slug === slug).length;
}

export function getHotelMinPrice(slug: string) {
  const list = hotels.filter((hotel) => hotel.destination.slug === slug);
  if (list.length === 0) return 0;
  return Math.min(...list.map((hotel) => hotel.priceFrom));
}
