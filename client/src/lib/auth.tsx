import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import type { Role, User } from './types';

type LoginResult = { done: true } | { done: false; mfaTicket: string };

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string, remember: boolean) => Promise<LoginResult>;
  verifyMfa: (ticket: string, code: string) => Promise<void>;
  logout: (allDevices?: boolean) => Promise<void>;
  refresh: () => Promise<void>;
  setUser: (u: User) => void;
  hasRole: (...roles: Role[]) => boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // העוגייה HttpOnly ולא נגישה ל-JS, ולכן בודקים מול השרת אם יש סשן
  const refresh = useCallback(async () => {
    try {
      const r = await api.get<{ user: User }>('/auth/me');
      setUser(r.user);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  const login = async (email: string, password: string, remember: boolean): Promise<LoginResult> => {
    const r = await api.post<{ user?: User; mfa_required?: boolean; mfa_ticket?: string }>('/auth/login', { email, password, remember });
    if (r.mfa_required && r.mfa_ticket) return { done: false, mfaTicket: r.mfa_ticket };
    setUser(r.user!);
    return { done: true };
  };

  const verifyMfa = async (ticket: string, code: string) => {
    const r = await api.post<{ user: User }>('/auth/mfa/verify', { mfa_ticket: ticket, code });
    setUser(r.user);
  };

  const logout = async (allDevices = false) => {
    try {
      await api.post(allDevices ? '/auth/logout-all' : '/auth/logout');
    } finally {
      setUser(null);
    }
  };

  const hasRole = (...roles: Role[]) => !!user && roles.includes(user.role);

  return <AuthContext.Provider value={{ user, loading, login, verifyMfa, logout, refresh, setUser, hasRole }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
