import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export default function RootNotFound() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="container-page flex-1 py-20">
        <div className="mx-auto max-w-xl text-center">
          <p className="font-display text-7xl font-extrabold text-teal">404</p>
          <h1 className="mt-3 font-display text-3xl font-extrabold">Trang không tồn tại</h1>
          <p className="mt-3 text-sm leading-7 text-muted">
            SmartBook không tìm thấy nội dung bạn yêu cầu. Hãy kiểm tra lại đường dẫn hoặc quay về
            trang chủ.
          </p>
          <Link href="/" className="btn btn-primary mt-7">
            Về trang chủ
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
