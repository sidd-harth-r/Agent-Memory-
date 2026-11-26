export type ID = string;

export type MemoryType = 'architecture' | 'decision' | 'bug_fix' | 'procedure' | 'research' | 'preference';

export type LifecycleStatus =
  | 'candidate'
  | 'validated'
  | 'active'
  | 'updated'
  | 'superseded'
  | 'consolidated'
  | 'decayed'
  | 'deleted';

export type Scope = 'personal' | 'shared';

export type AgentType = string;
export type ConnectionStatus = 'connected' | 'idle' | 'disconnected';
export type Protocol = 'MCP' | 'REST';

export interface User {
  id: ID;
  name: string;
  initials: string;
  email: string;
  role: string;
  isSeed?: boolean;
}

export type AgentPermission =
  | 'memory_store'
  | 'memory_search'
  | 'memory_get'
  | 'memory_update'
  | 'memory_delete'
  | 'memory_consolidate'
  | 'memory_feedback';

export interface Agent {
  id: ID;
  name: string;
  type: AgentType;
  description: string;
  ownerId: ID;
  projectIds: ID[];
  status: ConnectionStatus;
  protocol: Protocol;
  permissions: AgentPermission[];
  memoriesContributed: number;
  retrievalCount: number;
  lastActiveAt: string;
  registeredAt: string;
}

export type ProjectStatus = 'active' | 'paused' | 'archived';
export type ProjectRole = 'owner' | 'maintainer' | 'member' | 'viewer';

export interface ProjectMember {
  userId: ID;
  role: ProjectRole;
}

export interface Project {
  id: ID;
  name: string;
  description: string;
  ownerId: ID;
  members: ProjectMember[];
  agentIds: ID[];
  status: ProjectStatus;
  createdAt: string;
  lastActivityAt: string;
}

export interface MemoryVersion {
  version: number;
  content: string;
  changedAt: string;
  changedBy: ID; // agent or user id
  note: string;
}

export interface AccessRecord {
  agentId: ID;
  at: string;
  traceId?: ID;
  rank: number;
}

export interface Memory {
  /** Human code (M-0142). The UI routes and links by code; the backend accepts code or UUID. */
  id: ID;
  uuid: string;
  typeSource?: 'provided' | 'computed';
  importanceSource?: 'provided' | 'computed';
  importanceComputed?: number;
  confidenceComputed?: number;
  confidenceProvided?: number | null;
  consolidatedInto?: ID;
  embeddingModel?: string | null;
  isSeed?: boolean;
  title: string;
  content: string;
  type: MemoryType;
  importance: number;
  confidence: number;
  scope: Scope;
  projectId: ID | null;
  ownerId: ID;
  agentId: ID;
  status: LifecycleStatus;
  statusChangedAt?: string;
  createdAt: string;
  updatedAt: string;
  accessCount: number;
  tags: string[];
  version: number;
  versions: MemoryVersion[];
  supersededBy?: ID;
  supersedes?: ID;
  relatedIds: ID[];
  accessHistory: AccessRecord[];
}

export type LifecycleEventKind =
  | 'created'
  | 'validated'
  | 'classified'
  | 'scored'
  | 'embedded'
  | 'persisted'
  | 'duplicate_detected'
  | 'merged'
  | 'conflict_detected'
  | 'conflict_resolved'
  | 'updated'
  | 'superseded'
  | 'consolidated'
  | 'decayed'
  | 'deleted'
  | 'rejected'
  | 'feedback';

export interface LifecycleEvent {
  id: ID;
  memoryId: ID;
  kind: LifecycleEventKind;
  from?: LifecycleStatus;
  to?: LifecycleStatus;
  actorId: ID; // agent id, user id, or 'engine'
  at: string;
  summary: string;
  detail?: string;
  relatedMemoryId?: ID;
  similarity?: number;
  decision?: string;
  isSeed?: boolean;
}

export interface ScoreComponents {
  similarity: number;
  importance: number;
  recency: number;
  confidence: number;
  access: number;
}

export interface RankedCandidate {
  memoryId: ID;
  scores: ScoreComponents;
  /** raw cosine similarity: what the vector-only baseline ranks by */
  cosine?: number;
  finalScore: number;
  baselineRank: number;
  adaptiveRank: number;
  selected: boolean;
  filteredReason?: string;
}

export interface PipelineStage {
  key: 'embed' | 'vector' | 'access' | 'rank' | 'topk';
  label: string;
  durationMs: number;
  detail: string;
}

export type TraceStatus = 'success' | 'partial' | 'failed';

export interface RetrievalTrace {
  id: ID;
  query: string;
  agentId: ID;
  projectId: ID | null;
  at: string;
  status: TraceStatus;
  topK: number;
  candidates: RankedCandidate[];
  stages: PipelineStage[];
  latencyMs: number;
  embeddingModel: string;
  error?: string;
  candidateCount?: number;
  selectedCodes?: string[];
  userId?: string;
  isSeed?: boolean;
}

export interface RankingWeights {
  similarity: number;
  importance: number;
  recency: number;
  confidence: number;
  access: number;
}

export interface Notification {
  id: ID;
  title: string;
  body: string;
  at: string;
  read: boolean;
  link?: string;
  tone: 'info' | 'warn' | 'success';
}

export interface DailyPoint {
  date: string; // ISO date
  total: number;
  active: number;
  created: number;
  superseded: number;
  retrievals: number;
  baselineLatency: number;
  latencyP50: number;
  latencyP95: number;
  duplicates: number;
  consolidations: number;
  conflicts?: number;
  proposals?: number;
  merged?: number;
}

export interface EvaluationMetric {
  key: string;
  label: string;
  baseline: number;
  adaptive: number;
  description: string;
}

export type InfraHealth = 'ok' | 'down' | 'loading' | 'not_implemented';

export interface InfraComponent {
  key: 'postgres' | 'pgvector' | 'mongodb' | 'embedding' | 'rest' | 'mcp';
  name: string;
  role: string;
  status: InfraHealth;
  latencyMs: number;
  detail: string;
  endpoint: string;
}

export interface MemoryQuery {
  search?: string;
  types?: MemoryType[];
  statuses?: LifecycleStatus[];
  projectId?: ID | 'all' | 'personal';
  scope?: Scope | 'all';
  minImportance?: number;
  minConfidence?: number;
  sortBy?: 'updatedAt' | 'importance' | 'confidence';
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface MemoryInput {
  title: string;
  content: string;
  type?: MemoryType;
  /** omitted = engine computes it */
  importance?: number;
  confidence?: number;
  scope: Scope;
  projectId: ID | null;
  agentId?: ID | null;
  tags: string[];
  supersedes?: string;
}

export interface IngestionStep {
  step: string;
  outcome: string;
  detail: string;
  durationMs: number;
}

export interface IngestionResult {
  decision: 'stored' | 'merged' | 'rejected' | 'superseded' | 'held_for_review';
  reason: string;
  memory: Memory | null;
  relatedMemory: string | null;
  similarity: number | null;
  conflictId: string | null;
  steps: IngestionStep[];
}

export type DateRange = '7d' | '14d' | '30d' | 'all';
