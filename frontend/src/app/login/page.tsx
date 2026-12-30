'use client';
import { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth, resolvePostAuthDestination } from '@/lib/auth';
import { mergeGuestCartIntoAccount } from '@/lib/guestCart.mjs';
import { AuthFrame } from '@/components/AuthFrame';
import { Icon, LoadingState, PasswordField } from '@/components/ui';

function LoginForm() {
  const router = useRouter();
  const search = useSearchParams();
  const nextParam = search.get('next');
  const { refresh, setSessionUser } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await api<{ user?: any }>('/auth/login', { method: 'POST', json: { identifier, password } });
      const user = data?.user || (await refresh());
      if (user) {
        setSessionUser(user);
        await mergeGuestCartIntoAccount(api);
      }
      const destination = resolvePostAuthDestination(nextParam, user?.role);
      router.replace(destination);
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame
      eyebrow="Welcome back"
      title="Log in to ShishuVan"
      lead="Sign in to shop babycare essentials for your little one."
      footer={
        <>
          <p className="muted" style={{ fontSize: '.92rem' }}>
            New here? <Link href={nextParam ? `/register?next=${encodeURIComponent(nextParam)}` : '/register'} className="textlink">Create an account</Link>
          </p>
          <div className="auth-test-accounts">
            <p style={{ fontWeight: 700, color: 'var(--ink)', marginBottom: 6 }}>Development test accounts</p>
            <p>Admin: admin@shishuvanstore.com / Admin@12345</p>
            <p>Customer: customer@shishuvanstore.com / Customer@12345</p>
          </div>
        </>
      }
    >
      {error && <div className="notice notice--error" style={{ marginTop: 18 }}>{error}</div>}
      <form onSubmit={onSubmit} className="form-grid" style={{ marginTop: 26 }}>
        <div>
          <label className="label" htmlFor="login-id">Email or username</label>
          <input id="login-id" className="input" value={identifier} onChange={e => setIdentifier(e.target.value)} required placeholder="you@example.com" autoComplete="username" />
        </div>
        <PasswordField id="login-pw" label="Password" value={password} onChange={setPassword}
          placeholder="Your password" autoComplete="current-password" />
        <button type="submit" className="btn btn-primary btn-block" style={{ marginTop: 6 }} disabled={loading}>
          {loading ? <><span className="spinner" /> Signing in…</> : <>Sign in <Icon name="arrow" size={18} className="arr" /></>}
        </button>
        <p style={{ marginTop: 12, textAlign: 'right' }}><Link href="/forgot-password" className="textlink" style={{ fontSize: '.84rem' }}>Forgot password?</Link></p>
      </form>
    </AuthFrame>
  );
}

export default function LoginPage() {
  return <Suspense fallback={<LoadingState label="Loading…" />}><LoginForm /></Suspense>;
}
