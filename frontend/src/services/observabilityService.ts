/** Traces, lifecycle events, analytics, evaluation, health, notifications — REST /api/v1 */
import type { DailyPoint, EvaluationMetric, InfraComponent, LifecycleEvent, Notification, RankingWeights, RetrievalTrace } from '../types';
import { get, post } from './api';
import { toEvent, toTrace } from './mappers';

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface TracePage {
  items: RetrievalTrace[];
  total: number;
  page: number;
  pageSize: number;
  latencyP50: number;
  degraded: number;
}

export async function listTraces(q: { project?: string; agent?: string; status?: string; search?: string; page?: number; pageSize?: number } = {}): Promise<TracePage> {
  const r = await get<any>('/retrieval-traces', {
    project: q.project ?? 'all',
    agent: q.agent || undefined,
    status: q.status || undefined,
    search: q.search || undefined,
    page: q.page ?? 1,
    pageSize: q.pageSize ?? 15,
  });
  return { ...r, items: r.items.map(toTrace) };
}

export async function getTrace(code: string): Promise<RetrievalTrace> {
  return toTrace(await get(`/retrieval-traces/${encodeURIComponent(code)}`));
}

export async function listEvents(q: { project?: string; group?: string; page?: number; pageSize?: number } = {}): Promise<{ items: LifecycleEvent[]; total: number }> {
  const r = await get<any>('/lifecycle/events', { project: q.project ?? 'all', group: q.group ?? 'notable', page: q.page ?? 1, pageSize: q.pageSize ?? 12 });
  return { items: r.items.map(toEvent), total: r.total };
}

export async function getEvent(id: string): Promise<LifecycleEvent> {
  return toEvent(await get(`/lifecycle/events/${id}`));
}

export async function getDailySeries(projectId = 'all', days = 42): Promise<DailyPoint[]> {
  return (await get<{ series: DailyPoint[] }>('/analytics', { project: projectId, days })).series;
}

export interface EvaluationResult {
  k: number;
  queries: number;
  metrics: EvaluationMetric[];
  outdatedBaseline: number;
  outdatedAdaptive: number;
  perQuery: { id: string; query: string; agentId: string | null; baselineRR: number; adaptiveRR: number }[];
}

export function runEvaluation(weights: RankingWeights, k = 3): Promise<EvaluationResult> {
  return post('/analytics/evaluation', weights, { k });
}

export interface Health {
  status: 'ok' | 'degraded';
  components: InfraComponent[];
}

export async function getInfrastructure(): Promise<InfraComponent[]> {
  return (await get<Health>('/system/health')).components;
}

// Notifications: derived from recent lifecycle events; read state is kept per browser.
const READ_KEY = 'am.readNotifications';

function readSet(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(READ_KEY) ?? '[]'));
  } catch {
    return new Set();
  }
}

export async function listNotifications(): Promise<Notification[]> {
  const events = (await get<any[]>('/notifications')).map(toEvent);
  const read = readSet();
  return events.map((e) => ({
    id: e.id,
    title:
      e.kind === 'superseded'
        ? `${e.memoryId} superseded`
        : e.kind === 'conflict_detected'
          ? `Conflict on ${e.memoryId}`
          : e.kind === 'consolidated'
            ? 'Consolidation completed'
            : `${e.memoryId} decayed`,
    body: e.summary,
    at: e.at,
    read: read.has(e.id),
    link: `/lifecycle?event=${e.id}`,
    tone: e.kind === 'conflict_detected' ? 'warn' : e.kind === 'consolidated' ? 'success' : 'info',
  }));
}

export function markNotificationsRead(ids: string[]): void {
  const s = readSet();
  ids.forEach((i) => s.add(i));
  try {
    localStorage.setItem(READ_KEY, JSON.stringify([...s].slice(-200)));
  } catch {
    /* ignore */
  }
}
