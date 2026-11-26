/** Translate backend (camelCase JSON) shapes into the UI's types. The UI keys memories by human code (M-0142). */
import type { Agent, LifecycleEvent, Memory, Project, RankedCandidate, RetrievalTrace, User } from '../types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = Record<string, any>;

export function toUser(u: J): User {
  return { id: u.id, name: u.displayName, initials: u.initials, email: u.email, role: u.roleTitle ?? '', isSeed: u.isSeed };
}

export function toAgent(a: J): Agent {
  return {
    id: a.id,
    name: a.name,
    type: a.agentType,
    description: a.description,
    ownerId: a.ownerId,
    projectIds: a.projectIds,
    status: a.status,
    protocol: a.protocol,
    permissions: a.permissions,
    memoriesContributed: a.memoriesContributed,
    retrievalCount: a.retrievalCount,
    lastActiveAt: a.lastActiveAt ?? a.registeredAt,
    registeredAt: a.registeredAt,
  };
}

export type ProjectWithCounts = Project & { sharedMemoryCount: number; personalMemoryCount: number; retrievalCount: number; isSeed: boolean };

export function toProject(p: J): ProjectWithCounts {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    ownerId: p.ownerId,
    members: p.members.map((m: J) => ({ userId: m.userId, role: m.role })),
    agentIds: p.agentIds,
    status: p.status,
    createdAt: p.createdAt,
    lastActivityAt: p.lastActivityAt,
    sharedMemoryCount: p.sharedMemoryCount ?? 0,
    personalMemoryCount: p.personalMemoryCount ?? 0,
    retrievalCount: p.retrievalCount ?? 0,
    isSeed: p.isSeed,
  };
}

export function toMemory(m: J): Memory {
  return {
    id: m.code,
    uuid: m.id,
    title: m.title,
    content: m.content,
    type: m.type,
    typeSource: m.typeSource,
    importance: m.importance,
    importanceComputed: m.importanceComputed,
    importanceSource: m.importanceSource,
    confidence: m.confidence,
    confidenceComputed: m.confidenceComputed,
    confidenceProvided: m.confidenceProvided,
    scope: m.scope,
    projectId: m.projectId,
    ownerId: m.ownerId,
    agentId: m.agentId ?? '',
    status: m.status,
    statusChangedAt: m.statusChangedAt,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
    accessCount: m.accessCount,
    tags: m.tags,
    version: m.version,
    versions: (m.versions ?? []).map((v: J) => ({
      version: v.version,
      content: v.content,
      changedAt: v.createdAt,
      changedBy: v.changedByAgentId ?? v.changedByUserId ?? 'engine',
      note: v.changeNote,
    })),
    supersededBy: m.supersededBy ?? undefined,
    supersedes: m.supersedes ?? undefined,
    consolidatedInto: m.consolidatedInto ?? undefined,
    relatedIds: m.related ?? [],
    accessHistory: (m.accessHistory ?? []).map((a: J) => ({ agentId: a.agentId ?? a.userId, at: a.accessedAt, traceId: a.traceCode, rank: a.rank })),
    embeddingModel: m.embeddingModel,
    isSeed: m.isSeed,
  };
}

export function toEvent(e: J): LifecycleEvent {
  return {
    id: e.id,
    memoryId: e.memoryCode ?? '',
    kind: e.kind,
    from: e.from ?? undefined,
    to: e.to ?? undefined,
    actorId: e.actorType === 'engine' ? 'engine' : e.actorId ?? 'engine',
    at: e.at,
    summary: e.summary,
    detail: e.detail ?? undefined,
    relatedMemoryId: e.relatedMemoryCode ?? undefined,
    similarity: e.similarity ?? undefined,
    decision: e.decision ?? undefined,
    isSeed: e.isSeed,
  };
}

/** Candidates come back camelCase from /search and snake_case inside stored traces. */
export function toCandidate(c: J): RankedCandidate {
  return {
    memoryId: c.code,
    scores: c.scores,
    cosine: c.cosine,
    finalScore: c.finalScore ?? c.final_score ?? 0,
    baselineRank: c.baselineRank ?? c.baseline_rank,
    adaptiveRank: c.adaptiveRank ?? c.adaptive_rank ?? 0,
    selected: !!c.selected,
    filteredReason: c.filteredReason ?? c.filtered_reason ?? undefined,
  };
}

export function toTrace(t: J): RetrievalTrace {
  return {
    id: t.id,
    query: t.query,
    agentId: t.agentId ?? '',
    projectId: t.projectId ?? null,
    at: t.at,
    status: t.status,
    topK: t.topK,
    candidates: (t.candidates ?? []).map(toCandidate),
    stages: (t.stages ?? []).map((s: J) => ({ key: s.key, label: s.label, durationMs: s.durationMs, detail: s.detail })),
    latencyMs: t.latencyMs,
    embeddingModel: t.embeddingModel ?? '',
    error: t.error ?? undefined,
    candidateCount: t.candidateCount,
    selectedCodes: t.selected ?? [],
    userId: t.userId,
    isSeed: t.isSeed,
  };
}
