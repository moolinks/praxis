import { Sidebar } from '@/components/shell/sidebar';
import { loadSidebar } from '@/lib/sidebar';

export const dynamic = 'force-dynamic';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  // First paint comes from the server; the sidebar refreshes itself on every
  // client navigation (see components/shell/sidebar.tsx).
  const data = loadSidebar();

  return (
    <div className="shell">
      <Sidebar initial={data} />
      <main className="shell-main">{children}</main>
    </div>
  );
}