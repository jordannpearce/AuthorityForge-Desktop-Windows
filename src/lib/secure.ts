// Session token storage.
// In the Windows app the token lives in Windows Credential Manager (via the
// Rust side). In a plain browser during development it falls back to
// sessionStorage so `npm run dev` still works.
import { invoke } from "@tauri-apps/api/core";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const KEY = "af.session";

export const secureStore = {
  async get(): Promise<string | null> {
    if (isTauri) {
      try {
        return (await invoke<string | null>("session_get")) ?? null;
      } catch {
        return null;
      }
    }
    return sessionStorage.getItem(KEY);
  },
  async set(token: string): Promise<void> {
    if (isTauri) {
      await invoke("session_set", { token });
      return;
    }
    sessionStorage.setItem(KEY, token);
  },
  async clear(): Promise<void> {
    if (isTauri) {
      try {
        await invoke("session_clear");
      } catch {
        /* already gone */
      }
      return;
    }
    sessionStorage.removeItem(KEY);
  },
};

export async function openExternal(url: string) {
  if (isTauri) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  } else {
    window.open(url, "_blank", "noopener");
  }
}

export async function appVersion(): Promise<string> {
  if (!isTauri) return "web-dev";
  const { getVersion } = await import("@tauri-apps/api/app");
  return getVersion();
}
