'use client';
import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { AuthFrame } from '@/components/AuthFrame';
import { Icon } from '@/components/ui';

export default function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [devLink, setDevLink] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg(''); setBusy(true);
    try {
      const res = await api('/auth/forgot-password', { method: 'POST', json: { identifier } });
      setMsg(res.message);
      if (res.devResetToken) setDevLink(`/reset-password?token=${encodeURIComponent(res.devResetToken)}`);
    } catch (error: any) { setErr(error.message || 'Could not process request'); }
    finally { setBusy(false); }
  };

  return (
    <AuthFrame eyebrow="Account recovery" title="Reset your password" lead="Enter your registered email or username and we’ll issue a secure single-use reset link."
      footer={<p className="muted"><Link href="/login" className="textlink">← Back to sign in</Link></p>}>
      {msg && <div className="notice notice--success" style={{ marginTop: 18 }}>{msg}</div>}
      {err && <div className="notice notice--error" style={{ marginTop: 18 }}>{err}</div>}
      {devLink && (
        <div className="notice notice--warning" style={{ marginTop: 12, flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
          <strong>Local development reset link</strong>
          <Link href={devLink} className="textlink">Continue to reset password →</Link>
        </div>
      )}
      <form onSubmit={submit} className="form-grid" style={{ marginTop: 26 }}>
        <div><label className="label" htmlFor="fp-id">Email or username</label><input id="fp-id" className="input" value={identifier} onChange={e => setIdentifier(e.target.value)} required /></div>
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Sending…' : <>Send reset link <Icon name="arrow" size={17} className="arr" /></>}</button>
      </form>
    </AuthFrame>
  );
}
