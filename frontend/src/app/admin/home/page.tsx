'use client';

import { AdminShell } from '@/components/AdminShell';
import HomepageEditor from '@/components/admin/HomepageEditor';

export default function AdminHomePage() {
  return (
    <AdminShell title="Homepage Editor">
      <HomepageEditor />
    </AdminShell>
  );
}
