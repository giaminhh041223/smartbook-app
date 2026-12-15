import type { ReactNode } from "react";
import { PartnerShell } from "@/components/partner-shell";
import { requireRole } from "@/lib/auth-server";

export default async function PartnerLayout({ children }: { children: ReactNode }) {
  const user = await requireRole("partner", "/partner");
  return (
    <PartnerShell user={{ id: user.id, email: user.email, fullName: user.fullName, role: user.role }}>
      {children}
    </PartnerShell>
  );
}
