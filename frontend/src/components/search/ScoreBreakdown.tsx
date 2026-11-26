import type { RankedCandidate, RankingWeights, ScoreComponents } from '../../types';
import { FACTOR_LABELS, normalizeWeights } from '../../utils/ranking';

export const FACTOR_COLORS: Record<keyof ScoreComponents, string> = {
  similarity: '#9085E9',
  importance: '#C9702A',
  recency: '#2A9FB0',
  confidence: '#D55181',
  access: '#7A9530',
};
export const FACTORS: (keyof ScoreComponents)[] = ['similarity', 'importance', 'recency', 'confidence', 'access'];

/** FinalScore = Σ wᵢ·xᵢ, shown factor by factor so the selection is explainable. */
export function ScoreBreakdown({ candidate, weights }: { candidate: RankedCandidate; weights: RankingWeights }) {
  const w = normalizeWeights(weights);
  const parts = FACTORS.map((f) => ({ f, raw: candidate.scores[f], weight: w[f], contrib: candidate.scores[f] * w[f] }));
  const total = parts.reduce((s, p) => s + p.contrib, 0);
  return (
    <div>
      <div className="mb-3 flex h-3 overflow-hidden rounded-[3px] bg-enamel-750" aria-label="Contribution of each factor to the final score">
        {parts.map((p) => (
          <span key={p.f} title={`${FACTOR_LABELS[p.f]}: ${p.contrib.toFixed(3)}`} style={{ width: `${(p.contrib / Math.max(total, 0.0001)) * 100}%`, background: FACTOR_COLORS[p.f] }} className="border-r-2 border-enamel-800 last:border-0" />
        ))}
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-enamel-600">
            <th className="th pl-0">Factor</th>
            <th className="th text-right">Value</th>
            <th className="th text-right">× W</th>
            <th className="th pr-0 text-right">= Part</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-enamel-600">
          {parts.map((p) => (
            <tr key={p.f}>
              <td className="py-2 pr-3">
                <span className="inline-flex items-center gap-2">
                  <span aria-hidden className="h-2.5 w-2.5 rounded-[2px]" style={{ background: FACTOR_COLORS[p.f] }} />
                  {FACTOR_LABELS[p.f]}
                </span>
              </td>
              <td className="py-2 text-right font-mono tnum">{p.raw.toFixed(3)}</td>
              <td className="py-2 text-right font-mono tnum text-ink-2">{p.weight.toFixed(2)}</td>
              <td className="py-2 text-right font-mono tnum">{p.contrib.toFixed(3)}</td>
            </tr>
          ))}
          <tr>
            <td className="pt-2.5 font-semibold" colSpan={3}>
              Final score
            </td>
            <td className="pt-2.5 text-right font-mono text-md font-semibold tnum text-porcelain">{candidate.filteredReason ? '—' : total.toFixed(3)}</td>
          </tr>
        </tbody>
      </table>
      {candidate.filteredReason && <p className="mt-2 text-xs text-[#FF8A80]">Excluded before ranking: {candidate.filteredReason}.</p>}
    </div>
  );
}

export function FactorBars({ scores, compact }: { scores: ScoreComponents; compact?: boolean }) {
  return (
    <div className="grid grid-cols-5 gap-1.5" aria-label="Factor scores">
      {FACTORS.map((f) => (
        <div key={f} title={`${FACTOR_LABELS[f]} ${scores[f].toFixed(2)}`} className="flex flex-col gap-1">
          <span className="relative h-8 overflow-hidden rounded-[2px] bg-enamel-750">
            <span className="absolute inset-x-0 bottom-0 rounded-t-[3px]" style={{ height: `${Math.max(4, scores[f] * 100)}%`, background: FACTOR_COLORS[f] }} />
          </span>
          {!compact && <span className="text-center font-mono text-[10px] tnum text-ink-3">{scores[f].toFixed(2)}</span>}
        </div>
      ))}
    </div>
  );
}

export function FactorLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
      {FACTORS.map((f) => (
        <li key={f} className="flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-[2px]" style={{ background: FACTOR_COLORS[f] }} />
          {FACTOR_LABELS[f]}
        </li>
      ))}
    </ul>
  );
}
