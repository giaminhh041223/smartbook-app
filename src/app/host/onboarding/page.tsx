import { destinations } from "@/lib/data";
import { HostOnboarding } from "@/components/host-onboarding";

export const metadata = { title: "Đăng chỗ nghỉ" };

export default function HostOnboardingPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <HostOnboarding destinations={destinations} />
    </div>
  );
}
