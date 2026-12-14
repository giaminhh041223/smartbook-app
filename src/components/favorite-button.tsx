"use client";

import { readStorage, useStorageValue, writeStorage } from "@/lib/local-store";
import { Icon } from "./icons";

const KEY = "smartbook.favorites";

function parseFavorites(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function FavoriteButton({
  hotelId,
  className = "",
  tone = "light",
}: {
  hotelId: string;
  className?: string;
  tone?: "light" | "dark";
}) {
  const raw = useStorageValue(KEY);
  const saved = parseFavorites(raw).includes(hotelId);

  function toggle(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    const list = parseFavorites(readStorage(KEY));
    const updated = saved ? list.filter((id) => id !== hotelId) : [...new Set([...list, hotelId])];
    writeStorage(KEY, JSON.stringify(updated));
  }

  return (
    <button
      type="button"
      aria-label={saved ? "Bỏ lưu chỗ nghỉ" : "Lưu chỗ nghỉ"}
      aria-pressed={saved}
      onClick={toggle}
      className={`grid h-9 w-9 place-items-center rounded-full border shadow-sm transition ${
        tone === "dark"
          ? "border-white/20 bg-navy/60 text-white hover:bg-navy/80"
          : "border-line bg-white/95 text-ink hover:bg-white"
      } ${saved ? "text-coral-dark!" : ""} ${className}`}
    >
      <Icon name="heart" size={18} style={saved ? { fill: "currentColor" } : undefined} />
    </button>
  );
}
