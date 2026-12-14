import Link from "next/link";
import { dbQuery } from "@/lib/db";

export const metadata = { title: "Genius" };
export const dynamic = "force-dynamic";

type Tier = {
  level: number;
  name: string;
  stay_discount: number;
  car_discount: number;
  perks: unknown;
};

const TONES = ["border-line", "border-teal", "border-gold"];

export default async function GeniusPage() {
  let tiers: Tier[] = [];
  try {
    tiers = await dbQuery<Tier>(
      `select level, name, stay_discount, car_discount, perks
       from genius_tiers order by level`,
    );
  } catch (error) {
    console.error("[genius] failed to load tiers:", error);
  }

  return (
    <div>
      <section className="relative overflow-hidden bg-navy py-16 text-white">
        <div className="container-page">
          <span className="chip bg-white/10 text-white">Genius</span>
          <h1 className="mt-3 max-w-2xl font-display text-4xl font-extrabold sm:text-5xl">
            Mọi chuyến đi đều đáng giá hơn với Genius
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-white/75">
            Chương trình khách hàng thân thiết của SmartBook với các cấp ưu đãi được quản lý trong
            cơ sở dữ liệu.
          </p>
          <Link href="/login" className="btn btn-primary mt-6">Đăng ký miễn phí</Link>
        </div>
      </section>

      <section className="container-page py-10">
        {tiers.length === 0 ? (
          <div className="card p-10 text-center">
            <h2 className="font-display text-xl font-extrabold">Chưa tải được chương trình Genius</h2>
            <p className="mt-2 text-sm text-muted">Vui lòng quay lại sau.</p>
          </div>
        ) : (
          <>
            <div className="grid gap-4 md:grid-cols-3">
              {tiers.map((tier) => {
                const perks = Array.isArray(tier.perks)
                  ? tier.perks.filter((perk): perk is string => typeof perk === "string")
                  : [];
                return (
                  <article key={tier.level} className={`card border-2 ${TONES[(tier.level - 1) % TONES.length]} p-6`}>
                    <div className="flex items-center justify-between">
                      <span className="chip chip-teal">Cấp {tier.level}</span>
                      <span className="font-display text-3xl font-extrabold text-teal">{tier.level}</span>
                    </div>
                    <h2 className="mt-4 font-display text-xl font-extrabold">{tier.name}</h2>
                    <p className="mt-2 text-sm font-semibold text-teal-dark">
                      Giảm {tier.stay_discount}% chỗ nghỉ
                    </p>
                    <p className="text-sm text-muted">Giảm {tier.car_discount}% xe thuê</p>
                    <ul className="mt-4 space-y-2">
                      {perks.map((perk) => (
                        <li key={perk} className="flex items-center gap-2 text-sm">
                          <span className="grid h-5 w-5 place-items-center rounded-full bg-teal/10 text-teal-dark">✓</span>
                          {perk}
                        </li>
                      ))}
                    </ul>
                  </article>
                );
              })}
            </div>

            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {[
                ["Dễ đạt", "Bắt đầu với ưu đãi cấp 1 ngay khi đăng ký."],
                ["Dễ giữ", "Duy trì hoạt động đặt phòng để giữ cấp hiện tại."],
                ["Dễ tích lũy", "Mỗi đơn hoàn tất đóng góp vào tiến trình lên cấp."],
              ].map(([title, body]) => (
                <div key={title} className="rounded-xl bg-sand p-5">
                  <h3 className="font-display text-lg font-extrabold">{title}</h3>
                  <p className="mt-1 text-sm text-muted">{body}</p>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
