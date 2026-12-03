import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "./secure";

// In-app updates for the direct-download build. Release builds are signed for the Tauri updater and
// check GitHub Releases' latest.json; the update installs silently and the app restarts.
// Microsoft Store builds don't include the updater (the Store updates them).

type Phase = "idle" | "checking" | "available" | "downloading" | "ready" | "uptodate" | "error" | "unsupported";

interface UpdateState {
  phase: Phase;
  version?: string;
  notes?: string;
  progress: number; // 0..100
  error?: string;
  lastChecked?: Date;
  check: (manual?: boolean) => Promise<void>;
  install: () => Promise<void>;
  dismiss: () => void;
  dismissed: boolean;
}

const Ctx = createContext<UpdateState | null>(null);
const SIX_HOURS = 6 * 60 * 60 * 1000;

type Pending = { version: string; body?: string; downloadAndInstall: (cb: (e: { event: string; data?: { contentLength?: number; chunkLength?: number } }) => void) => Promise<void> };

export function UpdateProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [version, setVersion] = useState<string>();
  const [notes, setNotes] = useState<string>();
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string>();
  const [lastChecked, setLastChecked] = useState<Date>();
  const [dismissed, setDismissed] = useState(false);
  const pending = useRef<Pending | null>(null);
  const enabled = useRef<boolean | null>(null);

  const check = useCallback(async (manual = false) => {
    if (!isTauri) { setPhase("unsupported"); return; }
    if (enabled.current === null) {
      enabled.current = await invoke<boolean>("updates_enabled").catch(() => false);
    }
    if (!enabled.current) { setPhase("unsupported"); return; }
    if (pending.current) { setPhase("available"); return; }
    setPhase("checking");
    setError(undefined);
    try {
      const { check: checkForUpdate } = await import("@tauri-apps/plugin-updater");
      const u = (await checkForUpdate()) as unknown as Pending | null;
      setLastChecked(new Date());
      if (u) {
        pending.current = u;
        setVersion(u.version);
        setNotes(u.body);
        setPhase("available");
        if (manual) setDismissed(false);
      } else {
        setPhase("uptodate");
      }
    } catch (e) {
      setLastChecked(new Date());
      setError(e instanceof Error ? e.message : String(e));
      setPhase(manual ? "error" : "idle");
    }
  }, []);

  const install = useCallback(async () => {
    const u = pending.current;
    if (!u) return;
    setPhase("downloading");
    setProgress(0);
    let total = 0;
    let got = 0;
    try {
      await u.downloadAndInstall((e) => {
        if (e.event === "Started") total = e.data?.contentLength ?? 0;
        if (e.event === "Progress") {
          got += e.data?.chunkLength ?? 0;
          if (total) setProgress(Math.min(100, Math.round((got / total) * 100)));
        }
        if (e.event === "Finished") setProgress(100);
      });
      setPhase("ready");
      const { relaunch } = await import("@tauri-apps/plugin-process");
      await relaunch();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("error");
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(() => void check(), 8000);
    const every = setInterval(() => void check(), SIX_HOURS);
    return () => { clearTimeout(first); clearInterval(every); };
  }, [check]);

  return (
    <Ctx.Provider value={{ phase, version, notes, progress, error, lastChecked, check, install, dismiss: () => setDismissed(true), dismissed }}>
      {children}
    </Ctx.Provider>
  );
}

export function useUpdates(): UpdateState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useUpdates outside UpdateProvider");
  return v;
}
