import { ReportView } from "@/components/report-view";
import { requireRole } from "@/lib/auth-server";
import { vnd } from "@/lib/format";
import { partnerReport, resolvePeriod } from "@/lib/reports";
import { getPartnerOfUser } from "@/lib/transport/admin";

export const metadata = { title: "Báo cáo" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ from?: string; to?: string }>;

export default async function PartnerReportPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireRole("partner", "/partner/reports");
  const partner = await getPartnerOfUser(user.id);
  if (!partner) {
    return <div className="card p-6 text-sm text-muted">Tài khoản chưa gắn với đối tác vận chuyển.</div>;
  }
  const query = await searchParams;
  const period = resolvePeriod(query.from, query.to);
  const report = await partnerReport(partner.id, period);
  return (
    <ReportView
      title="Báo cáo vận chuyển"
      intro={`Chuyến xe, tỷ lệ đón đúng giờ và khiếu nại của ${partner.name}, tính theo ngày đón.`}
      period={period}
      empty={report.empty}
      stats={[
        { label: "Chuyến xe", value: report.rides, sub: `${report.completed} hoàn thành`, testId: "stat-rides" },
        { label: "Đón đúng giờ", value: `${report.onTimeRate}%`, sub: `${report.onTime}/${report.completed} chuyến (trễ tối đa 15 phút)`, testId: "stat-ontime" },
        { label: "Khiếu nại", value: report.complaints, sub: `${report.openComplaints} chưa xử lý`, testId: "stat-complaints" },
        { label: "Từ chối / không phản hồi", value: report.declined, sub: `${report.cancelled} chuyến bị hủy`, testId: "stat-declined" },
        { label: "Doanh thu chuyến", value: vnd(report.revenue), sub: "Chuyến đã hoàn thành, trước hoa hồng", testId: "stat-revenue" },
        { label: "Vi phạm", value: report.violations, sub: "Đủ 3 lần sẽ bị xem xét chấm dứt hợp đồng", testId: "stat-violations" },
        { label: "Đã nhận chi trả", value: vnd(report.paidOut), testId: "stat-paid" },
      ]}
    />
  );
}
