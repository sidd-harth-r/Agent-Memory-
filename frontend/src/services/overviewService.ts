/** GET /api/v1/dashboard/overview — aggregate figures for the Overview page. */
import type { Agent, LifecycleEvent, LifecycleStatus, MemoryType } from '../types';
import { get } from './api';
import { toAgent, toEvent, toProject, type ProjectWithCounts } from './mappers';

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface StationStats {
  [station: string]: number;
}

export interface OverviewData {
  kpis: { total: number; active: number; agents: number; agentsOnline: number; projects: number; projectsActive: number; retrievals: number; superseded: number; retrievals7d: number; created7d: number };
  stations: StationStats;
  byType: { type: MemoryType; count: number }[];
  byStatus: { status: LifecycleStatus; count: number }[];
  importanceBins: { bin: string; count: number }[];
  confidenceBins: { bin: string; count: number }[];
  recent: LifecycleEvent[];
  agents: (Agent & { recentRetrievals: number })[];
  projects: (ProjectWithCounts & { shared: number; personal: number; retrievals: number })[];
}

export async function getOverview(projectId: string): Promise<OverviewData> {
  const d = await get<any>('/dashboard/overview', { project: projectId });
  return {
    ...d,
    recent: d.recent.map(toEvent),
    agents: d.agents.map((a: any) => ({ ...toAgent(a), recentRetrievals: a.recentRetrievals })),
    projects: d.projects.map((p: any) => {
      const pr = toProject(p);
      return { ...pr, shared: pr.sharedMemoryCount, personal: pr.personalMemoryCount, retrievals: pr.retrievalCount };
    }),
  };
}
