/**
 * Display helpers for adaptive ranking. Scoring itself runs in the backend Memory Engine
 * (backend/app/engine/ranking.py); the UI only re-weights scores the engine returned.
 */
import type { RankingWeights, ScoreComponents } from '../types';

export const DEFAULT_WEIGHTS: RankingWeights = {
  similarity: 0.45,
  importance: 0.2,
  recency: 0.15,
  confidence: 0.12,
  access: 0.08,
};

export const FACTOR_LABELS: Record<keyof ScoreComponents, string> = {
  similarity: 'Similarity',
  importance: 'Importance',
  recency: 'Recency',
  confidence: 'Confidence',
  access: 'Access frequency',
};

export function normalizeWeights(w: RankingWeights): RankingWeights {
  const sum = w.similarity + w.importance + w.recency + w.confidence + w.access || 1;
  return {
    similarity: w.similarity / sum,
    importance: w.importance / sum,
    recency: w.recency / sum,
    confidence: w.confidence / sum,
    access: w.access / sum,
  };
}
