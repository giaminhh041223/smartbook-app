import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin-shell";
import { requireRole } from "@/lib/auth-server";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requireRole("admin", "/admin");
  return (
    <AdminShell user={{ id: user.id, email: user.email, fullName: user.fullName, role: user.role }}>
      {children}
    </AdminShell>
  );
}
