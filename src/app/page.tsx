import { WorkspacePage, type WorkspaceQuery } from '@/components/workspace-page';
export default function Page({ searchParams }: { searchParams: WorkspaceQuery }) {
  return <WorkspacePage section="dashboard" searchParams={searchParams} />;
}
