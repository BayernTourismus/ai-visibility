import { WorkspacePage, type WorkspaceQuery } from '@/components/workspace-page';
import { notFound } from 'next/navigation';

export default async function Page({
  params,
  searchParams,
}: {
  searchParams: WorkspaceQuery;
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (
    !['fragen', 'messlaeufe', 'auswertung', 'einstellungen', 'methodik', 'kosten'].includes(section)
  )
    notFound();
  return <WorkspacePage section={section} searchParams={searchParams} />;
}
