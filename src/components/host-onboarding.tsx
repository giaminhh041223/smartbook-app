"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { readJson, useJsonStorage, writeStorage } from "@/lib/local-store";
import type { HostProperty } from "@/lib/types";
import { shortVnd, vnd } from "@/lib/format";
import { Icon, type IconName } from "./icons";

type Destination = { slug: string; name: string };

type RoomDraft = {
  id: string;
  name: string;
  price: number;
  inventory: number;
  maxGuests: number;
};

type Draft = {
  category: HostProperty["type"];
  name: string;
  city: string;
  address: string;
  description: string;
  rooms: RoomDraft[];
  amenities: string[];
  images: string[];
  refundable: boolean;
  breakfast: boolean;
  pets: boolean;
};

const DRAFT_KEY = "smartbook.hostDraft";

const CATEGORIES: { value: HostProperty["type"]; title: string; body: string; icon: IconName }[] = [
  { value: "apartment", title: "Căn hộ", body: "Chỗ nghỉ tự nấu nướng, đầy đủ nội thất, khách thuê nguyên căn.", icon: "building" },
  { value: "villa", title: "Nhà / Biệt thự", body: "Nhà riêng, biệt thự, nhà nghỉ dưỡng có không gian riêng.", icon: "home" },
  { value: "hotel", title: "Khách sạn", body: "Khách sạn, khách sạn căn hộ, hotel boutique.", icon: "building" },
  { value: "resort", title: "Resort", body: "Khu nghỉ dưỡng có tiện ích, hồ bơi, spa.", icon: "sun" },
  { value: "homestay", title: "Homestay / B&B", body: "Nhà dân, B&B, nhà khách, trải nghiệm bản địa.", icon: "trees" },
  { value: "hostel", title: "Hostel", body: "Chỗ nghỉ tiết kiệm, phòng dorm hoặc phòng riêng.", icon: "users" },
];

const AMENITIES = [
  "WiFi miễn phí",
  "Máy điều hòa",
  "Hồ bơi",
  "Giáp biển",
  "Bữa sáng",
  "Bãi đỗ xe",
  "Spa",
  "Phòng gym",
  "Phòng gia đình",
  "Cho phép thú nuôi",
  "Ban công",
  "Bếp",
];

const IMAGES = [
  "/images/hotel-beach.jpg",
  "/images/hotel-city.jpg",
  "/images/lobby.jpg",
  "/images/room-deluxe.jpg",
  "/images/room-family.jpg",
  "/images/hero.jpg",
];

const STEPS = [
  "Loại hình",
  "Thông tin",
  "Phòng",
  "Tiện nghi",
  "Ảnh",
  "Giá & chính sách",
  "Xem lại",
];

const INITIAL: Draft = {
  category: "apartment",
  name: "",
  city: "Đà Nẵng",
  address: "",
  description: "",
  rooms: [{ id: "r1", name: "Phòng Standard", price: 800_000, inventory: 3, maxGuests: 2 }],
  amenities: ["WiFi miễn phí", "Máy điều hòa"],
  images: ["/images/room-deluxe.jpg"],
  refundable: true,
  breakfast: false,
  pets: false,
};

export function HostOnboarding({ destinations }: { destinations: Destination[] }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const draft = useJsonStorage<Draft>(DRAFT_KEY, INITIAL);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function mutateDraft(updater: (current: Draft) => Draft) {
    const current = readJson<Draft>(DRAFT_KEY, INITIAL);
    writeStorage(DRAFT_KEY, JSON.stringify(updater(current)));
    setError("");
  }

  function update(partial: Partial<Draft>) {
    mutateDraft((current) => ({ ...current, ...partial }));
  }

  function toggleAmenity(amenity: string) {
    mutateDraft((current) => ({
      ...current,
      amenities: current.amenities.includes(amenity)
        ? current.amenities.filter((item) => item !== amenity)
        : [...current.amenities, amenity],
    }));
  }

  function toggleImage(image: string) {
    mutateDraft((current) => ({
      ...current,
      images: current.images.includes(image)
        ? current.images.filter((item) => item !== image)
        : [...current.images, image],
    }));
  }

  function updateRoom(id: string, partial: Partial<RoomDraft>) {
    mutateDraft((current) => ({
      ...current,
      rooms: current.rooms.map((room) => (room.id === id ? { ...room, ...partial } : room)),
    }));
  }

  function addRoom() {
    mutateDraft((current) => ({
      ...current,
      rooms: [
        ...current.rooms,
        { id: crypto.randomUUID(), name: "Phòng Deluxe", price: 1_200_000, inventory: 2, maxGuests: 2 },
      ],
    }));
  }

  function removeRoom(id: string) {
    mutateDraft((current) => ({
      ...current,
      rooms: current.rooms.length <= 1 ? current.rooms : current.rooms.filter((room) => room.id !== id),
    }));
  }

  function validate(currentStep: number) {
    if (currentStep === 0 && !draft.category) return "Chọn loại hình chỗ nghỉ.";
    if (currentStep === 1) {
      if (draft.name.trim().length < 3) return "Tên chỗ nghỉ cần ít nhất 3 ký tự.";
      if (!draft.city) return "Chọn thành phố.";
      if (draft.address.trim().length < 5) return "Nhập địa chỉ cụ thể.";
    }
    if (currentStep === 2) {
      if (draft.rooms.length === 0) return "Thêm ít nhất một hạng phòng.";
      for (const room of draft.rooms) {
        if (!room.name.trim()) return "Tên phòng không được để trống.";
        if (room.price <= 0) return "Giá phòng phải lớn hơn 0.";
        if (room.inventory < 1) return "Tồn kho phải từ 1 phòng.";
        if (room.maxGuests < 1 || room.maxGuests > 8) return "Số khách tối đa phải từ 1 đến 8.";
      }
    }
    if (currentStep === 4 && draft.images.length === 0) return "Chọn ít nhất một ảnh.";
    return "";
  }

  function next() {
    const message = validate(step);
    if (message) {
      setError(message);
      return;
    }
    setStep((current) => Math.min(STEPS.length - 1, current + 1));
    setError("");
  }

  async function submit() {
    for (let index = 0; index < STEPS.length; index += 1) {
      const message = validate(index);
      if (message) {
        setStep(index);
        setError(message);
        return;
      }
    }

    setSubmitting(true);

    try {
      const response = await fetch("/api/host-properties", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          name: draft.name.trim(),
          type: draft.category,
          address: draft.address.trim(),
          city: draft.city,
          description: draft.description.trim(),
          amenities: draft.amenities,
          images: draft.images,
          refundable: draft.refundable,
          breakfast: draft.breakfast,
          pets: draft.pets,
          rooms: draft.rooms.map((room) => ({
            name: room.name.trim(),
            price: room.price,
            inventory: room.inventory,
            maxGuests: room.maxGuests,
          })),
        }),
      });

      if (response.status === 401) {
        router.push("/login?next=%2Fhost%2Fonboarding");
        return;
      }

      const data = (await response.json().catch(() => ({}))) as {
        property?: { id?: string };
        error?: string;
      };
      if (!response.ok || !data.property?.id) {
        setError(
          data.error === "rate_limited"
            ? "Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau."
            : "Không thể gửi chỗ nghỉ lên hệ thống. Vui lòng kiểm tra dữ liệu và thử lại.",
        );
        return;
      }

      writeStorage(DRAFT_KEY, null);
      router.push("/host/properties");
    } catch {
      setError("Không kết nối được máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  const progress = Math.round(((step + 1) / STEPS.length) * 100);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-dark">Host onboarding</p>
          <h1 className="mt-1 font-display text-2xl font-extrabold sm:text-3xl">Đăng chỗ nghỉ của bạn</h1>
          <p className="mt-1 text-sm text-muted">Quy trình 7 bước · lưu nháp tự động trên trình duyệt.</p>
        </div>
        <span className="chip">{progress}% hoàn thiện</span>
      </div>

      <div className="mt-5 h-2 overflow-hidden rounded-full bg-sand">
        <div className="h-full rounded-full bg-teal transition-all" style={{ width: `${progress}%` }} />
      </div>

      <div className="mt-4 flex gap-1 overflow-x-auto pb-1">
        {STEPS.map((label, index) => (
          <button
            key={label}
            type="button"
            onClick={() => {
              if (index <= step) setStep(index);
            }}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ${
              index === step ? "bg-navy text-white" : index < step ? "bg-teal/10 text-teal-dark" : "bg-white text-muted ring-1 ring-line"
            }`}
          >
            {index + 1}. {label}
          </button>
        ))}
      </div>

      <div className="card mt-4 p-5">
        {step === 0 ? (
          <div>
            <h2 className="font-display text-xl font-extrabold">Chọn loại hình chỗ nghỉ</h2>
            <p className="mt-1 text-sm text-muted">Loại hình giúp hệ thống gợi ý bộ field và tiện nghi phù hợp.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {CATEGORIES.map((category) => (
                <button
                  key={category.value}
                  type="button"
                  data-testid={`category-${category.value}`}
                  onClick={() => update({ category: category.value })}
                  className={`rounded-xl border p-4 text-left transition ${
                    draft.category === category.value
                      ? "border-teal bg-teal/5 ring-2 ring-teal/20"
                      : "border-line hover:border-teal/50"
                  }`}
                >
                  <span className="mb-2 grid h-9 w-9 place-items-center rounded-lg bg-sand text-teal-dark">
                    <Icon name={category.icon} size={18} />
                  </span>
                  <p className="font-bold">{category.title}</p>
                  <p className="mt-1 text-sm text-muted">{category.body}</p>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {step === 1 ? (
          <div>
            <h2 className="font-display text-xl font-extrabold">Thông tin cơ bản</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="sm:col-span-2">
                <span className="label">Tên chỗ nghỉ *</span>
                <input
                  className="input"
                  data-testid="host-name"
                  value={draft.name}
                  onChange={(event) => update({ name: event.target.value })}
                  placeholder="Ví dụ: SmartBook Riverside Hotel"
                />
              </label>
              <label>
                <span className="label">Thành phố *</span>
                <select className="input" data-testid="host-city" value={draft.city} onChange={(event) => update({ city: event.target.value })}>
                  {destinations.map((destination) => (
                    <option key={destination.slug} value={destination.name}>
                      {destination.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="label">Địa chỉ *</span>
                <input
                  className="input"
                  data-testid="host-address"
                  value={draft.address}
                  onChange={(event) => update({ address: event.target.value })}
                  placeholder="Số nhà, đường, phường/quận"
                />
              </label>
              <label className="sm:col-span-2">
                <span className="label">Mô tả</span>
                <textarea
                  className="input min-h-28"
                  value={draft.description}
                  onChange={(event) => update({ description: event.target.value })}
                  placeholder="Điểm nổi bật, phong cách, trải nghiệm…"
                />
              </label>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-extrabold">Phòng & tồn kho</h2>
                <p className="mt-1 text-sm text-muted">Thêm các hạng phòng cơ bản; có thể chỉnh sau trong dashboard.</p>
              </div>
              <button type="button" onClick={addRoom} className="btn btn-outline btn-sm">+ Thêm phòng</button>
            </div>
            <div className="mt-4 space-y-3">
              {draft.rooms.map((room, index) => (
                <div key={room.id} className="rounded-xl border border-line p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold">Phòng {index + 1}</p>
                    {draft.rooms.length > 1 ? (
                      <button type="button" onClick={() => removeRoom(room.id)} className="text-xs font-semibold text-coral-dark">
                        Xóa
                      </button>
                    ) : null}
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
                    <label>
                      <span className="label">Tên phòng</span>
                      <input className="input" value={room.name} onChange={(event) => updateRoom(room.id, { name: event.target.value })} />
                    </label>
                    <label>
                      <span className="label">Giá / đêm (VND)</span>
                      <input
                        type="number"
                        className="input"
                        value={room.price}
                        onChange={(event) => updateRoom(room.id, { price: Number(event.target.value) })}
                      />
                    </label>
                    <label>
                      <span className="label">Tồn kho</span>
                      <input
                        type="number"
                        className="input"
                        value={room.inventory}
                        onChange={(event) => updateRoom(room.id, { inventory: Number(event.target.value) })}
                      />
                    </label>
                    <label>
                      <span className="label">Khách tối đa</span>
                      <input
                        type="number"
                        className="input"
                        min={1}
                        max={8}
                        value={room.maxGuests}
                        onChange={(event) => updateRoom(room.id, { maxGuests: Number(event.target.value) })}
                      />
                    </label>
                  </div>
                  <p className="mt-2 text-xs text-muted">
                    Giá hiển thị: {shortVnd(room.price)} / đêm · {room.inventory} phòng · tối đa{" "}
                    {room.maxGuests} khách/phòng.
                  </p>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div>
            <h2 className="font-display text-xl font-extrabold">Tiện nghi & dịch vụ</h2>
            <p className="mt-1 text-sm text-muted">Chọn những tiện nghi khách có thể sử dụng.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {AMENITIES.map((amenity) => (
                <button
                  key={amenity}
                  type="button"
                  onClick={() => toggleAmenity(amenity)}
                  className={`rounded-full px-3 py-2 text-sm font-semibold ${
                    draft.amenities.includes(amenity) ? "bg-teal-dark text-white" : "bg-sand text-ink"
                  }`}
                >
                  {amenity}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {step === 4 ? (
          <div>
            <h2 className="font-display text-xl font-extrabold">Ảnh chỗ nghỉ</h2>
            <p className="mt-1 text-sm text-muted">Chọn từ bộ ảnh demo (generated, không dùng ảnh thương mại).</p>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {IMAGES.map((image) => {
                const selected = draft.images.includes(image);
                return (
                  <button
                    key={image}
                    type="button"
                    onClick={() => toggleImage(image)}
                    className={`relative aspect-[4/3] overflow-hidden rounded-xl border-2 ${
                      selected ? "border-teal ring-2 ring-teal/20" : "border-transparent"
                    }`}
                  >
                    <Image src={image} alt="Ảnh demo" fill sizes="33vw" className="object-cover" />
                    {selected ? (
                      <span className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-teal-dark text-xs font-bold text-white">✓</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {step === 5 ? (
          <div>
            <h2 className="font-display text-xl font-extrabold">Giá & chính sách</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {[
                ["refundable", "Hủy miễn phí", "Khách được hủy trước hạn."],
                ["breakfast", "Bao gồm bữa sáng", "Hiển thị badge bữa sáng."],
                ["pets", "Cho phép thú nuôi", "Khách được mang theo."],
              ].map(([key, title, body]) => (
                <label key={key} className="rounded-xl border border-line p-4">
                  <span className="flex items-center gap-2 text-sm font-bold">
                    <input
                      type="checkbox"
                      checked={Boolean(draft[key as keyof Draft])}
                      onChange={(event) => update({ [key]: event.target.checked } as Partial<Draft>)}
                      className="h-4 w-4 accent-teal"
                    />
                    {title}
                  </span>
                  <span className="mt-1 block text-xs text-muted">{body}</span>
                </label>
              ))}
            </div>
            <div className="mt-4 rounded-xl bg-sand p-4 text-sm">
              <p className="font-bold">Tóm tắt giá</p>
              <p className="mt-1 text-muted">
                {draft.rooms.map((room) => `${room.name}: ${vnd(room.price)}/đêm`).join(" · ")}
              </p>
            </div>
          </div>
        ) : null}

        {step === 6 ? (
          <div>
            <h2 className="font-display text-xl font-extrabold">Xem lại & gửi duyệt</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {[
                ["Loại hình", CATEGORIES.find((item) => item.value === draft.category)?.title ?? draft.category],
                ["Tên", draft.name],
                ["Thành phố", draft.city],
                ["Địa chỉ", draft.address],
                ["Phòng", `${draft.rooms.length} hạng`],
                ["Tiện nghi", `${draft.amenities.length} mục`],
                ["Ảnh", `${draft.images.length} ảnh`],
                ["Chính sách", `${draft.refundable ? "Hủy miễn phí" : "Không hoàn tiền"} · ${draft.breakfast ? "Bữa sáng" : "Không bữa sáng"}`],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-sand px-3 py-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted">{label}</p>
                  <p className="mt-0.5 text-sm font-bold">{value || "—"}</p>
                </div>
              ))}
            </div>
            {draft.description ? <p className="mt-3 text-sm leading-6 text-muted">{draft.description}</p> : null}
            <p className="mt-4 rounded-xl bg-teal/5 px-3 py-2 text-xs text-teal-dark">
              Sau khi gửi, chỗ nghỉ ở trạng thái “Chờ duyệt”. Nếu kết nối Supabase, dữ liệu được ghi vào
              hệ thống; nếu không, bản nháp được giữ trên trình duyệt.
            </p>
          </div>
        ) : null}

        {error ? <p className="mt-4 rounded-lg bg-coral/10 px-3 py-2 text-sm font-semibold text-coral-dark">{error}</p> : null}

        <div className="mt-6 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setStep((current) => Math.max(0, current - 1))}
            disabled={step === 0}
            className="btn btn-outline disabled:opacity-40"
          >
            Quay lại
          </button>
          {step < STEPS.length - 1 ? (
            <button type="button" data-testid="wizard-next" onClick={next} className="btn btn-primary">
              Tiếp tục
            </button>
          ) : (
            <button type="button" data-testid="wizard-submit" onClick={submit} disabled={submitting} className="btn btn-primary disabled:opacity-60">
              {submitting ? "Đang gửi..." : "Gửi duyệt chỗ nghỉ"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
