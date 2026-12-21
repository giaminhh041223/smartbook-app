"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import type { HotelImage } from "@/lib/types";
import { imageCredit } from "@/lib/format";
import { Icon } from "./icons";

const FALLBACK: HotelImage = {
  url: "/images/hero.jpg",
  alt: "Ảnh minh họa chỗ nghỉ",
  sortOrder: 0,
  author: "SmartBook",
  license: "Original",
};

export function HotelGallery({ images, hotelName }: { images: HotelImage[]; hotelName: string }) {
  const gallery = images.length > 0 ? images : [FALLBACK];
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
      if (event.key === "ArrowRight") setIndex((current) => (current + 1) % gallery.length);
      if (event.key === "ArrowLeft") {
        setIndex((current) => (current - 1 + gallery.length) % gallery.length);
      }
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, gallery.length]);

  function openAt(nextIndex: number) {
    setIndex(nextIndex);
    setOpen(true);
  }

  const current = gallery[index] ?? gallery[0];
  const thumbnails = gallery.slice(1, 5);

  return (
    <>
      <div className="mt-5 grid gap-2 md:grid-cols-[1.6fr_1fr]">
        <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-sand">
          <button
            type="button"
            onClick={() => openAt(0)}
            className="absolute inset-0 z-0"
            aria-label={`Mở ảnh lớn: ${gallery[0].alt}`}
          >
            <Image
              src={gallery[0].url}
              alt={gallery[0].alt}
              fill
              priority
              sizes="(max-width: 768px) 100vw, 60vw"
              className="object-cover transition duration-300 hover:scale-[1.01]"
            />
          </button>
          <button
            type="button"
            onClick={() => openAt(0)}
            className="absolute bottom-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-2 text-xs font-bold text-ink shadow-sm hover:bg-white"
          >
            <Icon name="photo" size={15} />
            Xem tất cả {gallery.length} ảnh
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {thumbnails.map((image, imageIndex) => (
            <button
              key={image.url + image.sortOrder}
              type="button"
              onClick={() => openAt(imageIndex + 1)}
              className={`relative overflow-hidden rounded-xl bg-sand ${
                // An odd last picture takes the whole row instead of leaving a hole beside it.
                thumbnails.length % 2 === 1 && imageIndex === thumbnails.length - 1
                  ? "col-span-2 aspect-[8/3]"
                  : "aspect-[4/3]"
              }`}
              aria-label={`Mở ảnh: ${image.alt}`}
            >
              <Image
                src={image.url}
                alt={image.alt}
                fill
                sizes="25vw"
                className="object-cover transition duration-300 hover:scale-[1.02]"
              />
            </button>
          ))}
        </div>
      </div>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Thư viện ảnh ${hotelName}`}
          className="fixed inset-0 z-[100] bg-navy/95 p-3 sm:p-6"
        >
          <div className="mx-auto flex h-full max-w-6xl flex-col">
            <div className="flex items-center justify-between gap-3 text-white">
              <p className="text-sm font-semibold">
                Ảnh {index + 1} / {gallery.length} · {hotelName}
              </p>
              <button
                type="button"
                autoFocus
                onClick={() => setOpen(false)}
                aria-label="Đóng thư viện ảnh"
                className="grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <Icon name="close" size={20} />
              </button>
            </div>

            <div className="relative mt-3 flex-1 overflow-hidden rounded-xl bg-black/30">
              <Image
                src={current.url}
                alt={current.alt}
                fill
                sizes="100vw"
                className="object-contain"
              />
              {gallery.length > 1 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setIndex((index - 1 + gallery.length) % gallery.length)}
                    aria-label="Ảnh trước"
                    className="absolute left-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink hover:bg-white sm:left-4"
                  >
                    <Icon name="chevronRight" size={20} className="rotate-180" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIndex((index + 1) % gallery.length)}
                    aria-label="Ảnh tiếp theo"
                    className="absolute right-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink hover:bg-white sm:right-4"
                  >
                    <Icon name="chevronRight" size={20} />
                  </button>
                </>
              ) : null}
            </div>

            <div className="mt-3 flex items-center justify-between gap-3">
              <p className="min-w-0 truncate text-xs text-white/80">
                {current.alt} · {imageCredit(current)}
              </p>
              <div className="flex shrink-0 gap-1.5 overflow-x-auto">
                {gallery.map((image, imageIndex) => (
                  <button
                    key={image.url + image.sortOrder}
                    type="button"
                    onClick={() => setIndex(imageIndex)}
                    aria-label={`Xem ảnh ${imageIndex + 1}`}
                    aria-current={imageIndex === index}
                    className={`relative h-12 w-16 overflow-hidden rounded-md ring-2 ${
                      imageIndex === index ? "ring-white" : "ring-transparent opacity-70 hover:opacity-100"
                    }`}
                  >
                    <Image src={image.url} alt="" fill sizes="64px" className="object-cover" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
