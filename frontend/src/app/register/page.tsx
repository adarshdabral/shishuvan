'use client';
import { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth, resolvePostAuthDestination } from '@/lib/auth';
import { mergeGuestCartIntoAccount } from '@/lib/guestCart.mjs';
import { AuthFrame } from '@/components/AuthFrame';
import { Icon, LoadingState } from '@/components/ui';

function RegisterForm() {
  const router = useRouter();
  const search = useSearchParams();
  const nextParam = search.get('next');
  const { refresh, setSessionUser } = useAuth();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await api<{ user?: any }>('/auth/register', { method: 'POST', json: form });
      const user = data?.user || (await refresh());
      if (user) {
        setSessionUser(user);
        await mergeGuestCartIntoAccount(api);
      }
      const destination = resolvePostAuthDestination(nextParam, user?.role);
      router.replace(destination);
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame
      eyebrow="Join ShishuVan"
      title="Create your account"
      lead="Create an account to start shopping for your little one."
      footer={
        <p className="muted" style={{ fontSize: '.92rem' }}>
          Already have an account? <Link href={nextParam ? `/login?next=${encodeURIComponent(nextParam)}` : '/login'} className="textlink">Log in</Link>
        </p>
      }
    >
      {error && <div className="notice notice--error" style={{ marginTop: 18 }}>{error}</div>}
      <form onSubmit={onSubmit} className="form-grid" style={{ marginTop: 26 }}>
        <div>
          <label className="label" htmlFor="reg-name">Full name</label>
          <input id="reg-name" className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required autoComplete="name" />
        </div>
        <div>
          <label className="label" htmlFor="reg-email">Email</label>
          <input id="reg-email" className="input" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} required autoComplete="email" />
        </div>
        <div>
          <label className="label" htmlFor="reg-phone">Mobile number (optional)</label>
          <input id="reg-phone" className="input" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} autoComplete="tel" />
        </div>
        <div>
          <label className="label" htmlFor="reg-pw">Password</label>
          <input id="reg-pw" className="input" type="password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} required minLength={8} placeholder="At least 8 characters" autoComplete="new-password" />
        </div>
        <button type="submit" className="btn btn-primary btn-block" style={{ marginTop: 6 }} disabled={loading}>
          {loading ? <><span className="spinner" /> Creating account…</> : <>Create account <Icon name="arrow" size={18} className="arr" /></>}
        </button>
      </form>
    </AuthFrame>
  );
}

export default function RegisterPage() {
  return <Suspense fallback={<LoadingState label="Loading…" />}><RegisterForm /></Suspense>;
}
