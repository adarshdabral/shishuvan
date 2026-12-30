'use client';
import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { api, formatINR } from '@/lib/api';
import { EmptyState, Icon, StatusBadge } from '@/components/ui';

const emptyForm = { name: '', email: '', username: '', password: '', role: 'customer' };

export default function AdminUsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [form, setForm] = useState<any>(emptyForm);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = async () => {
    const r = await api(`/admin/users?q=${encodeURIComponent(q)}`);
    setUsers(r.users || []);
  };
  useEffect(() => { load().catch((e: any) => setErr(e.message)); }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg('');
    try {
      await api('/admin/users', { method: 'POST', json: form });
      setMsg(`Created ${form.role} account.`); setForm(emptyForm); load();
    } catch (error: any) { setErr(error.message); }
  };
  const update = async (u: any, patch: any) => {
    setErr(''); setMsg('');
    try {
      await api(`/admin/users/${u._id}`, { method: 'PUT', json: patch });
      setMsg('Account updated.'); load();
    } catch (error: any) { setErr(error.message); }
  };

  return (
    <AdminShell title="Users & Access">
      {msg && <p className="notice notice--success">{msg}</p>}
      {err && <p className="notice notice--error">{err}</p>}

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">Access control</p><h2 style={{ marginTop: 6 }}>Create staff or customer account</h2></div><Icon name="users" size={20} /></div>
        <form onSubmit={create} className="form-grid cols-3">
          <div><label className="label" htmlFor="au-name">Name</label><input id="au-name" className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required /></div>
          <div><label className="label" htmlFor="au-email">Email</label><input id="au-email" type="email" className="input" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} required /></div>
          <div><label className="label" htmlFor="au-role">Role</label><select id="au-role" className="select" value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}><option value="customer">Customer</option><option value="admin">Administrator</option></select></div>
          <div><label className="label" htmlFor="au-user">Username (optional)</label><input id="au-user" className="input" value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} /></div>
          <div><label className="label" htmlFor="au-pw">Password (min 8)</label><input id="au-pw" type="password" minLength={8} className="input" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} required /></div>
          <div style={{ display: 'flex', alignItems: 'end' }}><button className="btn btn-primary" type="submit">Create account</button></div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">Directory</p><h2 style={{ marginTop: 6 }}>Accounts ({users.length})</h2></div></div>
        <div className="admin-toolbar" style={{ marginBottom: 16 }}>
          <input className="input" placeholder="Search name/email/username" aria-label="Search accounts" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') load(); }} />
          <button className="btn btn-primary" onClick={load}>Search</button>
        </div>
        {users.length === 0 ? <EmptyState icon="users" title="No accounts found" /> : (
          <div className="table-scroll"><table className="admin-table">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Orders</th><th>Spend</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>{users.map((u: any) => (
              <tr key={u._id}>
                <td style={{ fontWeight: 700 }}>{u.name}</td>
                <td className="muted">{u.email}</td>
                <td><select className="select" aria-label={`Role for ${u.email}`} value={u.role} onChange={e => update(u, { role: e.target.value })}><option value="customer">Customer</option><option value="admin">Admin</option></select></td>
                <td>{u.orders || 0}</td>
                <td>{formatINR(u.spend || 0)}</td>
                <td><StatusBadge value={u.isActive ? 'active' : 'inactive'} /></td>
                <td><div className="inline-actions">
                  <button type="button" onClick={() => update(u, { isActive: !u.isActive })}>{u.isActive ? 'Deactivate' : 'Activate'}</button>
                  <button type="button" onClick={async () => {
                    const pw = prompt(`Set a new temporary password for ${u.email} (at least 8 characters). Active sessions will be revoked.`);
                    if (!pw) return;
                    setErr(''); setMsg('');
                    try {
                      const res = await api(`/admin/users/${u._id}/reset-password`, { method: 'POST', json: { newPassword: pw } });
                      setMsg(res.message || 'Password reset.');
                    } catch (error: any) { setErr(error.message); }
                  }}>Reset password</button>
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </AdminShell>
  );
}
