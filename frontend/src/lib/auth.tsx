'use client';
import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api } from './api';

export type User = { _id: string; name: string; email: string; role: 'customer' | 'admin'; phone?: string; addresses?: any[] };

type AuthCtx = {
  user: User | null;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
};

const Ctx = createContext<AuthCtx>({ user: null, loading: true, refresh: async () => {}, logout: async () => {} });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await api('/auth/me');
      setUser(data.user);
    } catch {
      // try refresh
      try {
        const data = await api('/auth/refresh', { method: 'POST' });
        setUser(data.user);
      } catch {
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const logout = async () => {
    try { await api('/auth/logout', { method: 'POST' }); } catch {}
    setUser(null);
    window.location.href = '/';
  };

  return <Ctx.Provider value={{ user, loading, refresh, logout }}>{children}</Ctx.Provider>;
}

export function useAuth() { return useContext(Ctx); }
