import { requireUser } from "@/lib/auth-server";
import { getHostCalendar } from "@/lib/host";
import { HostCalendar } from "@/components/host-calendar";

export const metadata = { title: "Lịch & giá" };

export default async function HostCalendarPage() {
  const user = await requireUser("/host/calendar");
  const { properties, dates, calendar } = await getHostCalendar(user.id);
  return <HostCalendar properties={properties} dates={dates} calendar={calendar} />;
}
