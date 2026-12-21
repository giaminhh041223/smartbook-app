"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Facets, SearchQuery } from "@/lib/types";
import { buildSearchHref, toggleCsv } from "@/lib/search";
import { vnd } from "@/lib/format";
import { Icon } from "./icons";

type Props = {
  facets: Facets;
  query: SearchQuery;
};

export function FacetSidebar({ facets, query }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [minPrice, setMinPrice] = useState(query.minPrice ? String(query.minPrice) : "");
  const [maxPrice, setMaxPrice] = useState(query.maxPrice ? String(query.maxPrice) : "");
  const [open, setOpen] = useState(false);
  const activeCount = [
    query.destination,
    query.minPrice > 0,
    query.maxPrice > 0,
    query.stars,
    query.types,
    query.amenities,
    query.rating > 0,
    query.freeCancellation,
    query.breakfast,
  ].filter(Boolean).length;

  function update(overrides: Partial<SearchQuery>) {
    startTransition(() => {
      router.push(buildSearchHref(query, overrides), { scroll: false });
    });
  }

  function toggleValue(key: "stars" | "types" | "amenities", value: string) {
    update({ [key]: toggleCsv(query[key], value), page: 1 });
  }

  function applyPrice() {
    update({
      minPrice: Number(minPrice) || 0,
      maxPrice: Number(maxPrice) || 0,
      page: 1,
    });
  }

  return (
    <aside className="space-y-3 lg:sticky lg:top-24">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="card flex w-full items-center justify-between px-4 py-3 text-sm font-bold lg:hidden"
        aria-expanded={open}
        aria-controls="facet-panel"
      >
        <span className="flex items-center gap-2">
          <Icon name="filter" size={17} />
          Bộ lọc
        </span>
        <span className="flex items-center gap-2">
          {activeCount > 0 ? <span className="chip chip-teal">{activeCount} đang chọn</span> : null}
          <Icon name="chevronDown" size={17} className={open ? "rotate-180 transition" : "transition"} />
        </span>
      </button>

      <div id="facet-panel" className={`card p-4 ${open ? "block" : "hidden"} lg:block`}>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-extrabold">
            Bộ lọc
            {pending ? (
              <span className="ml-2 text-xs font-semibold text-muted" role="status">
                Đang cập nhật…
              </span>
            ) : null}
          </h2>
          <button
            type="button"
            onClick={() =>
              update({
                destination: "",
                minPrice: 0,
                maxPrice: 0,
                stars: "",
                types: "",
                amenities: "",
                rating: 0,
                freeCancellation: false,
                breakfast: false,
                page: 1,
              })
            }
            className="text-xs font-semibold text-teal-dark hover:underline"
          >
            Xóa tất cả
          </button>
        </div>

        <div className="mt-4">
          <h3 className="label">Điểm đến</h3>
          <div className="max-h-48 space-y-1 overflow-auto pr-1">
            <button
              type="button"
              onClick={() => update({ destination: "", page: 1 })}
              className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm ${
                !query.destination ? "bg-teal/10 font-bold text-teal-dark" : "text-ink hover:bg-sand"
              }`}
            >
              <span>Tất cả</span>
              <span className="text-xs text-muted">{facets.total}</span>
            </button>
            {facets.destinations.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => update({ destination: item.value, page: 1 })}
                className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm ${
                  query.destination === item.value
                    ? "bg-teal/10 font-bold text-teal-dark"
                    : "text-ink hover:bg-sand"
                }`}
              >
                <span>{item.label}</span>
                <span className="text-xs text-muted">{item.count}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 border-t border-line pt-4">
          <h3 className="label">Ngân sách mỗi đêm</h3>
          <p className="mb-2 text-xs text-muted">
            {vnd(facets.priceMin)} – {vnd(facets.priceMax)}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <input
              className="input"
              inputMode="numeric"
              placeholder="Từ"
              value={minPrice}
              onChange={(event) => setMinPrice(event.target.value)}
            />
            <input
              className="input"
              inputMode="numeric"
              placeholder="Đến"
              value={maxPrice}
              onChange={(event) => setMaxPrice(event.target.value)}
            />
          </div>
          <button type="button" onClick={applyPrice} className="btn btn-outline btn-sm mt-2 w-full">
            Áp dụng giá
          </button>
        </div>

        <div className="mt-5 border-t border-line pt-4">
          <h3 className="label">Điểm đánh giá</h3>
          <div className="flex flex-wrap gap-1.5">
            {[0, 7, 8, 9].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => update({ rating: value, page: 1 })}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                  query.rating === value ? "bg-teal-dark text-white" : "bg-sand text-ink hover:bg-line"
                }`}
              >
                {value === 0 ? "Tất cả" : `${value}+`}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 border-t border-line pt-4">
          <h3 className="label">Hạng sao</h3>
          <div className="space-y-1.5">
            {facets.stars.map((item) => (
              <label key={item.value} className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={query.stars.split(",").includes(item.value)}
                  onChange={() => toggleValue("stars", item.value)}
                  className="h-4 w-4 accent-teal"
                />
                <span className="flex-1">{item.label}</span>
                <span className="text-xs text-muted">{item.count}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="mt-5 border-t border-line pt-4">
          <h3 className="label">Loại chỗ nghỉ</h3>
          <div className="space-y-1.5">
            {facets.types.map((item) => (
              <label key={item.value} className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={query.types.split(",").includes(item.value)}
                  onChange={() => toggleValue("types", item.value)}
                  className="h-4 w-4 accent-teal"
                />
                <span className="flex-1">{item.label}</span>
                <span className="text-xs text-muted">{item.count}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="mt-5 border-t border-line pt-4">
          <h3 className="label">Tiện nghi</h3>
          <div className="space-y-1.5">
            {facets.amenities.map((item) => (
              <label key={item.value} className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={query.amenities.split(",").includes(item.value)}
                  onChange={() => toggleValue("amenities", item.value)}
                  className="h-4 w-4 accent-teal"
                />
                <span className="flex-1">{item.label}</span>
                <span className="text-xs text-muted">{item.count}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="mt-5 space-y-2 border-t border-line pt-4">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={query.freeCancellation}
              onChange={(event) => update({ freeCancellation: event.target.checked, page: 1 })}
              className="h-4 w-4 accent-teal"
            />
            Hủy miễn phí
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={query.breakfast}
              onChange={(event) => update({ breakfast: event.target.checked, page: 1 })}
              className="h-4 w-4 accent-teal"
            />
            Bao gồm bữa sáng
          </label>
        </div>
      </div>
    </aside>
  );
}
