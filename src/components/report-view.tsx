import type { ReactNode } from "react";
import type { Period } from "@/lib/reports";

export type Stat = { label: string; value: string | number; sub?: string; testId?: string };

/** The period selector shared by the three reports (UC-13 step 2). */
export function PeriodForm({ period }: { period: Period }) {
  return (
    <form method="get" className="card flex flex-wrap items-end gap-3 p-4" data-testid="period-form">
      <label className="text-sm font-semibold">
        Từ ngày
        <input type="date" name="from" defaultValue={period.from} className="input mt-1 block" />
      </label>
      <label className="text-sm font-semibold">
        Đến ngày
        <input type="date" name="to" defaultValue={period.to} className="input mt-1 block" />
      </label>
      <button type="submit" className="btn btn-primary btn-sm">Xem báo cáo</button>
      <p className="text-xs text-muted">{period.days} ngày, tối đa 366 ngày.</p>
    </form>
  );
}

export function ReportView({
  title, intro, period, empty, stats, children,
}: { title: string; intro: string; period: Period; empty: boolean; stats: Stat[]; children?: ReactNode }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold">{title}</h1>
        <p className="mt-1 text-sm text-muted">{intro}</p>
      </div>
      <PeriodForm period={period} />
      {empty ? (
        <p className="card p-8 text-center text-sm text-muted" data-testid="report-empty">
          Chưa có dữ liệu trong khoảng {period.from} đến {period.to}.
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="report-stats">
        {stats.map((stat) => (
          <div key={stat.label} className="card p-4" data-testid={stat.testId}>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{stat.label}</p>
            <p className="mt-1 font-display text-2xl font-extrabold">{stat.value}</p>
            {stat.sub ? <p className="mt-0.5 text-xs text-muted">{stat.sub}</p> : null}
          </div>
        ))}
      </div>
      {empty ? null : children}
    </div>
  );
}
