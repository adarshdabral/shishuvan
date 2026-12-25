'use client';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';

export function ShopGateButton({ children, className = 'btn btn-primary', next = '/shop' }: { children: React.ReactNode; className?: string; next?: string }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  return (
    <button
      className={className}
      onClick={() => {
        if (loading) return;
        router.push(user ? next : `/login?next=${encodeURIComponent(next)}`);
      }}
    >
      {children}
    </button>
  );
}
