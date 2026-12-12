import { notFound } from "next/navigation";
import { EntryDetail } from "../../../../components/entry-detail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^RIO(?:-(?:DEMO-)?[a-f0-9-]{36}|\d{3,19}-W(?:[1-9]|[1-4]\d|5[0-2])-0[12])$/i.test(id)) notFound();
  return <EntryDetail key={id} id={id} />;
}
