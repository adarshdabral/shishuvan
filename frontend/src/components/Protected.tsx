'use client';
import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { LoadingState } from './ui';

export function Protected({ children, role }: { children: React.ReactNode; role?: 'customer' | 'admin' }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace(`/login?next=${encodeURIComponent(pathname || '/shop')}`);
      return;
    }
    if (role && user.role !== role) {
      router.replace(user.role === 'admin' ? '/admin' : '/shop');
    }
  }, [user, loading, router, pathname, role]);

  if (loading) return <LoadingState label="Checking your session…" />;
  if (!user) return null;
  if (role && user.role !== role) return null;
  return <>{children}</>;
}
