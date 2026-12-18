import { notFound } from 'next/navigation';
import { protectPage } from '@/lib/auth';
import { profileMenu } from '@/lib/store';
import { profileKey } from '@/lib/profile';
import { Observatory } from './observatory';

export type WorkspaceQuery = Promise<{ profile?: string | string[] }>;
export async function WorkspacePage({
  section,
  searchParams,
}: {
  section: string;
  searchParams: WorkspaceQuery;
}) {
  const user = await protectPage();
  const selected = profileKey.safeParse((await searchParams).profile ?? 'main');
  if (!selected.success) notFound();
  const profiles = await profileMenu(selected.data);
  if (selected.data !== 'main' && !profiles.some((p) => p.id === selected.data)) notFound();
  return (
    <Observatory
      key={selected.data + ':' + section}
      section={section}
      profileId={selected.data}
      profiles={profiles}
      member={user}
    />
  );
}
