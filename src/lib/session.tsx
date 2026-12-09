import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, loadToken, setToken, setUnauthorizedHandler } from "./api";
import type { AppConfig, Cap, Caps, Plan, User } from "./types";

interface Session {
  user: User | null;
  plan: Plan | null;
  caps: Caps;
  config: AppConfig | null;
  ready: boolean;
  can: (c: Cap) => boolean;
  isAdmin: boolean;
  /** View-only staff account: sees every brand and the customer list, changes nothing. */
  isStaff: boolean;
  /** Admins and staff can open every brand. */
  seesAll: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  replaceToken: (t: string) => Promise<void>;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [caps, setCaps] = useState<Caps>({});
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [ready, setReady] = useState(false);

  const signOut = useCallback(async () => {
    await setToken(null);
    setUser(null);
    setPlan(null);
    setCaps({});
    setConfig(null);
  }, []);

  const refresh = useCallback(async () => {
    const [me, cfg] = await Promise.all([api.me(), api.config()]);
    setUser(me.user);
    setPlan(me.plan);
    setCaps(me.caps ?? {});
    setConfig(cfg);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void signOut());
    (async () => {
      try {
        if (await loadToken()) await refresh();
      } catch {
        await setToken(null);
      } finally {
        setReady(true);
      }
    })();
  }, [refresh, signOut]);

  const signIn = useCallback(async (email: string, password: string) => {
    const res = await api.login(email, password);
    await setToken(res.token);
    await refresh();
  }, [refresh]);

  const replaceToken = useCallback(async (t: string) => { await setToken(t); }, []);

  const isAdmin = user?.role === "admin";
  const isStaff = user?.role === "staff";
  const seesAll = isAdmin || isStaff;
  const can = useCallback((c: Cap) => isAdmin || !!caps[c], [caps, isAdmin]);

  return (
    <Ctx.Provider value={{ user, plan, caps, config, ready, can, isAdmin, isStaff, seesAll, signIn, signOut, refresh, replaceToken }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}
