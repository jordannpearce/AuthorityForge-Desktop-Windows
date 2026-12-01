import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, loadToken, setToken, setUnauthorizedHandler } from "./api";
import type { User } from "./types";

interface Session {
  user: User | null;
  canScan: boolean;
  ready: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [canScan, setCanScan] = useState(false);
  const [ready, setReady] = useState(false);

  const signOut = useCallback(async () => {
    await setToken(null);
    setUser(null);
    setCanScan(false);
  }, []);

  const refresh = useCallback(async () => {
    const me = await api.me();
    setUser(me.user);
    setCanScan(me.canScan);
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

  return <Ctx.Provider value={{ user, canScan, ready, signIn, signOut, refresh }}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}
