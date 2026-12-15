import Link from "next/link";
import { formatDate, vnd } from "@/lib/format";

export type AlternativeLink = { href: string; label: string; note?: string };

/** BR-03: other dates and other rooms when the first choice has run out. */
export function AlternativesPanel({ dates, rooms }: { dates: AlternativeLink[]; rooms: AlternativeLink[] }) {
  return (
    <section className="card mt-4 p-5" aria-label="Gợi ý thay thế" data-testid="alternatives">
      <h2 className="font-display text-lg font-extrabold">Gợi ý thay thế</h2>
      {dates.length ? (
        <div className="mt-3">
          <p className="text-sm font-semibold">Cùng số đêm, ngày khác còn phòng</p>
          <ul className="mt-2 flex flex-wrap gap-2" data-testid="alternative-dates">
            {dates.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="btn btn-outline btn-sm">
                  {item.label}
                  {item.note ? <span className="ml-1 text-[11px] font-normal text-muted">{item.note}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {rooms.length ? (
        <div className="mt-4">
          <p className="text-sm font-semibold">Hạng phòng khác cùng ngày</p>
          <ul className="mt-2 flex flex-wrap gap-2" data-testid="alternative-rooms">
            {rooms.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="btn btn-outline btn-sm">
                  {item.label}
                  {item.note ? <span className="ml-1 text-[11px] font-normal text-muted">{item.note}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {!dates.length && !rooms.length ? (
        <p className="mt-2 text-sm text-muted" data-testid="no-alternatives">
          Chưa tìm thấy ngày hoặc hạng phòng thay thế trong vòng một tuần. Hãy thử chỗ nghỉ khác.
        </p>
      ) : null}
    </section>
  );
}

export function dateLabel(checkin: string, checkout: string) {
  return `${formatDate(checkin)} – ${formatDate(checkout)}`;
}

export function priceNote(price: number) {
  return vnd(price);
}
