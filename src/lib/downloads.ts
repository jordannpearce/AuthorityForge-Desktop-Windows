// Where downloads go. The Windows app writes the file itself (WebView2's own download bar was
// unreliable for some users and hid where files went), into the user's chosen folder.
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "./secure";

const KEY = "af.downloads";

export interface DownloadPrefs { dir: string; ask: boolean }

export function downloadPrefs(): DownloadPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<DownloadPrefs>;
    return { dir: typeof v.dir === "string" ? v.dir : "", ask: !!v.ask };
  } catch {
    return { dir: "", ask: false };
  }
}

export function setDownloadPrefs(p: DownloadPrefs) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode */ }
}

/** The folder downloads go to when none is chosen (Windows Downloads). */
export async function defaultDownloadDir(): Promise<string> {
  if (!isTauri) return "";
  return (await invoke<string | null>("default_download_dir").catch(() => null)) ?? "";
}

/** Lets the user pick a folder; null when cancelled. */
export async function pickFolder(start?: string): Promise<string | null> {
  if (!isTauri) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const r = await open({ directory: true, multiple: false, defaultPath: start || undefined, title: "Where should downloads go?" });
  return typeof r === "string" ? r : null;
}

export async function showInFolder(path: string) {
  if (!isTauri) return;
  const { revealItemInDir } = await import("@tauri-apps/plugin-opener");
  await revealItemInDir(path);
}

function browserSave(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const join = (dir: string, name: string) => (dir ? dir.replace(/[\\/]+$/, "") + "\\" + name : name);

/** Saves the file; returns the saved path (null if cancelled or saved by the browser). */
export async function saveDownload(blob: Blob, name: string): Promise<string | null> {
  if (!isTauri) {
    browserSave(blob, name);
    return null;
  }
  const prefs = downloadPrefs();
  const headers: Record<string, string> = { "x-name": encodeURIComponent(name) };
  if (prefs.ask) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const dir = prefs.dir || (await defaultDownloadDir());
    const p = await save({ defaultPath: join(dir, name), title: "Save as" });
    if (!p) return null;
    headers["x-path"] = encodeURIComponent(p);
  } else if (prefs.dir) {
    headers["x-dir"] = encodeURIComponent(prefs.dir);
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const path = await invoke<string>("save_download", bytes, { headers });
  window.dispatchEvent(new CustomEvent("af:saved", { detail: path }));
  return path;
}
