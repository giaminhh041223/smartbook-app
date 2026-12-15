import { requireUser } from "@/lib/auth-server";
import { listAllotments } from "@/lib/allotments";
import { getHostCalendar } from "@/lib/host";
import { todayISO } from "@/lib/format";
import { HostAllotments } from "@/components/host-allotments";
import { HostCalendar } from "@/components/host-calendar";

export const metadata = { title: "Lịch & giá" };
export const dynamic = "force-dynamic";

export default async function HostCalendarPage() {
  const user = await requireUser("/host/calendar");
  const { properties, dates, calendar } = await getHostCalendar(user.id);
  const rooms = properties.flatMap((property) =>
    property.rooms
      .filter((room): room is typeof room & { roomTypeId: string } => Boolean(room.roomTypeId))
      .map((room) => ({ roomTypeId: room.roomTypeId, label: `${property.name} · ${room.name}`, base: room.inventory })),
  );
  const allotments = await listAllotments(rooms.map((room) => room.roomTypeId)).catch(() => []);
  return (
    <div className="space-y-6">
      <HostCalendar properties={properties} dates={dates} calendar={calendar} />
      <HostAllotments rooms={rooms} allotments={allotments} today={todayISO()} />
    </div>
  );
}
