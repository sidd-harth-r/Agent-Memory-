/** POST /api/v1/memories/search — the Memory Engine's retrieval pipeline. */
import type { RankedCandidate, RankingWeights } from '../types';
import { dataChanged, post } from './api';
import { toCandidate } from './mappers';

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface SearchRequest {
  query: string;
  agentId: string | null;
  projectId: string | null;
  topK: number;
  weights?: RankingWeights;
  recordTrace?: boolean;
}

export interface SearchResponse {
  traceCode: string | null;
  query: string;
  candidates: RankedCandidate[];
  indexed: number;
  blockedByAccess: number;
  latencyMs: number;
  embeddingModel: string;
  stages: { key: string; label: string; durationMs: number; detail: string }[];
  timings: { embed: number; vector: number; access: number; rank: number; topk: number };
}

export async function searchMemories(req: SearchRequest): Promise<SearchResponse> {
  if (!req.query.trim()) throw new Error('Enter a question or keywords to search.');
  const r = await post<any>('/memories/search', {
    query: req.query,
    agentId: req.agentId || null,
    projectId: req.projectId || null,
    topK: req.topK,
    weights: req.weights,
    recordTrace: req.recordTrace ?? true,
  });
  const t = Object.fromEntries((r.stages as any[]).map((s) => [s.key, s.durationMs]));
  if (req.recordTrace ?? true) dataChanged();
  return {
    traceCode: r.traceCode,
    query: r.query,
    candidates: r.candidates.map(toCandidate),
    indexed: r.indexed,
    blockedByAccess: r.blockedByAccess,
    latencyMs: r.latencyMs,
    embeddingModel: r.embeddingModel,
    stages: r.stages,
    timings: { embed: t.embed ?? 0, vector: t.vector ?? 0, access: t.access ?? 0, rank: t.rank ?? 0, topk: t.topk ?? 0 },
  };
}

/** Re-rank an existing candidate set with new weights locally (no new vector search, no trace). */
export function rerank(candidates: RankedCandidate[], weights: RankingWeights, topK: number): RankedCandidate[] {
  const w = weights;
  const sum = w.similarity + w.importance + w.recency + w.confidence + w.access || 1;
  const out = candidates.map((c) => ({
    ...c,
    finalScore: c.filteredReason
      ? 0
      : (w.similarity * c.scores.similarity + w.importance * c.scores.importance + w.recency * c.scores.recency + w.confidence * c.scores.confidence + w.access * c.scores.access) / sum,
  }));
  const live = out.filter((c) => !c.filteredReason).sort((a, b) => b.finalScore - a.finalScore);
  live.forEach((c, i) => {
    c.adaptiveRank = i + 1;
    c.selected = i < topK;
  });
  return [...live, ...out.filter((c) => c.filteredReason)];
}
