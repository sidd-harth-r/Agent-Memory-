import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowRight, ArrowUp, Ban, Minus, Search, SlidersHorizontal } from 'lucide-react';
import type { RankedCandidate } from '../types';
import { useApp } from '../context/AppContext';
import { useDirectory } from '../hooks/useDirectory';
import { rerank, searchMemories, type SearchResponse } from '../services/searchService';
import { exampleQueries } from '../data/queries';
import { Button } from '../components/common/Button';
import { EmptyState, PageHeader, Panel, Segmented, Select } from '../components/common/Layout';
import { DemoBadge, RouteChip, ScopeBadge, StatusBadge } from '../components/common/Badges';
import { RouteLine, type Station } from '../components/common/RouteLine';
import { FactorBars, FactorLegend, ScoreBreakdown } from '../components/search/ScoreBreakdown';
import { LINES } from '../utils/vocab';
import { cx, formatMs } from '../utils/format';
import { FACTOR_LABELS, normalizeWeights } from '../utils/ranking';

const STAGES = [
  { key: 'query', label: 'Query' },
  { key: 'embed', label: 'Query embedding' },
  { key: 'vector', label: 'Vector search' },
  { key: 'access', label: 'Access control' },
  { key: 'rank', label: 'Adaptive ranking' },
  { key: 'topk', label: 'Top-K results' },
];

function Movement({ c }: { c: RankedCandidate }) {
  if (c.filteredReason) return <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF8A80]"><Ban className="h-3 w-3" />Filtered</span>;
  const d = c.baselineRank - c.adaptiveRank;
  if (d === 0) return <span className="inline-flex items-center gap-1 text-xs text-ink-3"><Minus className="h-3 w-3" />Same</span>;
  return d > 0 ? (
    <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-status-ok"><ArrowUp className="h-3 w-3" />{d}</span>
  ) : (
    <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-status-warn"><ArrowDown className="h-3 w-3" />{-d}</span>
  );
}

export default function SearchPage() {
  const { weights, projectId: ctxProject } = useApp();
  const dir = useDirectory();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [agentId, setAgentId] = useState(params.get('agent') ?? '');
  const [scope, setScope] = useState<string>(ctxProject === 'all' ? 'all' : ctxProject);
  const [topK, setTopK] = useState(5);
  const [res, setRes] = useState<SearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [mode, setMode] = useState<'adaptive' | 'compare'>('adaptive');
  const [inspect, setInspect] = useState<string | null>(null);
  const timers = useRef<number[]>([]);

  const run = async (q = query, agent = agentId) => {
    timers.current.forEach(clearTimeout);
    setError(null);
    setInspect(null);
    if (!q.trim()) {
      setError('Type a question first, or pick one of the example queries.');
      return;
    }
    setParams({ q, agent }, { replace: true });
    setRes(null);
    setProgress(0);
    // Train runs the line one station at a time; the results land at the terminus.
    STAGES.forEach((_, i) => timers.current.push(window.setTimeout(() => setProgress(i), i * 340)));
    try {
      const [r] = await Promise.all([
        searchMemories({ query: q, agentId: agent, projectId: scope === 'all' ? null : scope, topK, weights }),
        new Promise((ok) => setTimeout(ok, (STAGES.length - 1) * 340 + 120)),
      ]);
      setRes(r);
      setInspect(r.candidates[0]?.memoryId ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setProgress(null);
    }
  };

  useEffect(() => {
    if (params.get('q')) run(params.get('q')!, params.get('agent') ?? agentId);
    return () => timers.current.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live re-ranking when weights or K change, without a new vector search.
  const candidates = useMemo(() => (res ? rerank(res.candidates, weights, topK) : []), [res, weights, topK]);
  const live = candidates.filter((c) => !c.filteredReason);
  const filtered = candidates.filter((c) => c.filteredReason);
  const baseline = [...candidates].sort((a, b) => a.baselineRank - b.baselineRank);
  const selected = live.filter((c) => c.selected);
  const done = res !== null;
  const total = res ? Object.values(res.timings).reduce((a, b) => a + b, 0) + 5 : 0;
  const nw = normalizeWeights(weights);

  const stations: Station[] = STAGES.map((s, i) => ({
    key: s.key,
    label: s.label,
    interchange: s.key === 'embed' || s.key === 'access',
    state: progress === null ? 'pending' : i <= progress ? 'done' : 'pending',
    meta: !res
      ? undefined
      : s.key === 'query'
        ? `${res.query.split(/\s+/).length} words`
        : s.key === 'embed'
          ? formatMs(res.timings.embed)
          : s.key === 'vector'
            ? `${res.candidates.length} candidates`
            : s.key === 'access'
              ? `${res.blockedByAccess} excluded`
              : s.key === 'rank'
                ? `${filtered.length} filtered`
                : `${selected.length} returned`,
  }));
  const inspected = candidates.find((c) => c.memoryId === inspect);
  const agent = dir.agents.get(agentId);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Semantic Search"
        description="Ask in natural language, as a specific agent. Each query runs the retrieval line: embedding, vector search, access control, then adaptive ranking. Every score can be broken down."
        meta={
          <>
            <DemoBadge />
            <span className="text-xs text-ink-3">Embeddings: BAAI/bge-small-en-v1.5 via pgvector; ranking uses the PRD formula.</span>
          </>
        }
      />

      <Panel>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run();
          }}
          className="flex flex-col gap-3"
        >
          <label className="relative">
            <span className="sr-only">Query</span>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-3" aria-hidden />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="What database architecture was selected for this project?" className="input h-12 pl-11 text-md" />
          </label>
          <div className="flex flex-col gap-2 md:flex-row md:items-center">
            <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-3">
              <Select ariaLabel="Search as agent" value={agentId} onChange={setAgentId}>
                <option value="">As myself (no agent)</option>
                {dir.agentList.filter((a) => a.permissions.includes('memory_search')).map((a) => (
                  <option key={a.id} value={a.id}>
                    As {a.name} ({dir.userName(a.ownerId)})
                  </option>
                ))}
              </Select>
              <Select ariaLabel="Project scope" value={scope} onChange={setScope}>
                <option value="all">All projects the agent can read</option>
                {dir.projectList.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
              <Select ariaLabel="Top K" value={String(topK)} onChange={(v) => setTopK(Number(v))}>
                {[3, 5, 10].map((k) => (
                  <option key={k} value={k}>
                    Return top {k}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" variant="primary" className="h-10 px-5" loading={progress !== null && !done && !error}>
              Run retrieval
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-ink-3">Try:</span>
            {exampleQueries.map((e) => (
              <button
                key={e.text}
                type="button"
                onClick={() => {
                  setQuery(e.text);
                  const id = dir.agentList.find((a) => a.name === e.agentName)?.id ?? '';
                  setAgentId(id);
                  run(e.text, id);
                }}
                className="rounded-full border border-enamel-500 px-3 py-1 text-xs text-ink-2 transition-colors hover:border-line-cobalt hover:text-porcelain"
              >
                {e.text}
              </button>
            ))}
          </div>
          {error && (
            <p role="alert" className="text-sm text-[#FF8A80]">
              {error}
            </p>
          )}
          {agent && agent.projectIds.length === 0 && <p className="text-xs text-ink-3">{agent.name} belongs to no project, so it can only read its owner’s personal memories.</p>}
        </form>
      </Panel>

      <Panel
        title={
          <span className="inline-flex items-center gap-2">
            <RouteChip line="retrieval" /> Retrieval pipeline
          </span>
        }
        subtitle={res ? `End-to-end ${formatMs(total)} · ${res.indexed} vectors in the index` : 'The train runs each stage when you search.'}
      >
        <RouteLine ariaLabel="Retrieval pipeline stages" stations={stations} color={LINES.retrieval.color} progress={progress ?? undefined} />
      </Panel>

      {!res && progress === null && (
        <Panel>
          <EmptyState
            icon={<Search className="h-6 w-6" />}
            title="Run a query to see adaptive retrieval at work"
            body="Try “How should the pgvector index be configured?” as the Frontend Agent. The vector baseline still returns the superseded IVFFlat decision; AgentMemory does not."
          />
        </Panel>
      )}

      {res && (
        <>
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <Segmented
              label="Result view"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'adaptive', label: 'AgentMemory ranking' },
                { value: 'compare', label: 'Compare with vector baseline' },
              ]}
            />
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-2xs text-ink-3">
              <span>weights</span>
              {(Object.keys(nw) as (keyof typeof nw)[]).map((k) => (
                <span key={k}>
                  {FACTOR_LABELS[k].split(' ')[0].toLowerCase()} {nw[k].toFixed(2)}
                </span>
              ))}
              <Link to="/settings#ranking" className="inline-flex items-center gap-1 font-sans text-xs font-semibold text-link hover:underline">
                <SlidersHorizontal className="h-3 w-3" /> Adjust
              </Link>
            </p>
          </div>

          {candidates.length === 0 ? (
            <Panel>
              <EmptyState title="No memories above the similarity floor" body={`Nothing ${agent?.name ?? 'this agent'} may read is semantically close enough to this query. Try different wording or another agent.`} />
            </Panel>
          ) : mode === 'adaptive' ? (
            <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
              <Panel title={`Top ${topK} of ${candidates.length} candidates`} subtitle="Ranked by final score. Select a result to inspect its score." flush>
                <div className="px-4 pt-3">
                  <FactorLegend />
                </div>
                <ol className="mt-2 divide-y divide-enamel-600">
                  {[...live, ...filtered].map((c) => {
                    const m = dir.memories.get(c.memoryId)!;
                    const isSel = inspect === c.memoryId;
                    return (
                      <li key={c.memoryId}>
                        <button
                          type="button"
                          onClick={() => setInspect(c.memoryId)}
                          aria-pressed={isSel}
                          className={cx(
                            'grid w-full grid-cols-[36px_1fr] gap-3 px-4 py-3.5 text-left transition-colors sm:grid-cols-[36px_1fr_170px_64px]',
                            isSel ? 'bg-enamel-700' : 'hover:bg-enamel-750',
                            !c.selected && 'opacity-60',
                          )}
                        >
                          <span className={cx('mt-0.5 flex h-7 w-7 items-center justify-center rounded-full font-mono text-xs font-semibold', c.filteredReason ? 'border-2 border-dashed border-[#E0463C] text-[#FF8A80]' : c.selected ? 'bg-line-cobalt text-white' : 'border-2 border-enamel-500 text-ink-2')}>
                            {c.filteredReason ? '×' : c.adaptiveRank}
                          </span>
                          <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs text-link">{m.id}</span>
                              <StatusBadge status={m.status} />
                              <ScopeBadge scope={m.scope} />
                            </span>
                            <span className={cx('mt-1 block font-semibold', c.filteredReason && 'text-ink-3 line-through decoration-[#E0463C] decoration-2')}>{m.title}</span>
                            <span className="mt-0.5 block truncate text-xs text-ink-3">
                              {c.filteredReason ? c.filteredReason : `${dir.agentName(m.agentId)} · ${dir.projectName(m.projectId)}`}
                            </span>
                          </span>
                          <span className="hidden sm:block">
                            <FactorBars scores={c.scores} />
                          </span>
                          <span className="hidden text-right sm:block">
                            <span className="block font-mono text-md font-semibold tnum">{c.filteredReason ? '—' : c.finalScore.toFixed(3)}</span>
                            <span className="text-2xs text-ink-3">final</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </Panel>
              <Panel title={inspected ? `Why ${inspected.memoryId} ranks #${inspected.adaptiveRank || '—'}` : 'Score breakdown'} subtitle="FinalScore = Σ weight × normalised factor" className="self-start xl:sticky xl:top-20">
                {inspected ? (
                  <>
                    <ScoreBreakdown candidate={inspected} weights={weights} />
                    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-enamel-600 pt-3 text-xs">
                      <div>
                        <span className="label-caps block">Vector baseline rank</span>
                        <span className="font-mono text-sm tnum">#{inspected.baselineRank}</span>
                      </div>
                      <div>
                        <span className="label-caps block">Adaptive rank</span>
                        <span className="font-mono text-sm tnum">{inspected.filteredReason ? 'Filtered' : `#${inspected.adaptiveRank}`}</span>
                      </div>
                      <div>
                        <span className="label-caps block">Access count</span>
                        <span className="font-mono text-sm tnum">{dir.memories.get(inspected.memoryId)?.accessCount}</span>
                      </div>
                      <div>
                        <span className="label-caps block">Recency half-life</span>
                        <span className="font-mono text-sm tnum">21 days</span>
                      </div>
                    </div>
                    <Link to={`/memories?id=${inspected.memoryId}`} className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-link hover:underline">
                      Open memory <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </>
                ) : (
                  <p className="text-sm text-ink-3">Select a result.</p>
                )}
              </Panel>
            </div>
          ) : (
            <Panel title="Vector similarity baseline vs AgentMemory adaptive ranking" subtitle="Same candidates, two orderings. The baseline knows nothing about lifecycle, importance or confidence." flush>
              <div className="grid divide-y divide-enamel-600 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                <div>
                  <h3 className="flex items-center gap-2 border-b border-enamel-600 px-4 py-2.5 text-sm font-semibold">
                    <svg aria-hidden width="20" height="4" className="shrink-0"><line x1="0" y1="2" x2="20" y2="2" stroke="#8C98BA" strokeWidth="2" strokeDasharray="4 3" /></svg> Vector similarity only
                  </h3>
                  <ol className="divide-y divide-enamel-600">
                    {baseline.slice(0, Math.max(topK, 5)).map((c) => {
                      const m = dir.memories.get(c.memoryId)!;
                      return (
                        <li key={c.memoryId} className={cx('flex items-start gap-3 px-4 py-3', c.filteredReason && 'bg-[#E0463C]/[0.07]')}>
                          <span className="w-6 pt-0.5 font-mono text-sm tnum text-ink-3">#{c.baselineRank}</span>
                          <span className="min-w-0 flex-1">
                            <span className="font-mono text-xs text-link">{m.id}</span>
                            <span className="block truncate text-sm font-semibold">{m.title}</span>
                            {c.filteredReason && <span className="mt-0.5 block text-xs font-semibold text-[#FF8A80]">Outdated: {c.filteredReason}</span>}
                          </span>
                          <span className="font-mono text-sm tnum">{(c.cosine ?? c.scores.similarity).toFixed(3)}</span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
                <div>
                  <h3 className="flex items-center gap-2 border-b border-enamel-600 px-4 py-2.5 text-sm font-semibold">
                    <span aria-hidden className="h-1 w-5 rounded-full bg-line-cobalt" /> AgentMemory adaptive
                  </h3>
                  <ol className="divide-y divide-enamel-600">
                    {live.slice(0, Math.max(topK, 5)).map((c) => {
                      const m = dir.memories.get(c.memoryId)!;
                      return (
                        <li key={c.memoryId} className="flex items-start gap-3 px-4 py-3">
                          <span className="w-6 pt-0.5 font-mono text-sm tnum text-porcelain">#{c.adaptiveRank}</span>
                          <span className="min-w-0 flex-1">
                            <span className="font-mono text-xs text-link">{m.id}</span>
                            <span className="block truncate text-sm font-semibold">{m.title}</span>
                            <span className="mt-0.5 block">
                              <Movement c={c} /> <span className="text-xs text-ink-3">vs baseline #{c.baselineRank}</span>
                            </span>
                          </span>
                          <span className="font-mono text-sm tnum">{c.finalScore.toFixed(3)}</span>
                        </li>
                      );
                    })}
                    {filtered.length > 0 && (
                      <li className="px-4 py-3 text-xs text-ink-3">
                        {filtered.length} outdated candidate{filtered.length > 1 ? 's' : ''} removed by lifecycle filtering: {filtered.map((f) => f.memoryId).join(', ')}.
                      </li>
                    )}
                  </ol>
                </div>
              </div>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
