import { ReportView } from "@/components/report-view";
import { vnd } from "@/lib/format";
import { adminReport, resolvePeriod } from "@/lib/reports";

export const metadata = { title: "Báo cáo hệ thống" };
export const dynamic = "force-dynamic";

const TYPE: Record<string, string> = {
  CAR_UNAVAILABLE: "Không có xe",
  LATE_PICKUP: "Đón trễ",
  DRIVER_NO_SHOW: "Tài xế không đến",
  GUEST_NO_SHOW: "Khách không có mặt",
  DOUBLE_BOOKED: "Phòng bị trùng",
};

type SearchParams = Promise<{ from?: string; to?: string }>;

export default async function AdminReportPage({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  const period = resolvePeriod(query.from, query.to);
  const report = await adminReport(period);
  return (
    <ReportView
      title="Báo cáo hệ thống"
      intro="Booking, hoa hồng và sự cố của toàn bộ SmartBook. Booking tính theo ngày tạo, hoa hồng theo ngày duyệt chi."
      period={period}
      empty={report.empty}
      stats={[
        { label: "Booking", value: report.bookings, sub: `${report.confirmed} giữ chỗ, ${report.cancelled} đã hủy`, testId: "stat-bookings" },
        { label: "Giá trị booking", value: vnd(report.grossValue), sub: "Booking đang hiệu lực", testId: "stat-gross" },
        { label: "Đã hoàn tiền", value: vnd(report.refunded), testId: "stat-refunded" },
        { label: "Hoa hồng thu được", value: vnd(report.commission), sub: `Đã chi ${vnd(report.paidOut)}`, testId: "stat-commission" },
        { label: "Sự cố đang mở", value: report.incidentsOpen, sub: `${report.incidentsOverdue} quá hạn 24 giờ`, testId: "stat-open" },
        { label: "Quỹ bảo đảm đã chi", value: vnd(report.fundSpend), testId: "stat-fund" },
        { label: "Tiền phạt", value: vnd(report.penalties), testId: "stat-penalties" },
      ]}
    >
      {report.incidentsByType.length ? (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[360px] text-left text-sm" data-testid="report-table">
            <thead className="text-xs uppercase tracking-wide text-muted">
              <tr><th className="px-4 py-3">Loại sự cố</th><th className="px-4 py-3">Số lượng</th></tr>
            </thead>
            <tbody>
              {report.incidentsByType.map((row) => (
                <tr key={row.type} className="border-t border-line">
                  <td className="px-4 py-3 font-semibold">{TYPE[row.type] ?? row.type}</td><td className="px-4 py-3">{row.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </ReportView>
  );
}
