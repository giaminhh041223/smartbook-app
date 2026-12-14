import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { getCurrentUser } from "@/lib/auth-server";
import { roleHome, safeNextPath } from "@/lib/auth-shared";

export const metadata = { title: "Đăng nhập" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const nextPath = safeNextPath(params.next);
  const user = await getCurrentUser();
  if (user) redirect(nextPath !== "/" ? nextPath : roleHome(user.role));

  return (
    <div className="container-page">
      <AuthForm nextPath={nextPath} />
    </div>
  );
}
