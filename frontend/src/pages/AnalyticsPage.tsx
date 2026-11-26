import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DailyPoint, DateRange } from '../types';
import { useApp } from '../context/AppContext';
import { useAsync } from '../hooks/useAsync';
import { getOverview } from '../services/overviewService';
import { getDailySeries, runEvaluation } from '../services/observabilityService';
import { ChartSkeleton, ErrorState, PageHeader, Panel, Segmented } from '../components/common/Layout';
import { DemoBadge } from '../components/common/Badges';
import { AXIS, ChartTooltip, GRID, Legend } from '../components/common/ChartBits';
import { GrowthChart, Histogram, IngestionChart, LatencyChart, RANGE_OPTIONS, RetrievalChart, TypeBars, sliceRange } from '../components/analytics/Charts';
import { TYPE_ORDER } from '../utils/vocab';
import { cx, formatMs } from '../utils/format';

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <div className="label-caps">{label}</div>
      <div className="mt-1 font-mono text-xl font-semibold tnum">{value}</div>
      {note && <div className="mt-0.5 text-xs text-ink-3">{note}</div>}
    </div>
  );
}


export default function AnalyticsPage() {
  const { projectId, weights } = useApp();
  const [range, setRange] = useState<DateRange>('30d');
  const [k, setK] = useState<'3' | '5'>('3');
  const series = useAsync(() => getDailySeries(projectId), [projectId]);
  const mems = useAsync(() => getOverview(projectId), [projectId]);
  const evalRes = useAsync(() => runEvaluation(weights, Number(k)), [JSON.stringify(weights), k]);
  const data = series.data ? sliceRange(series.data, range) : undefined;

  const byType = mems.data?.byType ?? TYPE_ORDER.map((type) => ({ type, count: 0 }));

  const ingest = useMemo(() => {
    if (!data) return null;
    const sum = (f: (d: DailyPoint) => number) => data.reduce((a, d) => a + f(d), 0);
    const dupes = sum((d) => d.duplicates);
    const merged = sum((d) => d.merged ?? 0);
    return {
      proposed: sum((d) => d.proposals ?? 0),
      dupes,
      merged,
      rejected: dupes - merged,
      conflicts: sum((d) => d.conflicts ?? 0),
      consolidated: sum((d) => d.consolidations),
    };
  }, [data]);

  const latency = useMemo(() => {
    if (!data) return null;
    const pts = data.filter((d) => d.retrievals > 0);
    const avg = (f: (d: (typeof pts)[number]) => number) => pts.reduce((s, d) => s + f(d), 0) / Math.max(1, pts.length);
    return { p50: avg((d) => d.latencyP50), p95: avg((d) => d.latencyP95), base: avg((d) => d.baselineLatency), total: data.reduce((s, d) => s + d.retrievals, 0) };
  }, [data]);

  const e = evalRes.data;
  const chartData = e?.metrics.map((m) => ({ metric: m.label, Baseline: Number(m.baseline.toFixed(3)), AgentMemory: Number(m.adaptive.toFixed(3)) }));

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Analytics"
        description="How memory grows, how it is retrieved, and whether adaptive ranking beats plain vector similarity on labelled queries."
        meta={<DemoBadge />}
        actions={<Segmented label="Date range" value={range} options={RANGE_OPTIONS} onChange={setRange} />}
      />

      <Panel
        title="Retrieval evaluation: vector similarity baseline vs AgentMemory adaptive ranking"
        subtitle={e ? `Computed live on ${e.queries} labelled demo queries with your current ranking weights. Illustrative only, not a benchmark.` : 'Running both strategies…'}
        actions={<Segmented label="K" value={k} onChange={setK} options={[{ value: '3', label: 'K = 3' }, { value: '5', label: 'K = 5' }]} />}
      >
        {evalRes.error ? (
          <ErrorState error={evalRes.error} onRetry={evalRes.reload} />
        ) : !e || !chartData ? (
          <ChartSkeleton height={240} />
        ) : (
          <div className={cx('grid gap-6 lg:grid-cols-[1.3fr_1fr]', evalRes.loading && 'opacity-60')}>
            <div>
              <Legend items={[{ label: 'Vector similarity baseline', color: '#8C98BA' }, { label: 'AgentMemory adaptive', color: '#3B7FF0' }]} />
              <div className="mt-3 h-[240px]">
                <ResponsiveContainer>
                  <BarChart data={chartData} margin={{ top: 6, right: 8, left: -18, bottom: 0 }} barGap={2} barCategoryGap="28%">
                    <CartesianGrid {...GRID} />
                    <XAxis dataKey="metric" {...AXIS} tickLine={false} />
                    <YAxis domain={[0, 1]} {...AXIS} tickLine={false} axisLine={false} />
                    <Tooltip content={<ChartTooltip format={(v) => Number(v).toFixed(3)} />} cursor={{ fill: '#1B2A58' }} />
                    <Bar isAnimationActive={false} dataKey="Baseline" name="Vector baseline" fill="#8C98BA" radius={[4, 4, 0, 0]} maxBarSize={44} />
                    <Bar isAnimationActive={false} dataKey="AgentMemory" name="AgentMemory adaptive" fill="#3B7FF0" radius={[4, 4, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="flex flex-col gap-4">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-enamel-600">
                    <th className="th pl-0">Metric</th>
                    <th className="th text-right">Baseline</th>
                    <th className="th text-right">Adaptive</th>
                    <th className="th pr-0 text-right">Δ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-enamel-600">
                  {e.metrics.map((m) => {
                    const d = m.adaptive - m.baseline;
                    return (
                      <tr key={m.key} title={m.description}>
                        <td className="py-2.5">
                          {m.label}
                          <span className="block text-2xs text-ink-3">{m.description}</span>
                        </td>
                        <td className="py-2.5 text-right font-mono tnum text-ink-2">{m.baseline.toFixed(3)}</td>
                        <td className="py-2.5 text-right font-mono tnum">{m.adaptive.toFixed(3)}</td>
                        <td className={cx('py-2.5 text-right font-mono tnum', d > 0.0005 ? 'text-status-ok' : d < -0.0005 ? 'text-status-crit' : 'text-ink-3')}>
                          {d >= 0 ? '+' : ''}
                          {d.toFixed(3)}
                        </td>
                      </tr>
                    );
                  })}
                  <tr>
                    <td className="py-2.5">
                      Outdated results in top {e.k}
                      <span className="block text-2xs text-ink-3">Superseded, consolidated or decayed memories returned</span>
                    </td>
                    <td className="py-2.5 text-right font-mono tnum text-[#FF8A80]">{e.outdatedBaseline}</td>
                    <td className="py-2.5 text-right font-mono tnum">{e.outdatedAdaptive}</td>
                    <td className="py-2.5 text-right font-mono tnum text-status-ok">−{e.outdatedBaseline - e.outdatedAdaptive}</td>
                  </tr>
                </tbody>
              </table>
              <p className="text-xs text-ink-3">
                Change the weights under <Link to="/settings#ranking" className="font-semibold text-link hover:underline">Settings → Adaptive ranking</Link> and these figures recompute. Setting all weight on similarity reproduces the baseline ordering, apart from lifecycle filtering.
              </p>
            </div>
          </div>
        )}
      </Panel>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Memory growth" subtitle="Stored memories at the end of each day">
          {series.error ? <ErrorState error={series.error} onRetry={series.reload} /> : data ? <GrowthChart data={data} /> : <ChartSkeleton height={260} />}
        </Panel>
        <Panel title="Retrieval activity" subtitle={latency ? `${latency.total} memory_search requests in range` : 'memory_search requests per day'}>
          {data ? <RetrievalChart data={data} height={266} /> : <ChartSkeleton height={266} />}
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Retrieval latency" subtitle="Daily p50 and p95, against the vector-only path (embedding + search)">
          {latency && (
            <div className="mb-4 grid grid-cols-3 gap-4">
              <Figure label="Adaptive p50" value={formatMs(latency.p50)} />
              <Figure label="Adaptive p95" value={formatMs(latency.p95)} note="Budget: 150 ms (M-0141)" />
              <Figure label="Ranking overhead" value={formatMs(Math.max(0, latency.p50 - latency.base))} note="p50 vs vector-only" />
            </div>
          )}
          {data ? <LatencyChart data={data} height={210} /> : <ChartSkeleton height={230} />}
        </Panel>
        <Panel title="Duplicate detection and consolidation" subtitle="What the engine kept out of storage">
          {ingest && (
            <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Figure label="Candidates" value={String(ingest.proposed)} />
              <Figure label="Duplicates" value={String(ingest.dupes)} note={`${ingest.merged} merged · ${ingest.rejected} rejected`} />
              <Figure label="Conflicts" value={String(ingest.conflicts)} />
              <Figure label="Consolidated / decayed" value={String(ingest.consolidated)} />
            </div>
          )}
          {data ? <IngestionChart data={data} height={190} /> : <ChartSkeleton height={210} />}
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Memory type distribution">{mems.data ? <TypeBars data={byType} /> : <ChartSkeleton height={170} />}</Panel>
        <Panel title="Importance distribution">{mems.data ? <Histogram data={mems.data.importanceBins} color="#C9702A" height={180} /> : <ChartSkeleton height={180} />}</Panel>
        <Panel title="Confidence distribution">{mems.data ? <Histogram data={mems.data.confidenceBins} color="#D55181" height={180} /> : <ChartSkeleton height={180} />}</Panel>
      </div>

      {e && (
        <Panel title="Per-query reciprocal rank" subtitle="1.0 means the first result was relevant; 0.5 means the second was" flush>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="border-b border-enamel-600">
                <tr>
                  <th className="th">Labelled query</th>
                  <th className="th text-right">Baseline RR</th>
                  <th className="th text-right">Adaptive RR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-enamel-600">
                {e.perQuery.map((q) => (
                  <tr key={q.id}>
                    <td className="td">
                      <Link to={`/search?q=${encodeURIComponent(q.query)}&agent=${q.agentId}`} className="hover:text-link">
                        {q.query}
                      </Link>
                    </td>
                    <td className="td text-right font-mono tnum text-ink-2">{q.baselineRR.toFixed(2)}</td>
                    <td className={cx('td text-right font-mono tnum', q.adaptiveRR > q.baselineRR ? 'text-status-ok' : q.adaptiveRR < q.baselineRR ? 'text-status-crit' : '')}>{q.adaptiveRR.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
