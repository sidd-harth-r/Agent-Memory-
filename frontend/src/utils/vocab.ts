import type { LifecycleEventKind, LifecycleStatus, MemoryType } from '../types';

/** Line inks: each line of the network carries one job, everywhere in the app. */
export const LINES = {
  ingestion: { name: 'Ingestion line', color: '#E0463C', text: '#fff' },
  retrieval: { name: 'Retrieval line', color: '#3B7FF0', text: '#fff' },
  lifecycle: { name: 'Lifecycle line', color: '#C98500', text: '#0B1230' },
  sharing: { name: 'Sharing line', color: '#199E70', text: '#fff' },
} as const;
export type LineKey = keyof typeof LINES;

/** Categorical palette kept off the four line inks; validated on the dark panel surface (passes; one CVD pair in the 6-8 band, so type is always direct-labelled). */
export const TYPE_META: Record<MemoryType, { label: string; color: string }> = {
  architecture: { label: 'Architecture', color: '#9085E9' },
  decision: { label: 'Decision', color: '#C9702A' },
  procedure: { label: 'Procedure', color: '#2A9FB0' },
  research: { label: 'Research', color: '#D55181' },
  bug_fix: { label: 'Bug & fix', color: '#7A9530' },
  preference: { label: 'Preference', color: '#A070C8' },
};
export const TYPE_ORDER: MemoryType[] = ['architecture', 'decision', 'procedure', 'research', 'bug_fix', 'preference'];

export const STATUS_META: Record<LifecycleStatus, { label: string; color: string; hollow?: boolean; description: string }> = {
  candidate: { label: 'Candidate', color: '#8C98BA', hollow: true, description: 'Proposed by an agent, not yet validated' },
  validated: { label: 'Validated', color: '#2A9FB0', description: 'Passed validation; awaiting a persistence decision' },
  active: { label: 'Active', color: '#3CCB86', description: 'Persisted and retrievable' },
  updated: { label: 'Updated', color: '#9085E9', description: 'Retrievable; a newer version was written recently' },
  superseded: { label: 'Superseded', color: '#E0463C', hollow: true, description: 'Replaced by a newer memory; kept for history' },
  consolidated: { label: 'Consolidated', color: '#C98500', hollow: true, description: 'Merged into a consolidated memory' },
  decayed: { label: 'Decayed', color: '#8C98BA', hollow: true, description: 'Fell below the retention threshold' },
  deleted: { label: 'Deleted', color: '#5A678F', hollow: true, description: 'Removed from retrieval; audit metadata kept' },
};
export const STATUS_ORDER: LifecycleStatus[] = ['candidate', 'validated', 'active', 'updated', 'superseded', 'consolidated', 'decayed', 'deleted'];

export const EVENT_META: Record<LifecycleEventKind, { label: string; line: LineKey }> = {
  created: { label: 'Candidate proposed', line: 'ingestion' },
  validated: { label: 'Validated', line: 'ingestion' },
  classified: { label: 'Classified', line: 'ingestion' },
  scored: { label: 'Scored', line: 'ingestion' },
  embedded: { label: 'Embedded', line: 'ingestion' },
  persisted: { label: 'Persisted', line: 'ingestion' },
  duplicate_detected: { label: 'Duplicate detected', line: 'ingestion' },
  merged: { label: 'Merged', line: 'ingestion' },
  conflict_detected: { label: 'Conflict detected', line: 'ingestion' },
  conflict_resolved: { label: 'Conflict resolved', line: 'ingestion' },
  updated: { label: 'Updated', line: 'lifecycle' },
  superseded: { label: 'Superseded', line: 'lifecycle' },
  consolidated: { label: 'Consolidated', line: 'lifecycle' },
  decayed: { label: 'Decayed', line: 'lifecycle' },
  deleted: { label: 'Deleted', line: 'lifecycle' },
  rejected: { label: 'Rejected', line: 'ingestion' },
  feedback: { label: 'Feedback', line: 'retrieval' },
};
