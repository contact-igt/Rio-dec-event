import { notFound } from "next/navigation";
import { EntryDetail } from "../../../../components/entry-detail";
import { submissionReferencePattern } from "../../../../lib/api";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!submissionReferencePattern.test(id)) notFound();
  return <EntryDetail key={id} id={id} />;
}
