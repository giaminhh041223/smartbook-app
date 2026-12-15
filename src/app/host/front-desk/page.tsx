import { FrontDesk } from "@/components/front-desk";
import { requireUser } from "@/lib/auth-server";
import { frontDeskOverview } from "@/lib/frontdesk";

export const metadata = { title: "Lễ tân" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ hotel?: string }>;

/** UC-06: the receptionist's view of a property. */
export default async function HostFrontDeskPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser("/host/front-desk");
  const params = await searchParams;
  const overview = await frontDeskOverview(user.id, params.hotel ?? null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Lễ tân</h1>
        <p className="mt-1 text-sm text-muted">
          Đặt phòng cho khách đến quầy hoặc gọi điện, giải phóng giữ chỗ không ai thanh toán và quản lý danh sách chờ.
        </p>
        {overview.hotels.length > 1 ? (
          <form method="get" className="mt-3 flex gap-2">
            <select name="hotel" defaultValue={overview.hotelId ?? ""} className="input max-w-xs" aria-label="Chỗ nghỉ">
              {overview.hotels.map((hotel) => <option key={hotel.id} value={hotel.id}>{hotel.name}</option>)}
            </select>
            <button type="submit" className="btn btn-outline btn-sm">Chọn</button>
          </form>
        ) : null}
      </div>
      <FrontDesk key={overview.hotelId ?? "none"} overview={overview} />
    </div>
  );
}
