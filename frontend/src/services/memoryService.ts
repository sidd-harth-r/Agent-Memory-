/** Memories: list/get/create(ingest)/update/delete/feedback/consolidate/conflicts — REST /api/v1/memories */
import type { IngestionResult, LifecycleEvent, Memory, MemoryInput, MemoryQuery, Paged } from '../types';
import { dataChanged, del, get, patch, post } from './api';
import { toEvent, toMemory } from './mappers';

/* eslint-disable @typescript-eslint/no-explicit-any */

export async function listMemories(q: MemoryQuery = {}): Promise<Paged<Memory>> {
  const r = await get<any>('/memories', {
    search: q.search || undefined,
    type: q.types?.length ? q.types : undefined,
    status: q.statuses?.length ? q.statuses : undefined,
    project: q.projectId ?? 'all',
    scope: q.scope ?? 'all',
    minImportance: q.minImportance || undefined,
    minConfidence: q.minConfidence || undefined,
    sortBy: q.sortBy ?? 'updatedAt',
    sortDir: q.sortDir ?? 'desc',
    page: q.page ?? 1,
    pageSize: q.pageSize ?? 10,
  });
  return { items: r.items.map(toMemory), total: r.total, page: r.page, pageSize: r.pageSize };
}

export async function getMemory(code: string): Promise<Memory> {
  return toMemory(await get(`/memories/${encodeURIComponent(code)}`));
}

export async function getMemoryEvents(code: string): Promise<LifecycleEvent[]> {
  return (await get<any[]>(`/memories/${encodeURIComponent(code)}/history`)).map(toEvent);
}

export async function createMemory(input: MemoryInput): Promise<IngestionResult> {
  const r = await post<any>('/memories', input);
  dataChanged();
  return { ...r, memory: r.memory ? toMemory(r.memory) : null };
}

export async function updateMemory(code: string, body: Partial<MemoryInput> & { note?: string }): Promise<Memory> {
  const m = toMemory(await patch(`/memories/${encodeURIComponent(code)}`, body));
  dataChanged();
  return m;
}

export async function deleteMemory(code: string): Promise<void> {
  await del(`/memories/${encodeURIComponent(code)}`);
  dataChanged();
}

export async function sendFeedback(code: string, signal: 'useful' | 'not_useful' | 'outdated' | 'incorrect', comment = ''): Promise<Memory> {
  const m = toMemory(await post(`/memories/${encodeURIComponent(code)}/feedback`, { signal, comment }));
  dataChanged();
  return m;
}

export interface Conflict {
  id: string;
  existingMemory: string;
  newMemory: string | null;
  candidateTitle: string;
  similarity: number;
  reason: string;
  status: 'open' | 'resolved_superseded' | 'resolved_rejected' | 'resolved_kept_both';
  resolutionNote: string;
  detectedAt: string;
  resolvedAt: string | null;
}

export function listConflicts(status?: 'open'): Promise<Conflict[]> {
  return get('/memories/conflicts', status ? { status } : undefined);
}

export async function resolveConflict(id: string, action: 'supersede' | 'reject_new' | 'keep_both', note = ''): Promise<Conflict> {
  const c = await post<Conflict>(`/memories/conflicts/${id}/resolve`, { action, note });
  dataChanged();
  return c;
}
