import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth-server";
import { getHostProperty } from "@/lib/host";
import { HostPropertyEditor } from "@/components/host-property-editor";

export const metadata = { title: "Quản lý chỗ nghỉ" };

type Params = Promise<{ id: string }>;

export default async function HostPropertyDetailPage({ params }: { params: Params }) {
  const { id } = await params;
  const user = await requireUser(`/host/properties/${id}`);
  const property = await getHostProperty(user.id, id);
  if (!property) notFound();
  return <HostPropertyEditor property={property} />;
}
