"use client";

import Link from "next/link";
import { useState } from "react";
import type { Hotel, SearchQuery } from "@/lib/types";
import { formatDate, nightsBetween, shortVnd, vnd } from "@/lib/format";
import {
  type Availability,
  MAX_ROOMS,
  availableFor,
  bookingHref,
  cheapestRoom,
  roomIssue,
  stayParams,
} from "@/lib/room-selection";
import { Icon } from "./icons";

type Props = {
  hotel: Hotel;
  query: SearchQuery;
  availability?: Availability;
};

export function RoomTable({ hotel, query, availability = null }: Props) {
  const [qty, setQty] = useState(query.rooms);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const stay = { ...query, rooms: qty };
  const guests = query.adults + query.children;
  const nights = nightsBetween(query.checkin, query.checkout);
  // Never switch a user's explicit choice or reduce their quantity on a stock change.
  const selectedRoom = selectedRoomId === null
    ? cheapestRoom(hotel.rooms, stay, availability)
    : hotel.rooms.find((room) => room.id === selectedRoomId && !roomIssue(room, stay, availability));
  const roomTotal = selectedRoom ? selectedRoom.price * nights * qty : 0;
  const taxTotal = selectedRoom ? Math.round(roomTotal * selectedRoom.taxRate) : 0;
  const total = roomTotal + taxTotal;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_330px]">
      <div>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="section-title text-2xl">Phòng trống</h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
              <Icon name="calendar" size={15} />
              {formatDate(query.checkin)} → {formatDate(query.checkout)}
              <span>·</span>
              {nights} đêm
              <span>·</span>
              {guests} khách
              {availability ? (
                <>
                  <span>·</span>
                  <span className="font-semibold text-teal-dark">tồn kho đã kiểm tra theo ngày</span>
                </>
              ) : (
                <>
                  <span>·</span>
                  <span className="text-gold-dark">chưa kiểm tra tồn kho</span>
                </>
              )}
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold">
            Số phòng
            <select
              value={qty}
              onChange={(event) => setQty(Number(event.target.value))}
              className="input w-28! py-1.5!"
              aria-label="Số phòng"
            >
              {Array.from({ length: MAX_ROOMS }, (_, index) => index + 1).map((value) => (
                <option key={value} value={value}>{value} phòng</option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-4 hidden grid-cols-[1.5fr_0.9fr_1.1fr_auto] gap-4 rounded-xl bg-sand px-4 py-2.5 text-[10px] font-extrabold uppercase tracking-wider text-muted md:grid">
          <span>Loại chỗ ở</span>
          <span>Giá mỗi đêm</span>
          <span>Các lựa chọn</span>
          <span className="text-right">Chọn</span>
        </div>

        <div className="mt-3 space-y-3">
          {hotel.rooms.map((room, index) => {
            const active = selectedRoom?.id === room.id;
            const issue = roomIssue(room, stay, availability);
            const availableCount = availableFor(room, availability);
            return (
              <div
                key={room.id}
                data-testid={`room-card-${index}`}
                className={`card p-4 transition ${
                  issue
                    ? "opacity-70"
                    : active
                      ? "border-teal ring-2 ring-teal/20"
                      : "hover:border-teal/40"
                }`}
              >
                <div className="grid gap-4 md:grid-cols-[1.5fr_0.9fr_1.1fr_auto] md:items-center">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-display text-base font-extrabold">{room.name}</h3>
                      {room.refundable ? <span className="chip chip-teal">Hủy miễn phí</span> : null}
                      {room.breakfast ? <span className="chip chip-gold">Bữa sáng</span> : null}
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {room.sizeM2} m² · {room.bed} · tối đa {room.maxGuests} khách · view {room.view}
                    </p>
                    <p
                      className={`mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold ${
                        issue ? "text-coral-dark" : "text-teal-dark"
                      }`}
                    >
                      <Icon name={issue ? "close" : "door"} size={13} />
                      {issue ?? `Còn ${availableCount} phòng với giá này`}
                    </p>
                  </div>

                  <div>
                    {room.originalPrice > room.price ? (
                      <p className="text-xs text-muted line-through">{shortVnd(room.originalPrice)}</p>
                    ) : null}
                    <p className="font-display text-xl font-extrabold text-ink">{vnd(room.price)}</p>
                    <p className="text-[10px] text-muted">chưa gồm thuế/phí</p>
                  </div>

                  <div className="space-y-1 text-[11px] text-muted">
                    <p className="flex items-center gap-1.5">
                      <Icon name={room.refundable ? "check" : "close"} size={13} className={room.refundable ? "text-teal-dark" : "text-coral-dark"} />
                      {room.refundable ? "Hủy miễn phí trước hạn" : "Không hoàn tiền"}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Icon name={room.breakfast ? "coffee" : "utensilsCrossed"} size={13} className={room.breakfast ? "text-gold-dark" : "text-muted"} />
                      {room.breakfast ? "Bao gồm bữa sáng" : "Không gồm bữa sáng"}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Icon name="creditCard" size={13} />
                      {room.payAtProperty ? "Thanh toán tại chỗ" : "Thanh toán trước"}
                    </p>
                  </div>

                  <div className="md:min-w-32 md:text-right">
                    <button
                      type="button"
                      data-testid={`room-select-${index}`}
                      aria-pressed={active}
                      disabled={Boolean(issue)}
                      onClick={() => setSelectedRoomId(room.id)}
                      className={`btn w-full disabled:cursor-not-allowed disabled:opacity-50 md:w-auto ${
                        active ? "btn-dark" : "btn-outline"
                      }`}
                    >
                      {issue ? (availableCount ? "Không phù hợp" : "Hết phòng") : active ? "Đang chọn" : "Chọn phòng"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="card p-4">
          <h3 className="font-display text-base font-extrabold">Tóm tắt lựa chọn</h3>
          {selectedRoom ? (
            <>
              <div className="mt-3 rounded-xl bg-sand p-3">
                <p className="text-sm font-bold">{selectedRoom.name}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {nights} đêm · {qty} phòng · {guests} khách
                </p>
                <p className="mt-2 flex items-center gap-1 text-xs font-semibold text-teal-dark">
                  <Icon name="calendarCheck" size={14} />
                  {formatDate(query.checkin)} → {formatDate(query.checkout)}
                </p>
              </div>

              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">{vnd(selectedRoom.price)} × {nights} đêm × {qty}</dt>
                  <dd className="font-semibold">{vnd(roomTotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Thuế & phí (13%)</dt>
                  <dd className="font-semibold">{vnd(taxTotal)}</dd>
                </div>
                <div className="divider" />
                <div className="flex justify-between text-base">
                  <dt className="font-bold">Tổng cộng</dt>
                  <dd className="font-extrabold text-teal-dark">{vnd(total)}</dd>
                </div>
              </dl>

              <Link
                href={bookingHref(hotel.slug, selectedRoom.id, stay)}
                data-testid="room-book"
                className="btn btn-primary mt-4 w-full gap-2"
              >
                Đặt ngay
                <Icon name="arrowRight" size={16} />
              </Link>
              <div className="mt-3 space-y-1.5 text-[11px] text-muted">
                <p className="flex items-center gap-1.5">
                  <Icon name="check" size={13} className="text-teal-dark" />
                  Bạn sẽ không bị trừ tiền ngay
                </p>
                <p className="flex items-center gap-1.5">
                  <Icon name="shield" size={13} className="text-teal-dark" />
                  Thanh toán tại chỗ · Hủy theo chính sách hạng phòng
                </p>
                <p className="flex items-center gap-1.5">
                  <Icon name="check" size={13} className="text-teal-dark" />
                  Tồn kho được kiểm tra lại khi xác nhận
                </p>
              </div>
            </>
          ) : (
            <div className="mt-3 text-sm text-muted" role="status">
              <p>
                {selectedRoomId
                  ? "Hạng phòng đã chọn không còn phù hợp. Vui lòng chọn lại."
                  : `Không có hạng phòng đáp ứng ${qty} phòng cho ${guests} khách. Hãy đổi số phòng hoặc tìm lại.`}
              </p>
              <Link href={`/search?${stayParams(stay)}`} className="mt-2 inline-block font-bold text-teal-dark">
                Đổi ngày hoặc số khách
              </Link>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
