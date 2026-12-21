"use client";

import { useEffect, useMemo, useState } from "react";
import { vnd } from "@/lib/format";

// UC-05: the guest enters route, pickup time, passengers and luggage, sees the vehicle
// types that fit with their fixed price, and picks one.

export type RideDraft = {
  routeFareId: string;
  pickupTime: string;
  passengers: number;
  luggage: number;
  landingTime: string | null;
  price: number;
  vehicleType: string;
  origin: string;
  destination: string;
};

type Option = {
  routeFareId: string;
  direction: "to_property" | "from_property";
  origin: string;
  destination: string;
  vehicleType: string;
  capacity: number;
  luggageLimit: number;
  price: number;
};

type Quote = { options: Option[]; noVehicleFits: boolean; noService: boolean };

/** "2027-01-16T08:30" for a <input type="datetime-local">, from a local date and hour. */
function localInput(date: string, hour: number) {
  return `${date}T${String(hour).padStart(2, "0")}:00`;
}

function minimumPickup() {
  const soon = new Date(Date.now() + 3 * 3_600_000 + 60_000);
  soon.setSeconds(0, 0);
  const offset = soon.getTimezoneOffset() * 60_000;
  return new Date(soon.getTime() - offset).toISOString().slice(0, 16);
}

export function TransferPicker({
  hotelId,
  defaultPassengers,
  suggestedArrival,
  onChange,
}: {
  hotelId: string;
  defaultPassengers: number;
  /** Check-in date (YYYY-MM-DD) used to suggest a pickup time, when the guest also books a room. */
  suggestedArrival?: string;
  onChange: (ride: RideDraft | null) => void;
}) {
  // Without a room booking next to it the ride is paid for on its own.
  const standalone = !suggestedArrival;
  const [passengers, setPassengers] = useState(Math.max(1, defaultPassengers));
  const [luggage, setLuggage] = useState(Math.min(passengers, 10));
  const [direction, setDirection] = useState<"to_property" | "from_property">("to_property");
  const [pickup, setPickup] = useState(suggestedArrival ? localInput(suggestedArrival, 13) : "");
  const [landing, setLanding] = useState("");
  const [fareId, setFareId] = useState("");
  // The quote that was fetched for one passengers/luggage pair; a newer pair means loading.
  const [result, setResult] = useState<{ key: string; quote: Quote | null } | null>(null);
  const min = useMemo(() => minimumPickup(), []);
  const key = `${hotelId}|${passengers}|${luggage}`;

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/transfers/options?hotelId=${hotelId}&passengers=${passengers}&luggage=${luggage}`, {
      signal: controller.signal,
    })
      .then((response) => (response.ok ? (response.json() as Promise<Quote>) : Promise.reject(new Error("bad"))))
      .then((data) => setResult({ key, quote: data }))
      .catch((error) => {
        if ((error as Error).name !== "AbortError") setResult({ key, quote: null });
      });
    return () => controller.abort();
  }, [hotelId, passengers, luggage, key]);

  const current = result?.key === key ? result : null;
  const quote = current?.quote ?? (result?.quote ?? null);
  const loading = !current;
  const failed = Boolean(current && !current.quote);

  const directions = useMemo(() => {
    const found = new Map<string, Option>();
    for (const option of quote?.options ?? []) if (!found.has(option.direction)) found.set(option.direction, option);
    return [...found.values()];
  }, [quote]);
  const activeDirection = directions.some((option) => option.direction === direction)
    ? direction
    : (directions[0]?.direction ?? direction);
  const shown = (quote?.options ?? []).filter((option) => option.direction === activeDirection);
  const selected = shown.find((option) => option.routeFareId === fareId) ?? null;
  const airport = /sân bay/i.test(selected?.origin ?? "");

  useEffect(() => {
    const time = pickup ? new Date(pickup) : null;
    if (!selected || !time || Number.isNaN(time.getTime())) {
      onChange(null);
      return;
    }
    const landingTime = airport && landing ? new Date(landing) : null;
    onChange({
      routeFareId: selected.routeFareId,
      pickupTime: time.toISOString(),
      passengers,
      luggage,
      landingTime: landingTime && !Number.isNaN(landingTime.getTime()) ? landingTime.toISOString() : null,
      price: selected.price,
      vehicleType: selected.vehicleType,
      origin: selected.origin,
      destination: selected.destination,
    });
    // onChange is stable enough for the parent; re-run only when the choice changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.routeFareId, pickup, landing, passengers, luggage, airport]);

  function chooseDirection(next: "to_property" | "from_property") {
    setDirection(next);
    if (!pickup) return;
    // Keep the date, move to a sensible hour for the direction.
    const date = pickup.slice(0, 10);
    setPickup(localInput(date, next === "to_property" ? 13 : 9));
  }

  if (loading && !quote) return <p className="text-sm text-muted">Đang tìm xe đưa đón…</p>;
  if (failed) return <p className="text-sm font-semibold text-coral-dark">Không tải được bảng giá xe. Vui lòng thử lại.</p>;
  if (quote?.noService) {
    return <p className="text-sm text-muted" data-testid="transfer-none">Khu vực này chưa có dịch vụ đưa đón.</p>;
  }

  return (
    <div className="space-y-4" data-testid="transfer-picker">
      <div className="grid gap-3 sm:grid-cols-3">
        <label>
          <span className="label">Số hành khách</span>
          <input
            type="number" min={1} max={16} className="input" data-testid="ride-passengers"
            value={passengers}
            onChange={(event) => setPassengers(Math.min(16, Math.max(1, Number(event.target.value) || 1)))}
          />
        </label>
        <label>
          <span className="label">Số hành lý</span>
          <input
            type="number" min={0} max={30} className="input" data-testid="ride-luggage"
            value={luggage}
            onChange={(event) => setLuggage(Math.min(30, Math.max(0, Number(event.target.value) || 0)))}
          />
        </label>
        <label>
          <span className="label">Giờ đón *</span>
          <input
            type="datetime-local" className="input" data-testid="ride-pickup"
            min={min} value={pickup}
            onChange={(event) => setPickup(event.target.value)}
          />
        </label>
      </div>

      {directions.length > 1 ? (
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Chiều đi">
          {directions.map((option) => (
            <button
              key={option.direction}
              type="button"
              role="radio"
              aria-checked={activeDirection === option.direction}
              data-testid={`ride-direction-${option.direction}`}
              onClick={() => chooseDirection(option.direction)}
              className={`rounded-full border px-3 py-1.5 text-xs font-bold ${
                activeDirection === option.direction ? "border-teal bg-teal/10 text-teal-dark" : "border-line bg-white text-muted"
              }`}
            >
              {option.origin} → {option.destination}
            </button>
          ))}
        </div>
      ) : null}

      {quote?.noVehicleFits ? (
        <p className="rounded-lg bg-gold/10 px-3 py-2 text-sm font-semibold" role="status" data-testid="ride-no-fit">
          Không có loại xe nào chở được {passengers} khách với {luggage} hành lý. Vui lòng giảm số khách/hành lý hoặc đặt nhiều chuyến.
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Loại xe">
          {shown.map((option) => (
            <label
              key={option.routeFareId}
              className={`flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-3 text-sm ${
                fareId === option.routeFareId ? "border-teal bg-teal/5" : "border-line bg-white"
              }`}
            >
              <span>
                <input
                  type="radio" name="vehicle" className="mr-2 accent-teal" data-testid="ride-vehicle"
                  checked={fareId === option.routeFareId}
                  onChange={() => setFareId(option.routeFareId)}
                />
                <span className="font-bold">{option.vehicleType}</span>
                <span className="mt-0.5 block pl-6 text-xs text-muted">
                  Tối đa {option.capacity} khách · {option.luggageLimit} hành lý
                </span>
              </span>
              <span className="font-extrabold text-teal-dark">{vnd(option.price)}</span>
            </label>
          ))}
        </div>
      )}

      {airport ? (
        <label className="block">
          <span className="label">Giờ máy bay hạ cánh (nếu có)</span>
          <input
            type="datetime-local" className="input max-w-xs" value={landing}
            onChange={(event) => setLanding(event.target.value)}
          />
          <span className="mt-1 block text-[11px] text-muted">
            Với đón sân bay, thời gian chờ miễn phí tính từ giờ hạ cánh.
          </span>
        </label>
      ) : null}
      <p className="text-[11px] text-muted">
        {standalone ? "Giá cố định theo tuyến, thanh toán trực tuyến ở bước tiếp theo." : "Giá cố định theo tuyến, thanh toán cùng đặt phòng."}{" "}
        Đặt xe trước giờ đón ít nhất 3 giờ.
      </p>
    </div>
  );
}
