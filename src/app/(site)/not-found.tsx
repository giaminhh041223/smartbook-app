import Link from "next/link";
import { Icon } from "@/components/icons";

export default function SiteNotFound() {
  return (
    <div className="container-page py-20">
      <div className="mx-auto max-w-xl text-center">
        <p className="font-display text-7xl font-extrabold text-teal">404</p>
        <h1 className="mt-3 font-display text-3xl font-extrabold">Không tìm thấy trang này</h1>
        <p className="mt-3 text-sm leading-7 text-muted">
          Đường dẫn có thể đã thay đổi, chỗ nghỉ không còn tồn tại hoặc bạn đã nhập sai địa chỉ.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href="/" className="btn btn-primary">
            Về trang chủ
          </Link>
          <Link href="/search" className="btn btn-outline inline-flex items-center gap-2">
            <Icon name="search" size={16} />
            Tìm chỗ nghỉ
          </Link>
        </div>
      </div>
    </div>
  );
}
