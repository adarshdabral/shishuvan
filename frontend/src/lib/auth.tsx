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

// Non-sensitive cookie set by the backend alongside HttpOnly auth cookies.
// Avoids firing /auth/me and /auth/refresh (and their 401s) on every anonymous visit.
function hasSessionHint() {
  return typeof document !== 'undefined'
    && document.cookie.split('; ').includes('shishuvan_session=1');
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!hasSessionHint()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      // api() performs a single-flight 401 refresh + retry for /auth/me.
      const data = await api('/auth/me');
      setUser(data.user);
    } catch {
      setUser(null);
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
