"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import type { SearchQuery, SortKey } from "@/lib/types";
import { buildSearchHref } from "@/lib/search";

const OPTIONS: { value: SortKey; label: string }[] = [
  { value: "recommended", label: "Lựa chọn hàng đầu" },
  { value: "price_asc", label: "Giá thấp nhất" },
  { value: "price_desc", label: "Giá cao nhất" },
  { value: "rating", label: "Điểm đánh giá cao nhất" },
  { value: "distance", label: "Gần trung tâm nhất" },
];

export function SortSelect({ query }: { query: SearchQuery }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <label className="flex min-w-0 items-center gap-2 text-sm">
      <span className="font-semibold whitespace-nowrap text-muted">
        {pending ? "Đang sắp xếp…" : "Sắp xếp:"}
      </span>
      <select
        value={query.sort}
        onChange={(event) =>
          startTransition(() => {
            router.push(buildSearchHref(query, { sort: event.target.value as SortKey, page: 1 }), {
              scroll: false,
            });
          })
        }
        aria-busy={pending}
        className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-teal"
      >
        {OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
