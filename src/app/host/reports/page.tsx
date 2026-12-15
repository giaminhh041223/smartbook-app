import { ReportView } from "@/components/report-view";
import { requireUser } from "@/lib/auth-server";
import { vnd } from "@/lib/format";
import { hostReport, resolvePeriod } from "@/lib/reports";

export const metadata = { title: "Báo cáo" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ from?: string; to?: string }>;

export default async function HostReportPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser("/host/reports");
  const query = await searchParams;
  const period = resolvePeriod(query.from, query.to);
  const report = await hostReport(user.id, period);
  return (
    <ReportView
      title="Báo cáo chỗ nghỉ"
      intro={`Doanh thu, công suất phòng và tỷ lệ hủy của ${report.properties} chỗ nghỉ bạn quản lý, tính theo ngày nhận phòng.`}
      period={period}
      empty={report.empty}
      stats={[
        { label: "Doanh thu", value: vnd(report.revenue), sub: "Sau hoàn tiền, gồm thuế", testId: "stat-revenue" },
        { label: "Booking phòng", value: report.bookings, sub: `${report.cancelled} bị hủy`, testId: "stat-bookings" },
        { label: "Tỷ lệ hủy", value: `${report.cancellationRate}%`, testId: "stat-cancellation" },
        { label: "Công suất", value: `${report.occupancy}%`, sub: `${report.bookedRoomNights}/${report.availableRoomNights} đêm phòng`, testId: "stat-occupancy" },
        { label: "Phòng bị trùng", value: report.doubleBookings, sub: "Sự cố double-booking", testId: "stat-double" },
        { label: "Đã nhận chi trả", value: vnd(report.paidOut), sub: "Tổng các đợt đã chi", testId: "stat-paid" },
      ]}
    >
      {report.byProperty.length ? (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-sm" data-testid="report-table">
            <thead className="text-xs uppercase tracking-wide text-muted">
              <tr><th className="px-4 py-3">Chỗ nghỉ</th><th className="px-4 py-3">Booking</th><th className="px-4 py-3">Doanh thu</th></tr>
            </thead>
            <tbody>
              {report.byProperty.map((row) => (
                <tr key={row.name} className="border-t border-line">
                  <td className="px-4 py-3 font-semibold">{row.name}</td><td className="px-4 py-3">{row.bookings}</td><td className="px-4 py-3">{vnd(row.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </ReportView>
  );
}
