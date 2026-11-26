import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import type { DateRange } from '../types';
import { useApp } from '../context/AppContext';
import { useAsync } from '../hooks/useAsync';
import { useDirectory } from '../hooks/useDirectory';
import { getOverview } from '../services/overviewService';
import { getDailySeries, getInfrastructure } from '../services/observabilityService';
import { ServiceMap } from '../components/dashboard/ServiceMap';
import { SystemHealth } from '../components/dashboard/SystemHealth';
import { ChartSkeleton, EmptyState, ErrorState, LoadingRows, PageHeader, Panel, Segmented, Skeleton } from '../components/common/Layout';
import { Avatar, ConnectionStatus, DemoBadge, RouteChip, StatusBadge } from '../components/common/Badges';
import { GrowthChart, Histogram, RANGE_OPTIONS, RetrievalChart, StatusBars, TypeBars, sliceRange } from '../components/analytics/Charts';
import { EVENT_META } from '../utils/vocab';

import { cx, formatNumber, timeAgo } from '../utils/format';

function Kpi({ label, value, note, to, tone }: { label: string; value: number | undefined; note?: string; to: string; tone?: 'warn' }) {
  return (
    <Link to={to} className="group flex min-w-0 flex-col justify-between gap-1 px-4 py-3.5 transition-colors hover:bg-enamel-750">
      <span className="label-caps truncate">{label}</span>
      {value === undefined ? (
        <Skeleton className="mt-1 h-7 w-16" />
      ) : (
        <span className="font-mono text-[26px] font-semibold leading-8 tnum text-porcelain">{formatNumber(value)}</span>
      )}
      <span className={cx('truncate text-xs', tone === 'warn' ? 'text-[#FF8A80]' : 'text-ink-3')}>{note ?? ' '}</span>
    </Link>
  );
}

export default function OverviewPage() {
  const { projectId } = useApp();
  const dir = useDirectory();
  const [range, setRange] = useState<DateRange>('30d');
  const overview = useAsync(() => getOverview(projectId), [projectId]);
  const series = useAsync(() => getDailySeries(projectId), [projectId]);
  const infra = useAsync(() => getInfrastructure(), []);
  const o = overview.data;
  const k = o?.kpis;
  const scopeLabel = projectId === 'all' ? 'all projects' : dir.projectName(projectId);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Memory Observatory"
        description={
          <>
            The agent proposes. AgentMemory governs the memory lifecycle. Showing <span className="font-semibold text-porcelain">{scopeLabel}</span>.
          </>
        }
        meta={<DemoBadge />}
      />

      <Panel
        title="Service map"
        subtitle="Each line is one job of the Memory Engine. Select a station to see what happens there; counts are recorded engine events and traces."
        flush
      >
        {overview.error ? <ErrorState error={overview.error} onRetry={overview.reload} /> : o ? <ServiceMap stats={o.stations} /> : <ChartSkeleton height={340} />}
      </Panel>

      <section aria-label="Key figures" className="panel grid grid-cols-2 divide-enamel-600 overflow-hidden sm:grid-cols-3 xl:grid-cols-6 [&>*]:border-enamel-600 [&>*]:border-b xl:[&>*]:border-b-0 [&>*:not(:last-child)]:border-r">
        <Kpi label="Total memories" value={k?.total} note={k ? `+${k.created7d} in the last 7 days` : undefined} to="/memories" />
        <Kpi label="Active memories" value={k?.active} note={k ? `${Math.round((k.active / Math.max(1, k.total)) * 100)}% of stored` : undefined} to="/memories?status=active" />
        <Kpi label="AI agents" value={k?.agents} note={k ? `${k.agentsOnline} marked active` : undefined} to="/agents" />
        <Kpi label="Active projects" value={k?.projectsActive} note={k ? `${k.projects} in scope` : undefined} to="/projects" />
        <Kpi label="Total retrievals" value={k?.retrievals} note={k ? `${k.retrievals7d} in the last 7 days` : undefined} to="/traces" />
        <Kpi label="Superseded" value={k?.superseded} note="kept for history, not retrieved" to="/lifecycle" tone={k && k.superseded > 0 ? 'warn' : undefined} />
      </section>

      <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
        <Panel title="Memory growth" subtitle="Stored memories at the end of each day" actions={<Segmented label="Date range" value={range} options={RANGE_OPTIONS} onChange={setRange} />}>
          {series.error ? <ErrorState error={series.error} onRetry={series.reload} /> : series.data ? <GrowthChart data={sliceRange(series.data, range)} /> : <ChartSkeleton height={260} />}
        </Panel>
        <Panel title="Retrieval activity" subtitle="memory_search requests per day">
          {series.data ? <RetrievalChart data={sliceRange(series.data, range)} height={266} /> : <ChartSkeleton height={266} />}
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Memories by type" subtitle="Classified at ingestion">
          {o ? <TypeBars data={o.byType} /> : <ChartSkeleton height={170} />}
        </Panel>
        <Panel title="Importance distribution" subtitle="Engine-assigned importance score">
          {o ? <Histogram data={o.importanceBins} color="#C9702A" height={180} /> : <ChartSkeleton height={180} />}
        </Panel>
        <Panel title="Lifecycle distribution" subtitle="Current state of every memory">
          {o ? <StatusBars data={o.byStatus} /> : <ChartSkeleton height={170} />}
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
        <Panel
          title="Recent memory activity"
          subtitle="Latest decisions taken by the Memory Engine"
          flush
          actions={
            <Link to="/lifecycle" className="inline-flex items-center gap-1 text-xs font-semibold text-link hover:underline">
              All events <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        >
          {!o ? (
            <LoadingRows rows={6} cols={4} />
          ) : o.recent.length === 0 ? (
            <EmptyState title="No activity yet" body="Memory events appear here once agents start proposing memories." />
          ) : (
            <>
            <ul className="divide-y divide-enamel-600 sm:hidden">
              {o.recent.map((e) => {
                const m = dir.memories.get(e.memoryId);
                return (
                  <li key={e.id}>
                    <Link to={`/memories?id=${e.memoryId}`} className="row-hover flex flex-col gap-1.5 px-4 py-3">
                      <span className="flex items-center justify-between gap-2">
                        <RouteChip line={EVENT_META[e.kind].line} label={EVENT_META[e.kind].label} />
                        <span className="font-mono text-2xs text-ink-3">{timeAgo(e.at)}</span>
                      </span>
                      <span className="text-sm">
                        <span className="font-mono text-xs text-link">{e.memoryId || 'not stored'}</span> {m?.title ?? (e.memoryId ? '' : e.summary)}
                      </span>
                      <span className="text-xs text-ink-3">{dir.actorName(e.actorId)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[640px]">
                <thead className="border-b border-enamel-600">
                  <tr>
                    <th className="th">Memory</th>
                    <th className="th">Event</th>
                    <th className="th">Actor</th>
                    <th className="th text-right">When</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-enamel-600">
                  {o.recent.map((e) => {
                    const m = dir.memories.get(e.memoryId);
                    return (
                      <tr key={e.id} className="row-hover">
                        <td className="td max-w-[320px]">
                          {e.memoryId ? (
                            <Link to={`/memories?id=${e.memoryId}`} className="block">
                              <span className="font-mono text-xs text-link">{e.memoryId}</span>
                              <span className={cx('block truncate', m?.status === 'superseded' && 'text-ink-3 line-through decoration-[#E0463C] decoration-2')}>{m?.title}</span>
                            </Link>
                          ) : (
                            <Link to={`/lifecycle?event=${e.id}`} className="block">
                              <span className="font-mono text-xs text-ink-3">not stored</span>
                              <span className="block truncate text-ink-2">{e.summary}</span>
                            </Link>
                          )}
                        </td>
                        <td className="td">
                          <div className="flex flex-col items-start gap-1">
                            <RouteChip line={EVENT_META[e.kind].line} label={EVENT_META[e.kind].label} />
                            {e.to && e.kind !== 'created' && <StatusBadge status={e.to} />}
                          </div>
                        </td>
                        <td className="td text-ink-2">{dir.actorName(e.actorId)}</td>
                        <td className="td whitespace-nowrap text-right font-mono text-xs tnum text-ink-3">{timeAgo(e.at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}
        </Panel>

        <Panel
          title="Recently active agents"
          subtitle="Retrievals in the last 7 days"
          flush
          actions={
            <Link to="/agents" className="inline-flex items-center gap-1 text-xs font-semibold text-link hover:underline">
              All agents <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        >
          {!o ? (
            <LoadingRows rows={5} cols={2} />
          ) : (
            <ul className="divide-y divide-enamel-600">
              {o.agents.slice(0, 6).map((a) => (
                <li key={a.id}>
                  <Link to={`/agents?id=${a.id}`} className="row-hover flex items-center gap-3 px-4 py-3">
                    <Avatar initials={dir.users.get(a.ownerId)?.initials ?? '?'} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{a.name}</p>
                      <p className="truncate text-xs text-ink-3">
                        {dir.userName(a.ownerId)} · {timeAgo(a.lastActiveAt)}
                      </p>
                    </div>
                    <span className="hidden sm:inline-flex"><ConnectionStatus s={a.status} /></span>
                    <span className="w-10 text-right font-mono text-sm tnum">{a.recentRetrievals}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
        <Panel title="Project activity" subtitle="Shared vs personal memory per project" flush>
          {!o ? (
            <LoadingRows rows={3} cols={4} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px]">
                <thead className="border-b border-enamel-600">
                  <tr>
                    <th className="th">Project</th>
                    <th className="th text-right">Shared</th>
                    <th className="th text-right">Personal</th>
                    <th className="th text-right">Agents</th>
                    <th className="th text-right">Retrievals</th>
                    <th className="th text-right">Last activity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-enamel-600">
                  {o.projects.map((p) => (
                    <tr key={p.id} className="row-hover">
                      <td className="td">
                        <Link to={`/projects?id=${p.id}`} className="font-semibold hover:text-link">
                          {p.name}
                        </Link>
                        <span className="ml-2 text-xs capitalize text-ink-3">{p.status}</span>
                      </td>
                      <td className="td text-right font-mono tnum">{p.shared}</td>
                      <td className="td text-right font-mono tnum text-ink-2">{p.personal}</td>
                      <td className="td text-right font-mono tnum">{p.agentIds.length}</td>
                      <td className="td text-right font-mono tnum">{p.retrievals}</td>
                      <td className="td text-right font-mono text-xs tnum text-ink-3">{timeAgo(p.lastActivityAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel title="System health" subtitle="Storage and integration endpoints" flush>
          {infra.error ? <ErrorState error={infra.error} onRetry={infra.reload} /> : infra.data ? <SystemHealth items={infra.data} /> : <LoadingRows rows={5} cols={2} />}
        </Panel>
      </div>
    </div>
  );
}
