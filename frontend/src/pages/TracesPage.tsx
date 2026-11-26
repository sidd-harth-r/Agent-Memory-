import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import type { RetrievalTrace, TraceStatus } from '../types';
import { useApp } from '../context/AppContext';
import { useAsync } from '../hooks/useAsync';
import { useDirectory } from '../hooks/useDirectory';
import { getTrace, listTraces } from '../services/observabilityService';
import { EmptyState, ErrorState, KeyValue, LoadingRows, PageHeader, Pagination, Panel, Select } from '../components/common/Layout';
import { Drawer } from '../components/common/Overlays';
import { DemoBadge, RouteChip } from '../components/common/Badges';
import { RouteLine } from '../components/common/RouteLine';
import { FactorBars, FactorLegend, ScoreBreakdown } from '../components/search/ScoreBreakdown';
import { DEFAULT_WEIGHTS } from '../utils/ranking';
import { LINES } from '../utils/vocab';
import { cx, formatFull, formatMs, timeAgo } from '../utils/format';

function TraceStatusBadge({ s }: { s: TraceStatus }) {
  const map = { success: ['bg-status-ok', 'Success'], partial: ['bg-status-warn', 'Partial'], failed: ['bg-status-crit', 'Failed'] } as const;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-2">
      <span aria-hidden className={cx('h-2 w-2 rounded-full', map[s][0])} />
      {map[s][1]}
    </span>
  );
}

function TraceDrawer({ trace, onClose }: { trace: RetrievalTrace; onClose: () => void }) {
  const dir = useDirectory();
  const [stage, setStage] = useState<string>('rank');
  const [inspect, setInspect] = useState<string | null>(trace.candidates.find((c) => c.selected)?.memoryId ?? null);
  const failedAt = trace.status === 'failed' ? 0 : -1;
  const stations = [
    { key: 'query', label: 'Query', state: 'done' as const, meta: `${trace.query.split(/\s+/).length} words` },
    ...trace.stages.map((s, i) => ({
      key: s.key,
      label: s.label,
      interchange: s.key === 'embed' || s.key === 'access',
      state: failedAt === i ? ('error' as const) : failedAt >= 0 && i > failedAt ? ('skipped' as const) : ('done' as const),
      meta: s.durationMs > 0 ? formatMs(s.durationMs) : '—',
    })),
  ];
  const st = trace.stages.find((s) => s.key === stage);
  const maxDur = Math.max(...trace.stages.map((s) => s.durationMs), 1);
  const selected = trace.candidates.filter((c) => c.selected);
  const top = selected[0];
  const runnerUp = trace.candidates.find((c) => !c.selected && !c.filteredReason);
  const inspected = trace.candidates.find((c) => c.memoryId === inspect);

  return (
    <Drawer
      width="max-w-3xl"
      title={<span className="font-normal">“{trace.query}”</span>}
      subtitle={
        <>
          <span className="font-mono text-link">{trace.id}</span>
          <TraceStatusBadge s={trace.status} />
          <span>{dir.agentName(trace.agentId)}</span>
          <span className="font-mono">{formatMs(trace.latencyMs)}</span>
        </>
      }
      onClose={onClose}
    >
      <section className="border-b border-enamel-600 px-5 py-5">
        <KeyValue
          cols={3}
          items={[
            { k: 'Requesting agent', v: <Link className="text-link hover:underline" to={`/agents?id=${trace.agentId}`}>{dir.agentName(trace.agentId)}</Link> },
            { k: 'Project', v: dir.projectName(trace.projectId) },
            { k: 'Timestamp', v: <span className="font-mono text-xs">{formatFull(trace.at)}</span> },
            { k: 'Query embedding', v: trace.status === 'failed' ? <span className="text-[#FF8A80]">Failed</span> : <span>Generated · {trace.embeddingModel}</span> },
            { k: 'Candidates', v: <span className="font-mono">{trace.candidates.length}</span> },
            { k: 'Top-K', v: <span className="font-mono">{trace.topK}</span> },
          ]}
        />
        {trace.error && <p className={cx('mt-4 rounded-md border px-3 py-2 text-sm', trace.status === 'failed' ? 'border-[#F2645B]/50 bg-[#F2645B]/10 text-[#FFB3AD]' : 'border-[#F0B43C]/50 bg-[#F0B43C]/10 text-[#F5CD72]')}>{trace.error}</p>}
      </section>

      <section className="border-b border-enamel-600 px-5 py-5">
        <h3 className="label-caps mb-4">Pipeline stages · select a station</h3>
        <RouteLine ariaLabel="Trace pipeline" stations={stations} color={LINES.retrieval.color} selectedKey={stage} onSelect={setStage} compact />
        {st && (
          <div className="mt-4 rounded-md border border-enamel-600 bg-enamel-800 px-3 py-2.5 text-sm">
            <span className="font-semibold">{st.label}</span> <span className="font-mono text-ink-3">· {st.durationMs > 0 ? formatMs(st.durationMs) : 'not run'}</span>
            <p className="mt-0.5 text-ink-2">{st.detail}</p>
          </div>
        )}
        <div className="mt-4">
          <h4 className="label-caps mb-2">Execution duration</h4>
          <ul className="grid gap-1.5">
            {trace.stages.map((s) => (
              <li key={s.key} className="grid grid-cols-[130px_1fr_64px] items-center gap-3 text-xs">
                <span className="text-ink-2">{s.label}</span>
                <span className="h-2.5 rounded-[2px] bg-enamel-750">
                  <span className="block h-full rounded-r-[3px] bg-line-cobalt" style={{ width: `${(s.durationMs / maxDur) * 100}%`, minWidth: s.durationMs ? 3 : 0 }} />
                </span>
                <span className="text-right font-mono tnum">{s.durationMs ? formatMs(s.durationMs) : '—'}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {trace.candidates.length > 0 && (
        <>
          {top && (
            <section className="border-b border-enamel-600 px-5 py-5">
              <h3 className="label-caps mb-2">Why {top.memoryId} was ranked first</h3>
              <p className="max-w-[70ch] text-sm text-ink-2">
                {top.memoryId} scored <span className="font-mono text-porcelain">{top.finalScore.toFixed(3)}</span>
                {runnerUp ? (
                  <>
                    {' '}against <span className="font-mono text-porcelain">{runnerUp.finalScore.toFixed(3)}</span> for the first unselected candidate ({runnerUp.memoryId}).
                  </>
                ) : (
                  '.'
                )}{' '}
                {top.baselineRank !== 1 ? `Vector similarity alone placed it #${top.baselineRank}; importance (${top.scores.importance.toFixed(2)}), recency (${top.scores.recency.toFixed(2)}) and confidence (${top.scores.confidence.toFixed(2)}) moved it up.` : 'It was also the closest vector match.'}{' '}
                {trace.candidates.some((c) => c.filteredReason) && `${trace.candidates.filter((c) => c.filteredReason).length} outdated candidate(s) were excluded before ranking.`}
              </p>
            </section>
          )}
          <section className="border-b border-enamel-600 px-5 py-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="label-caps">Vector search candidates and ranking scores</h3>
              <FactorLegend />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px]">
                <thead>
                  <tr className="border-b border-enamel-600">
                    <th className="th pl-0">Memory</th>
                    <th className="th">Factors</th>
                    <th className="th text-right">Vector rank</th>
                    <th className="th text-right">Adaptive rank</th>
                    <th className="th pr-0 text-right">Final</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-enamel-600">
                  {trace.candidates.map((c) => {
                    const m = dir.memories.get(c.memoryId);
                    return (
                      <tr key={c.memoryId} onClick={() => setInspect(c.memoryId)} className={cx('row-hover', inspect === c.memoryId && 'bg-enamel-700', !c.selected && 'opacity-70')}>
                        <td className="td pl-0">
                          <span className="flex items-center gap-2">
                            {c.selected && <RouteChip line="retrieval" label="Selected" />}
                            <span className="font-mono text-xs text-link">{c.memoryId}</span>
                          </span>
                          <span className={cx('block max-w-[260px] truncate text-sm', c.filteredReason && 'text-ink-3 line-through decoration-[#E0463C]')}>{m?.title}</span>
                          {c.filteredReason && <span className="block text-2xs text-[#FF8A80]">{c.filteredReason}</span>}
                        </td>
                        <td className="td w-[170px]">
                          <FactorBars scores={c.scores} compact />
                        </td>
                        <td className="td text-right font-mono tnum text-ink-2">#{c.baselineRank}</td>
                        <td className="td text-right font-mono tnum">{c.filteredReason ? '—' : `#${c.adaptiveRank}`}</td>
                        <td className="td pr-0 text-right font-mono tnum">{c.filteredReason ? '—' : c.finalScore.toFixed(3)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
          {inspected && (
            <section className="px-5 py-5">
              <h3 className="label-caps mb-3">Score breakdown · {inspected.memoryId}</h3>
              <ScoreBreakdown candidate={inspected} weights={DEFAULT_WEIGHTS} />
              <p className="mt-2 text-xs text-ink-3">Traces record the default weights in force when the query ran.</p>
            </section>
          )}
        </>
      )}
    </Drawer>
  );
}

const PAGE = 15;

export default function TracesPage() {
  const { projectId } = useApp();
  const dir = useDirectory();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [agent, setAgent] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => setPage(1), [debounced, agent, status, projectId]);
  const traces = useAsync(() => listTraces({ project: projectId, agent, status, search: debounced, page, pageSize: PAGE }), [projectId, agent, status, debounced, page]);
  const list = traces.data?.items ?? [];
  const openId = params.get('id');
  const open = useAsync(() => (openId ? getTrace(openId) : Promise.resolve(null)), [openId]);

  return (
    <div>
      <PageHeader
        title="Retrieval Traces"
        description="Every memory_search writes a trace: the candidates pgvector returned, each factor score, and which memories were selected. Open a trace to see why."
        meta={
          <>
            <DemoBadge />
            {traces.data && (
              <span className="font-mono text-xs text-ink-3">
                {traces.data.total} traces · p50 {formatMs(traces.data.latencyP50)} · {traces.data.degraded} degraded
              </span>
            )}
          </>
        }
      />
      <Panel flush>
        <div className="flex flex-col gap-2 border-b border-enamel-600 p-4 md:flex-row">
          <label className="relative flex-1">
            <span className="sr-only">Search traces</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search query text or trace ID" className="input pl-9" />
          </label>
          <Select ariaLabel="Agent" value={agent} onChange={setAgent} className="md:w-52">
            <option value="">All agents</option>
            {dir.agentList.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
          <Select ariaLabel="Status" value={status} onChange={setStatus} className="md:w-40">
            <option value="">Any status</option>
            <option value="success">Success</option>
            <option value="partial">Partial</option>
            <option value="failed">Failed</option>
          </Select>
        </div>
        {traces.error ? (
          <ErrorState error={traces.error} onRetry={traces.reload} />
        ) : !traces.data ? (
          <LoadingRows rows={10} cols={6} />
        ) : list.length === 0 ? (
          <EmptyState title="No traces match" body="Try another agent or status, or switch the project selector to All projects." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px]">
                <thead className="border-b border-enamel-600">
                  <tr>
                    <th className="th">Query</th>
                    <th className="th">Agent · project</th>
                    <th className="th text-right">Candidates</th>
                    <th className="th">Selected memories</th>
                    <th className="th text-right">Latency</th>
                    <th className="th text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-enamel-600">
                  {list.map((t) => (
                    <tr key={t.id} tabIndex={0} className="row-hover" onClick={() => setParams({ id: t.id })} onKeyDown={(e) => e.key === 'Enter' && setParams({ id: t.id })}>
                      <td className="td">
                        <span className="flex items-center gap-3">
                          <span className="font-mono text-xs text-link">{t.id}</span>
                          <TraceStatusBadge s={t.status} />
                        </span>
                        <span className="block max-w-[320px] truncate xl:max-w-[380px]">{t.query}</span>
                      </td>
                      <td className="td max-w-[190px] text-ink-2">
                        <span className="block whitespace-nowrap">{dir.agentName(t.agentId)}</span>
                        <span className="block truncate text-xs text-ink-3">{dir.projectName(t.projectId)}</span>
                      </td>
                      <td className="td text-right font-mono tnum">{t.candidateCount ?? t.candidates.length}</td>
                      <td className="td">
                        <span className="flex max-w-[170px] flex-wrap gap-1">
                          {(t.selectedCodes ?? []).map((code) => (
                            <span key={code} className="rounded border border-enamel-500 px-1 font-mono text-2xs text-ink-2">
                              {code}
                            </span>
                          ))}
                          {t.status === 'failed' && <span className="text-xs text-ink-3">none</span>}
                        </span>
                      </td>
                      <td className={cx('td text-right font-mono tnum', t.latencyMs > 150 ? 'text-[#F5CD72]' : '')}>{formatMs(t.latencyMs)}</td>
                      <td className="td whitespace-nowrap text-right font-mono text-xs tnum text-ink-3">{timeAgo(t.at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={PAGE} total={traces.data.total} onPage={setPage} />
          </>
        )}
      </Panel>
      {open.data && <TraceDrawer key={open.data.id} trace={open.data} onClose={() => setParams({})} />}
    </div>
  );
}
