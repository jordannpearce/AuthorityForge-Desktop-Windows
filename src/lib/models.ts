import type { AppConfig, PublicModel } from "./types";
import { WRITER_LABEL } from "../pages/brand/Writer";

/** Writer dropdown options: the admin's writing models when sent, else the connected writers. */
export function writerOptions(config: AppConfig | null | undefined): { value: string; label: string }[] {
  const wm = config?.writerModels ?? [];
  if (wm.length) return [{ value: "", label: wm.length > 1 && !/\(default\)$/.test(wm[0].label) ? `Default · ${wm[0].label}` : wm[0].label }, ...(wm.length > 1 ? wm.slice(1).map((m) => ({ value: m.id, label: m.label })) : [])];
  const writers = Object.entries(config?.writers ?? {}).filter(([, on]) => on).map(([k]) => k);
  return [{ value: "", label: writers.length > 1 ? "Auto" : WRITER_LABEL[writers[0]] ?? "—" }, ...writers.map((w) => ({ value: w, label: WRITER_LABEL[w] ?? w }))];
}

/** The allowed models for one engine (e.g. the video models for "AI video"). */
export function modelsFor(list: PublicModel[] | undefined, engine?: string): PublicModel[] {
  return (list ?? []).filter((m) => !engine || m.engine === engine);
}

/** Model dropdown options (empty when there's nothing to choose between). */
export function modelOptions(list: PublicModel[]): { value: string; label: string }[] {
  return list.length > 1 ? list.map((m) => ({ value: m.id, label: m.label })) : [];
}
