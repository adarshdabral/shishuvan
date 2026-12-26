'use client';
import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api } from './api';

export type User = { _id: string; name: string; email: string; role: 'customer' | 'admin'; phone?: string; addresses?: any[] };

type AuthCtx = {
  user: User | null;
  loading: boolean;
  refresh: () => Promise<User | null>;
  setSessionUser: (user: User | null) => void;
  logout: () => Promise<void>;
};

const Ctx = createContext<AuthCtx>({
  user: null,
  loading: true,
  refresh: async () => null,
  setSessionUser: () => {},
  logout: async () => {},
});

// Non-sensitive cookie set by the backend alongside HttpOnly auth cookies.
// Avoids firing /auth/me and /auth/refresh (and their 401s) on every anonymous visit.
function hasSessionHint() {
  return typeof document !== 'undefined'
    && document.cookie.split('; ').includes('shishuvan_session=1');
}

function clearSessionHint() {
  if (typeof document === 'undefined') return;
  // Clear with the same path used by the backend; domain-less cookie.
  // Try both variants so production (Secure) and local dev are both covered.
  const base = 'shishuvan_session=; Max-Age=0; path=/; SameSite=Lax';
  document.cookie = base;
  if (window.location.protocol === 'https:') {
    document.cookie = `${base}; Secure`;
  }
}

export function defaultRouteForRole(role?: string | null) {
  return role === 'admin' ? '/admin' : '/shop';
}

export function resolvePostAuthDestination(nextParam: string | null | undefined, role?: string | null) {
  const fallback = defaultRouteForRole(role);
  if (!nextParam) return fallback;
  // Only allow same-origin relative paths.
  if (!nextParam.startsWith('/') || nextParam.startsWith('//')) return fallback;
  if (nextParam === '/login' || nextParam === '/register') return fallback;
  const nextPath = nextParam.split(/[?#]/, 1)[0];
  const isAdminRoute = nextPath === '/admin' || nextPath.startsWith('/admin/');
  if (role === 'admin') return isAdminRoute ? nextParam : fallback;
  if (isAdminRoute) return fallback;
  return nextParam;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const setSessionUser = useCallback((nextUser: User | null) => {
    setUser(nextUser);
    setLoading(false);
    if (!nextUser) clearSessionHint();
  }, []);

  const refresh = useCallback(async (): Promise<User | null> => {
    if (!hasSessionHint()) {
      setUser(null);
      setLoading(false);
      return null;
    }
    try {
      // api() performs a single-flight 401 refresh + retry for /auth/me.
      const data = await api('/auth/me');
      const nextUser = (data?.user as User) || null;
      setUser(nextUser);
      if (!nextUser) clearSessionHint();
      return nextUser;
    } catch {
      // Session is no longer valid (expired/revoked refresh token, etc.).
      clearSessionHint();
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const logout = async () => {
    try { await api('/auth/logout', { method: 'POST' }); } catch {}
    clearSessionHint();
    setUser(null);
    window.location.href = '/';
  };

  return <Ctx.Provider value={{ user, loading, refresh, setSessionUser, logout }}>{children}</Ctx.Provider>;
}

export function useAuth() { return useContext(Ctx); }
