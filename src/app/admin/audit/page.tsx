import { requireRole } from "@/lib/auth-server";
import { getAdminAudit } from "@/lib/admin";

export const metadata = { title: "Audit log · Admin" };

const ACTION_LABEL: Record<string, string> = {
  host_property_approve: "Duyệt chỗ nghỉ",
  host_property_reject: "Từ chối chỗ nghỉ",
  host_property_pause: "Tạm dừng chỗ nghỉ",
  host_property_resume: "Tiếp tục chỗ nghỉ",
  user_role_changed: "Đổi vai người dùng",
  review_moderated: "Kiểm duyệt đánh giá",
  booking_cancelled_by_admin: "Admin hủy booking",
};

export default async function AdminAuditPage() {
  await requireRole("admin", "/admin/audit");
  const entries = await getAdminAudit(200);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Audit log</h1>
        <p className="mt-1 text-sm text-muted">
          200 thao tác quản trị gần nhất: duyệt chỗ nghỉ, đổi vai, kiểm duyệt đánh giá.
        </p>
      </div>

      <div
        className="card overflow-x-auto"
        tabIndex={0}
        role="region"
        aria-label="Audit log"
      >
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-sand text-xs uppercase tracking-wider text-muted">
            <tr>
              <th className="px-4 py-3">Thời gian</th>
              <th className="px-4 py-3">Người thực hiện</th>
              <th className="px-4 py-3">Hành động</th>
              <th className="px-4 py-3">Đối tượng</th>
              <th className="px-4 py-3">Chi tiết</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id} className="border-t border-line align-top">
                <td className="px-4 py-3 text-xs whitespace-nowrap text-muted">
                  {new Date(entry.createdAt).toLocaleString("vi-VN")}
                </td>
                <td className="px-4 py-3 text-xs">
                  <p className="font-semibold">{entry.actorName ?? "—"}</p>
                  <p className="text-muted">{entry.actorEmail ?? ""}</p>
                </td>
                <td className="px-4 py-3 text-xs font-semibold">
                  {ACTION_LABEL[entry.action] ?? entry.action}
                </td>
                <td className="px-4 py-3 text-xs">
                  <p>{entry.entityType}</p>
                  <p className="font-mono text-[10px] text-muted">{entry.entityId ?? "—"}</p>
                </td>
                <td className="px-4 py-3 text-[11px] text-muted">
                  {Object.keys(entry.metadata).length > 0 ? JSON.stringify(entry.metadata) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {entries.length === 0 ? <p className="p-6 text-center text-sm text-muted">Chưa có thao tác quản trị.</p> : null}
      </div>
    </div>
  );
}
