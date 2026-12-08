import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { api, loadToken, saveToken, setUnauthorizedHandler, User } from "@/src/api";
import { persister, queryClient } from "@/src/query-client";

type AuthState = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, company: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<User>;
};

const Ctx = createContext<AuthState | null>(null);

type TokenOut = { access_token: string; user: User };

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(async () => {
    await saveToken(null);
    queryClient.clear();
    await persister.removeClient();
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      logout();
    });
    (async () => {
      const t = await loadToken();
      if (t) {
        try {
          setUser(await api<User>("/auth/me"));
        } catch {
          await saveToken(null);
        }
      }
      setLoading(false);
    })();
  }, [logout]);

  const login = useCallback(async (email: string, password: string) => {
    const r = await api<TokenOut>("/auth/login", { method: "POST", body: { email, password } });
    await saveToken(r.access_token);
    setUser(r.user);
  }, []);

  const register = useCallback(async (name: string, email: string, password: string, company: string) => {
    const r = await api<TokenOut>("/auth/register", { method: "POST", body: { name, email, password, company } });
    await saveToken(r.access_token);
    setUser(r.user);
  }, []);

  const refresh = useCallback(async () => {
    const u = await api<User>("/auth/me");
    setUser(u);
    return u;
  }, []);

  const value = useMemo(() => ({ user, loading, login, register, logout, refresh }), [user, loading, login, register, logout, refresh]);
  return <Ctx.Provider value={value}>{loading ? null : children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}
