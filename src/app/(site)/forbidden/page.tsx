import Link from "next/link";

export const metadata = { title: "Không có quyền truy cập" };

export default function ForbiddenPage() {
  return (
    <div className="container-page py-20">
      <div className="mx-auto max-w-xl text-center">
        <p className="font-display text-7xl font-extrabold text-coral-dark">403</p>
        <h1 className="mt-3 font-display text-3xl font-extrabold">Bạn không có quyền truy cập</h1>
        <p className="mt-3 text-sm leading-7 text-muted">
          Khu vực này chỉ dành cho tài khoản có vai trò phù hợp. Nếu bạn cho rằng đây là nhầm lẫn,
          hãy liên hệ quản trị viên SmartBook.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href="/account" className="btn btn-primary">
            Tài khoản của tôi
          </Link>
          <Link href="/" className="btn btn-outline">
            Về trang chủ
          </Link>
        </div>
      </div>
    </div>
  );
}
