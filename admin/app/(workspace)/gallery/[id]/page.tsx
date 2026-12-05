import { notFound } from "next/navigation";
import { EntryDetail } from "../../../../components/entry-detail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^RIO-(?:DEMO-)?[a-f0-9-]{36}$/i.test(id)) notFound();
  return <EntryDetail key={id} id={id} />;
}
