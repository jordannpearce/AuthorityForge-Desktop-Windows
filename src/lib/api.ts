import type {
  Brand, BrandDraft, BusinessMatch, Dashboard, Module, PlanPrice, Scan, User,
} from "./types";
import { secureStore } from "./secure";

const DEFAULT_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? "https://api.authorityforge.org";
const URL_KEY = "af.apiUrl";

export function apiUrl(): string {
  try {
    return localStorage.getItem(URL_KEY) || DEFAULT_URL;
  } catch {
    return DEFAULT_URL;
  }
}

export function setApiUrl(url: string | null) {
  if (url && url.trim()) localStorage.setItem(URL_KEY, url.trim().replace(/\/+$/, ""));
  else localStorage.removeItem(URL_KEY);
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

export async function loadToken(): Promise<string | null> {
  token = await secureStore.get();
  return token;
}

export async function setToken(t: string | null) {
  token = t;
  if (t) await secureStore.set(t);
  else await secureStore.clear();
}

export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(apiUrl() + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Can't reach AuthorityForge. Check your internet connection.");
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) {
    if (res.status === 401 && path !== "/v1/auth/login") onUnauthorized?.();
    const msg = (data as { error?: string } | null)?.error ?? `Request failed (${res.status}).`;
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>("POST", "/v1/auth/login", { email, password }),
  me: () => request<{ user: User; canScan: boolean }>("GET", "/v1/me"),
  changePassword: (current: string, next: string) =>
    request<{ ok: boolean }>("POST", "/v1/me/password", { current, next }),
  plans: () => request<PlanPrice[]>("GET", "/v1/plans"),
  dashboard: () => request<Dashboard>("GET", "/v1/dashboard"),

  lookup: (q: string) => request<BusinessMatch[]>("GET", `/v1/lookup?q=${encodeURIComponent(q)}`),
  brands: (all = false) => request<Brand[]>("GET", `/v1/brands${all ? "?all=1" : ""}`),
  brand: (id: string) => request<Brand>("GET", `/v1/brands/${id}`),
  createBrand: (b: Partial<BrandDraft> & { ownerId?: string }) => request<Brand>("POST", "/v1/brands", b),
  updateBrand: (id: string, b: Partial<BrandDraft>) => request<Brand>("PATCH", `/v1/brands/${id}`, b),
  deleteBrand: (id: string) => request<{ ok: boolean }>("DELETE", `/v1/brands/${id}`),

  brandScans: (id: string, limit = 20) => request<Scan[]>("GET", `/v1/brands/${id}/scans?limit=${limit}`),
  startScan: (id: string, modules: Module[]) => request<Scan>("POST", `/v1/brands/${id}/scans`, { modules }),
  scan: (id: string) => request<Scan>("GET", `/v1/scans/${id}`),

  users: () => request<User[]>("GET", "/v1/admin/users"),
  createUser: (u: Partial<User> & { password?: string }) =>
    request<{ user: User; temporaryPassword?: string }>("POST", "/v1/admin/users", u),
  updateUser: (id: string, u: Partial<User> & { password?: string }) =>
    request<User>("PATCH", `/v1/admin/users/${id}`, u),
  updatePlan: (p: PlanPrice) => request<PlanPrice>("PUT", `/v1/admin/plans/${p.plan}`, p),
};
