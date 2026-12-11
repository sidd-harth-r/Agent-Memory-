/**
 * Central API client for the AgentMemory FastAPI backend.
 * - Base URL from VITE_API_BASE_URL (default http://127.0.0.1:8000/api/v1)
 * - Bearer token attached automatically; a 401 signs the user out
 * - Errors normalised to ApiError with the backend's message
 * - A tiny change bus lets pages refetch after any mutation
 */
import axios, { AxiosError } from 'axios';

export const API_BASE_URL: string =
  import.meta.env.VITE_API_BASE_URL || (import.meta.env.PROD ? '/api/v1' : 'http://127.0.0.1:8000/api/v1');

const TOKEN_KEY = 'am.token';

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable: the session lasts until reload */
  }
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(message: string, status: number, code: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const api = axios.create({ baseURL: API_BASE_URL, timeout: 60_000, headers: { 'Content-Type': 'application/json' } });

api.interceptors.request.use((config) => {
  const t = getToken();
  if (t) config.headers.Authorization = `Bearer ${t}`;
  return config;
});

const unauthorizedListeners = new Set<() => void>();
export function onUnauthorized(fn: () => void): () => void {
  unauthorizedListeners.add(fn);
  return () => unauthorizedListeners.delete(fn);
}

api.interceptors.response.use(
  (r) => r,
  (err: AxiosError<{ error?: { code: string; message: string; details?: unknown } }>) => {
    if (!err.response) {
      return Promise.reject(new ApiError('The AgentMemory API is not reachable. Is the backend running on ' + API_BASE_URL + '?', 0, 'network_error'));
    }
    const body = err.response.data?.error;
    if (err.response.status === 401 && getToken()) {
      setToken(null);
      unauthorizedListeners.forEach((l) => l());
    }
    let message = body?.message ?? `Request failed (${err.response.status}).`;
    if (body?.code === 'validation_error' && Array.isArray(body.details) && body.details.length) {
      message = (body.details as { field: string; message: string }[]).map((d) => `${d.field || 'request'}: ${d.message}`).join('; ');
    }
    return Promise.reject(new ApiError(message, err.response.status, body?.code ?? 'http_error', body?.details));
  },
);

// ─── change bus ──────────────────────────────────────────────────────────────
const changeListeners = new Set<() => void>();
export function onDataChanged(fn: () => void): () => void {
  changeListeners.add(fn);
  return () => changeListeners.delete(fn);
}
export function dataChanged(): void {
  changeListeners.forEach((l) => l());
}

export async function get<T>(url: string, params?: Record<string, unknown>): Promise<T> {
  return (await api.get<T>(url, { params, paramsSerializer: { indexes: null } })).data;
}
export async function post<T>(url: string, body?: unknown, params?: Record<string, unknown>): Promise<T> {
  return (await api.post<T>(url, body, { params })).data;
}
export async function patch<T>(url: string, body?: unknown): Promise<T> {
  return (await api.patch<T>(url, body)).data;
}
export async function del(url: string): Promise<void> {
  await api.delete(url);
}
