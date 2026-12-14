"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "./icons";

export function OsmMap({
  lat,
  lng,
  title,
  label,
  subLabel,
  className = "h-64",
  zoom = 15,
  overlay,
}: {
  lat: number;
  lng: number;
  title: string;
  label: string;
  subLabel?: string;
  className?: string;
  zoom?: number;
  overlay?: ReactNode;
}) {
  const [loaded, setLoaded] = useState(false);
  const delta = zoom >= 15 ? 0.012 : 0.12;
  const bbox = `${lng - delta},${lat - delta * 0.65},${lng + delta},${lat + delta * 0.65}`;
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(
    bbox,
  )}&layer=mapnik&marker=${lat}%2C${lng}`;
  const largeUrl = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=${zoom}/${lat}/${lng}`;

  return (
    <div className={`relative overflow-hidden rounded-xl bg-sand ${className}`}>
      <div className="map-grid absolute inset-0" aria-hidden="true" />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-5 text-center">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-teal text-white shadow-lg">
          <Icon name="mapPin" size={22} />
        </span>
        <p className="text-sm font-bold text-ink">{label}</p>
        {subLabel ? <p className="max-w-xs text-xs text-muted">{subLabel}</p> : null}
        <p className="font-mono text-[11px] text-muted">
          {lat.toFixed(4)}, {lng.toFixed(4)}
        </p>
        <a
          href={largeUrl}
          target="_blank"
          rel="noreferrer"
          className="text-xs font-semibold text-teal-dark hover:underline"
        >
          Mở bản đồ OpenStreetMap
        </a>
      </div>

      <iframe
        title={title}
        src={src}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(false)}
        className={`absolute inset-0 h-full w-full border-0 transition-opacity duration-300 ${
          loaded ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      {overlay && loaded ? (
        <div className="pointer-events-none absolute left-3 top-3 z-10">{overlay}</div>
      ) : null}
      <span className="pointer-events-none absolute bottom-2 right-2 z-10 rounded bg-white/95 px-2 py-1 text-[10px] font-semibold">
        © OpenStreetMap contributors
      </span>
    </div>
  );
}
