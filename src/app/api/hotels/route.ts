import { NextResponse } from "next/server";
import { loadHotels } from "@/lib/data";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const ids = (url.searchParams.get("ids") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => UUID.test(id))
    .slice(0, 50);

  if (ids.length === 0) {
    return NextResponse.json({ hotels: [] }, { headers: { "Cache-Control": "no-store" } });
  }

  try {
    const hotels = await loadHotels();
    const selected = ids
      .map((id) => hotels.find((hotel) => hotel.id === id))
      .filter((hotel): hotel is (typeof hotels)[number] => Boolean(hotel));
    return NextResponse.json(
      { hotels: selected },
      { headers: { "Cache-Control": "private, max-age=60" } },
    );
  } catch (error) {
    console.error("[api/hotels] lookup failed:", error);
    return NextResponse.json({ error: "hotels_unavailable" }, { status: 503 });
  }
}
