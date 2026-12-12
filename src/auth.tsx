import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, getToken, setToken } from "./api";

export type Role = "admin" | "instructor" | "learner";
export type User = { id: string; email: string; name: string; role: Role };

type AuthCtx = {
  user: User | null;
  ready: boolean;
  login: (email: string, password: string, portal?: "main" | "admin", captcha?: string | null) => Promise<User>;
  signup: (name: string, email: string, password: string, captcha?: string | null) => Promise<User>;
  logout: () => Promise<void>;
};

const Ctx = createContext<AuthCtx>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!getToken()) return setReady(true);
    api<{ user: User }>("/api/auth/me")
      .then((r) => setUser(r.user))
      .catch(() => setToken(null))
      .finally(() => setReady(true));
  }, []);

  const login = async (email: string, password: string, portal: "main" | "admin" = "main", captcha?: string | null) => {
    const r = await api<{ token: string; user: User }>("/api/auth/login", { body: { email, password, portal, captcha } });
    setToken(r.token);
    setUser(r.user);
    return r.user;
  };
  const signup = async (name: string, email: string, password: string, captcha?: string | null) => {
    const r = await api<{ token: string; user: User }>("/api/auth/signup", { body: { name, email, password, captcha } });
    setToken(r.token);
    setUser(r.user);
    return r.user;
  };
  const logout = async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    setToken(null);
    setUser(null);
  };
  return <Ctx.Provider value={{ user, ready, login, signup, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
export const isStaff = (u: User | null) => u?.role === "admin" || u?.role === "instructor";
