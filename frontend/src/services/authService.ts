/** Authentication and profile — REST /api/v1/auth, /users/me */
import type { RankingWeights, User } from '../types';
import { dataChanged, get, patch, post, setToken } from './api';
import { toUser } from './mappers';

/* eslint-disable @typescript-eslint/no-explicit-any */

export async function login(email: string, password: string): Promise<User> {
  const r = await post<any>('/auth/login', { email, password });
  setToken(r.accessToken);
  return toUser(r.user);
}

export async function register(email: string, password: string, displayName: string, roleTitle?: string): Promise<User> {
  const r = await post<any>('/auth/register', { email, password, displayName, roleTitle: roleTitle || undefined });
  setToken(r.accessToken);
  return toUser(r.user);
}

export async function me(): Promise<User> {
  return toUser(await get('/auth/me'));
}

export function logout(): void {
  setToken(null);
}

export async function updateProfile(body: { displayName?: string; roleTitle?: string }): Promise<User> {
  const u = toUser(await patch('/users/me', body));
  dataChanged();
  return u;
}

// ─── Engine settings — /api/v1/settings ──────────────────────────────────────
export interface EngineSettings {
  weights: RankingWeights;
  thresholds: Record<string, number>;
  embeddingModel: string;
  embeddingDimensions: number;
  candidatePool: number;
}

export function getSettings(): Promise<EngineSettings> {
  return get('/settings');
}

export async function updateSettings(body: { weights?: RankingWeights; thresholds?: Record<string, number> }): Promise<EngineSettings> {
  const s = await patch<EngineSettings>('/settings', body);
  dataChanged();
  return s;
}
