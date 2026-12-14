import Link from "next/link";
import { dbQuery } from "@/lib/db";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Ưu đãi" };
export const dynamic = "force-dynamic";

const TONES = ["bg-coral", "bg-teal", "bg-navy", "bg-teal-dark", "bg-gold"];

type Promotion = {
  code: string;
  name: string;
  discount_percent: number;
  start_date: string;
  end_date: string;
  description: string | null;
};

export default async function DealsPage() {
  let promotions: Promotion[] = [];
  try {
    promotions = await dbQuery<Promotion>(
      `select code, name, discount_percent, start_date::text as start_date,
              end_date::text as end_date, description
       from promotions
       where active = true and end_date >= current_date
       order by start_date`,
    );
  } catch (error) {
    console.error("[deals] failed to load promotions:", error);
  }

  return (
    <div>
      <section className="bg-navy py-12 text-white">
        <div className="container-page">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-gold">Deals</p>
          <h1 className="mt-2 max-w-2xl font-display text-3xl font-extrabold sm:text-4xl">
            Ưu đãi chỗ nghỉ đang diễn ra
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-white/75">
            Các chiến dịch được quản lý trong cơ sở dữ liệu. Mã chiến dịch dùng để tham chiếu;
            ưu đãi thanh toán trực tuyến sẽ được bổ sung cùng cổng thanh toán.
          </p>
        </div>
      </section>

      <section className="container-page py-10">
        {promotions.length === 0 ? (
          <div className="card p-10 text-center">
            <h2 className="font-display text-xl font-extrabold">Chưa có ưu đãi đang chạy</h2>
            <p className="mt-2 text-sm text-muted">Các chiến dịch mới sẽ xuất hiện tại đây.</p>
            <Link href="/search" className="btn btn-primary mt-5">Tìm chỗ nghỉ</Link>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {promotions.map((deal, index) => (
              <article key={deal.code} className="card overflow-hidden">
                <div className={`${TONES[index % TONES.length]} flex h-28 items-end p-4 text-white`}>
                  <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-ink shadow-sm">
                    -{deal.discount_percent}%
                  </span>
                </div>
                <div className="p-4">
                  <h2 className="font-display text-base font-extrabold">{deal.name}</h2>
                  <p className="mt-1 text-xs text-muted">
                    {formatDate(deal.start_date)} – {formatDate(deal.end_date)}
                  </p>
                  {deal.description ? <p className="mt-2 text-xs leading-5 text-muted">{deal.description}</p> : null}
                  <p className="mt-2 text-xs text-muted">
                    Mã chiến dịch: <span className="font-mono font-bold text-ink">{deal.code}</span>
                  </p>
                  <Link href="/search?sort=recommended" className="btn btn-outline btn-sm mt-4 w-full">
                    Xem chỗ nghỉ
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
