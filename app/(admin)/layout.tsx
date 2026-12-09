import { requireAdmin } from '@/lib/auth';
import { WorkspaceProvider } from '@/components/Workspace';
import { Sidebar } from '@/components/Sidebar';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await requireAdmin();
  return (
    <WorkspaceProvider>
      <div className="app">
        <Sidebar email={me.email || ''} />
        <main>{children}</main>
      </div>
    </WorkspaceProvider>
  );
}
