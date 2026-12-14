"use client";

import { useState } from "react";
import { Icon } from "./icons";

export function ShareButton({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      window.prompt("Sao chép liên kết chỗ nghỉ", url);
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Chia sẻ chỗ nghỉ"
        onClick={share}
        className="grid h-9 w-9 place-items-center rounded-full border border-line bg-white text-ink hover:bg-sand"
      >
        <Icon name="share" size={17} />
      </button>
      {copied ? (
        <span
          role="status"
          className="absolute left-1/2 top-full z-20 mt-2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-navy px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-lg"
        >
          Đã sao chép liên kết
        </span>
      ) : null}
    </div>
  );
}
