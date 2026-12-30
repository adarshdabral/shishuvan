'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { AuthFrame } from '@/components/AuthFrame';
import { Icon } from '@/components/ui';

function ResetForm() {
  const search = useSearchParams();
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg('');
    if (password !== confirm) { setErr('Passwords do not match'); return; }
    setBusy(true);
    try {
      const res = await api('/auth/reset-password', {
        method: 'POST', json: { token: search.get('token') || '', password },
      });
      setMsg(res.message);
      setTimeout(() => router.push('/login'), 1500);
    } catch (error: any) { setErr(error.message || 'Could not reset password'); }
    finally { setBusy(false); }
  };

  return (
    <AuthFrame eyebrow="Account recovery" title="Choose a new password" lead="Use at least 8 characters. This link works once and expires after 30 minutes."
      footer={<p className="muted"><Link href="/login" className="textlink">← Back to sign in</Link></p>}>
      {msg && <div className="notice notice--success" style={{ marginTop: 18 }}>{msg}</div>}
      {err && <div className="notice notice--error" style={{ marginTop: 18 }}>{err}</div>}
      <form onSubmit={submit} className="form-grid" style={{ marginTop: 26 }}>
        <div><label className="label" htmlFor="rp-pw">New password</label><input id="rp-pw" className="input" type="password" minLength={8} value={password} onChange={e => setPassword(e.target.value)} required /></div>
        <div><label className="label" htmlFor="rp-cf">Confirm password</label><input id="rp-cf" className="input" type="password" minLength={8} value={confirm} onChange={e => setConfirm(e.target.value)} required /></div>
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Updating…' : <>Update password <Icon name="check" size={17} /></>}</button>
      </form>
    </AuthFrame>
  );
}

export default function ResetPasswordPage() {
  return <Suspense fallback={null}><ResetForm /></Suspense>;
}
