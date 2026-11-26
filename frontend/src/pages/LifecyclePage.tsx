import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import type { LifecycleEvent } from '../types';
import { useApp } from '../context/AppContext';
import { useAsync } from '../hooks/useAsync';
import { useDirectory } from '../hooks/useDirectory';
import { getEvent, listEvents } from '../services/observabilityService';
import { getMemory, getMemoryEvents, listConflicts, resolveConflict, type Conflict } from '../services/memoryService';
import { getOverview } from '../services/overviewService';
import { Button } from '../components/common/Button';
import { EmptyState, ErrorState, KeyValue, LoadingRows, PageHeader, Pagination, Panel, Segmented } from '../components/common/Layout';
import { Drawer } from '../components/common/Overlays';
import { DemoBadge, RouteChip, StationDot, StatusBadge } from '../components/common/Badges';
import { RouteColumn, RouteLine, type Stop } from '../components/common/RouteLine';
import { EVENT_META, LINES, STATUS_META, STATUS_ORDER } from '../utils/vocab';
import { cx, formatDateTime, formatFull, timeAgo } from '../utils/format';

const PIPELINE = [
  { key: 'created', station: 'propose', label: 'Candidate', text: 'An agent proposes a memory via POST /api/v1/memories (MCP memory_store in Milestone 5). Proposal is not storage.' },
  { key: 'validated', station: 'validate', label: 'Validation', text: 'Length and content checks plus secret detection. Content containing credentials is rejected and never stored.' },
  { key: 'classified', station: 'classify', label: 'Classification', text: 'The engine keeps a provided type or infers one (architecture, decision, bug & fix, procedure, research, preference).' },
  { key: 'scored', station: 'score', label: 'Scoring', text: 'Importance from the type rubric and text signals; confidence from evidence, hedging and source. Provided values are stored separately.' },
  { key: 'embedded', station: 'score', label: 'Embedding', text: 'BAAI/bge-small-en-v1.5 produces a 384-dimension vector, stored in pgvector with the model name.' },
  { key: 'dupcheck', station: 'dedupe', label: 'Duplicate / conflict', text: 'Cosine ≥ 0.92 nominates a duplicate; word overlap must confirm before merging. Different concrete values on the same subject flag a conflict.' },
  { key: 'decision', station: 'persist', label: 'Persistence decision', text: 'Store, merge, reject, supersede, or hold for review. Each decision is recorded with its reason.' },
  { key: 'persisted', station: 'active', label: 'Active memory', text: 'Retrievable by authorised agents; from here a memory can be updated, superseded, consolidated or decay.' },
];

type Tab = 'notable' | 'all' | 'duplicates' | 'conflicts' | 'consolidation' | 'decay' | 'versions';
const TABS: { value: Tab; label: string }[] = [
  { value: 'notable', label: 'Notable' },
  { value: 'all', label: 'All transitions' },
  { value: 'duplicates', label: 'Duplicates' },
  { value: 'conflicts', label: 'Conflicts' },
  { value: 'consolidation', label: 'Consolidation' },
  { value: 'decay', label: 'Decay' },
  { value: 'versions', label: 'Versions' },
];

function EventDrawer({ ev, onClose, onOpen }: { ev: LifecycleEvent; onClose: () => void; onOpen: (id: string) => void }) {
  const dir = useDirectory();
  const m = ev.memoryId ? dir.memories.get(ev.memoryId) : undefined;
  const related = ev.relatedMemoryId ? dir.memories.get(ev.relatedMemoryId) : undefined;
  const history = useAsync(() => (ev.memoryId ? getMemoryEvents(ev.memoryId) : Promise.resolve([] as LifecycleEvent[])), [ev.memoryId]);
  return (
    <Drawer
      title={EVENT_META[ev.kind]?.label ?? ev.kind}
      subtitle={
        <>
          <RouteChip line={EVENT_META[ev.kind]?.line ?? 'ingestion'} />
          <span>{formatDateTime(ev.at)}</span>
          {ev.isSeed && <span className="text-ink-3">seeded record</span>}
        </>
      }
      onClose={onClose}
    >
      <section className="border-b border-enamel-600 px-5 py-5">
        <p className="text-[15px] leading-relaxed">{ev.summary}</p>
        {ev.detail && <p className="mt-2 max-w-[70ch] text-sm text-ink-2">{ev.detail}</p>}
        {ev.decision && (
          <div className="mt-4 rounded-md border border-enamel-500 bg-enamel-800 px-3 py-2.5">
            <span className="label-caps block">Engine decision</span>
            <span className="text-sm font-semibold">{ev.decision}</span>
          </div>
        )}
      </section>
      <section className="border-b border-enamel-600 px-5 py-5">
        <KeyValue
          items={[
            {
              k: 'Memory',
              v: ev.memoryId ? (
                <Link className="text-link hover:underline" to={`/memories?id=${ev.memoryId}`}>
                  {ev.memoryId} · {m?.title}
                </Link>
              ) : (
                'Candidate was not stored'
              ),
            },
            { k: 'Actor', v: dir.actorName(ev.actorId) },
            { k: 'Transition', v: ev.from || ev.to ? <span className="inline-flex items-center gap-2">{ev.from ? <StatusBadge status={ev.from} /> : '—'} <ArrowRight className="h-3.5 w-3.5 text-ink-3" /> {ev.to ? <StatusBadge status={ev.to} /> : '—'}</span> : 'No state change' },
            { k: 'Similarity', v: ev.similarity != null ? <span className="font-mono">{ev.similarity.toFixed(2)}</span> : '—' },
            { k: 'Related memory', v: ev.relatedMemoryId ? <Link className="text-link hover:underline" to={`/memories?id=${ev.relatedMemoryId}`}>{ev.relatedMemoryId} · {related?.title}</Link> : '—' },
            { k: 'Recorded', v: <span className="font-mono text-xs">{formatFull(ev.at)}</span> },
          ]}
        />
      </section>
      {ev.memoryId && (
        <section className="px-5 py-5">
          <h3 className="label-caps mb-3">Full history of {ev.memoryId}</h3>
          {!history.data ? (
            <LoadingRows rows={4} cols={2} />
          ) : (
            <RouteColumn
              color={LINES.ingestion.color}
              stops={history.data.map((e) => ({
                key: e.id,
                color: LINES[EVENT_META[e.kind]?.line ?? 'ingestion'].color,
                hollow: e.id !== ev.id,
                title: (
                  <button type="button" onClick={() => onOpen(e.id)} className={cx('text-left hover:text-link', e.id === ev.id && 'text-link')}>
                    {EVENT_META[e.kind]?.label ?? e.kind}
                    {e.memoryId !== ev.memoryId && e.memoryId && <span className="ml-2 font-mono text-xs text-ink-3">on {e.memoryId}</span>}
                  </button>
                ),
                time: formatDateTime(e.at),
                body: e.summary,
              }))}
            />
          )}
        </section>
      )}
    </Drawer>
  );
}

/** One memory's version line, with what it superseded or consolidated struck through beneath. */
function ChainCard({ code, predecessors }: { code: string; predecessors: { id: string; title: string; statusChangedAt: string; kind: 'superseded' | 'consolidated' }[] }) {
  const m = useAsync(() => getMemory(code), [code]);
  if (!m.data) return <LoadingRows rows={2} cols={2} />;
  const mem = m.data;
  const stops: Stop[] = [
    ...[...mem.versions].reverse().map((v, i) => ({
      key: `${mem.id}-v${v.version}`,
      color: LINES.lifecycle.color,
      hollow: i > 0,
      title: (
        <Link to={`/memories?id=${mem.id}`} className="hover:text-link">
          <span className="font-mono text-xs text-link">{mem.id}</span> v{v.version} {i === 0 && `· ${mem.title}`}
        </Link>
      ),
      time: formatDateTime(v.changedAt),
      body: <span className="text-xs">{v.note}</span>,
    })),
    ...predecessors.map((p) => ({
      key: p.id,
      color: STATUS_META[p.kind].color,
      hollow: true,
      struck: true,
      title: (
        <Link to={`/memories?id=${p.id}`}>
          {p.id} · {p.title}
        </Link>
      ),
      time: formatDateTime(p.statusChangedAt),
      body: <span className="text-xs">{p.kind === 'superseded' ? `Superseded by ${mem.id}; kept for history` : `Consolidated into ${mem.id}`}</span>,
    })),
  ];
  return <RouteColumn color={LINES.lifecycle.color} stops={stops} />;
}

function OpenConflicts() {
  const { notify } = useApp();
  const res = useAsync(() => listConflicts('open'), []);
  const [busy, setBusy] = useState<string | null>(null);
  const act = async (c: Conflict, action: 'supersede' | 'reject_new' | 'keep_both') => {
    setBusy(c.id);
    try {
      await resolveConflict(c.id, action);
      notify({ tone: 'success', title: 'Conflict resolved', body: `${c.existingMemory}: ${action.replace('_', ' ')}` });
    } catch (e) {
      notify({ tone: 'error', title: 'Could not resolve the conflict', body: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  };
  if (!res.data || res.data.length === 0) return null;
  return (
    <Panel title={`Open conflicts (${res.data.length})`} subtitle="Held for review: nothing was overwritten. The owner of the existing memory or a project maintainer decides." flush>
      <ul className="divide-y divide-enamel-600">
        {res.data.map((c) => (
          <li key={c.id} className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center">
            <div className="min-w-0 flex-1">
              <p className="text-sm">
                <Link to={`/memories?id=${c.newMemory}`} className="font-mono text-link">{c.newMemory ?? 'candidate'}</Link> vs{' '}
                <Link to={`/memories?id=${c.existingMemory}`} className="font-mono text-link">{c.existingMemory}</Link>
                <span className="ml-2 font-mono text-xs text-ink-3">cosine {c.similarity.toFixed(2)}</span>
              </p>
              <p className="mt-0.5 text-xs text-ink-2">{c.reason}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="primary" loading={busy === c.id} onClick={() => act(c, 'supersede')}>Supersede old</Button>
              <Button size="sm" onClick={() => act(c, 'keep_both')} disabled={busy === c.id}>Keep both</Button>
              <Button size="sm" variant="danger" onClick={() => act(c, 'reject_new')} disabled={busy === c.id}>Reject new</Button>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export default function LifecyclePage() {
  const { projectId } = useApp();
  const dir = useDirectory();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>('notable');
  const [stage, setStage] = useState('dupcheck');
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [tab, projectId]);
  const events = useAsync(() => listEvents({ project: projectId, group: tab, page, pageSize: 12 }), [projectId, tab, page]);
  const overview = useAsync(() => getOverview(projectId), [projectId]);
  const eventId = params.get('event');
  const open = useAsync(() => (eventId ? getEvent(eventId) : Promise.resolve(null)), [eventId]);

  const memories = useMemo(() => Array.from(dir.memories.values()).filter((m) => projectId === 'all' || m.projectId === projectId), [dir, projectId]);
  const stateCounts = STATUS_ORDER.map((s) => ({ s, n: memories.filter((m) => m.status === s).length }));
  const st = overview.data?.stations ?? {};
  const pipeCounts: Record<string, number | undefined> = {
    created: st.propose, validated: st.validate, classified: st.classify, scored: st.score, embedded: st.score,
    dupcheck: st.dedupe, decision: st.persist !== undefined ? (st.persist ?? 0) + (st.dedupe ?? 0) : undefined, persisted: st.active,
  };
  const sel = PIPELINE.find((p) => p.key === stage)!;

  // Version chains: memories that have newer versions, or that superseded / consolidated others.
  const chains = useMemo(() => {
    const preds = new Map<string, { id: string; title: string; statusChangedAt: string; kind: 'superseded' | 'consolidated' }[]>();
    for (const m of memories) {
      const target = m.supersededBy ?? m.consolidatedInto;
      if (target) preds.set(target, [...(preds.get(target) ?? []), { id: m.id, title: m.title, statusChangedAt: m.statusChangedAt ?? m.createdAt, kind: m.supersededBy ? 'superseded' : 'consolidated' }]);
    }
    const heads = memories.filter((m) => m.version > 1 || preds.has(m.id)).sort((a, b) => (b.statusChangedAt ?? b.createdAt).localeCompare(a.statusChangedAt ?? a.createdAt));
    return heads.slice(0, 8).map((h) => ({ code: h.id, predecessors: preds.get(h.id) ?? [] }));
  }, [memories]);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Memory Lifecycle"
        description="AgentMemory decides what happens to every proposed memory: whether it is stored, merged, superseded, consolidated or left to decay. Every decision is recorded with its reason."
        meta={<DemoBadge />}
      />

      <Panel title="Lifecycle states" subtitle="Where every memory you can see currently sits">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-enamel-600 bg-enamel-600 sm:grid-cols-4 xl:grid-cols-8">
          {stateCounts.map(({ s, n }) => (
            <Link key={s} to={`/memories?status=${s}`} className="flex flex-col gap-1.5 bg-enamel-800 px-3 py-3 transition-colors hover:bg-enamel-750" title={STATUS_META[s].description}>
              <span className="flex items-center gap-2 text-xs font-semibold">
                <StationDot color={STATUS_META[s].color} hollow={STATUS_META[s].hollow} />
                {STATUS_META[s].label}
              </span>
              <span className="font-mono text-xl font-semibold tnum">{n}</span>
              <span className="text-2xs leading-snug text-ink-3">{STATUS_META[s].description}</span>
            </Link>
          ))}
        </div>
      </Panel>

      <Panel
        title={
          <span className="inline-flex items-center gap-2">
            <RouteChip line="ingestion" /> From proposal to active memory
          </span>
        }
        subtitle="Select a station. Counts are recorded engine events."
      >
        <RouteLine
          ariaLabel="Ingestion pipeline"
          color={LINES.ingestion.color}
          selectedKey={stage}
          onSelect={setStage}
          stations={PIPELINE.map((p) => ({ key: p.key, label: p.label, state: 'done', interchange: p.key === 'embedded' || p.key === 'decision', meta: pipeCounts[p.key] ?? '…' }))}
        />
        <div className="mt-4 flex flex-col gap-1 rounded-md border border-enamel-600 bg-enamel-850 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-3">
          <span className="text-sm font-bold">{sel.label}</span>
          <span className="text-sm text-ink-2">{sel.text}</span>
        </div>
      </Panel>

      <OpenConflicts />

      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Panel title="Lifecycle events" subtitle="Select an event to see the engine’s reasoning" flush>
          <div className="overflow-x-auto border-b border-enamel-600 px-4 py-3">
            <Segmented label="Event category" value={tab} onChange={setTab} options={TABS} />
          </div>
          {events.error ? (
            <ErrorState error={events.error} onRetry={events.reload} />
          ) : !events.data ? (
            <LoadingRows rows={8} cols={4} />
          ) : events.data.items.length === 0 ? (
            <EmptyState title="No events in this category" body="Switch the project selector to All projects or pick another category." />
          ) : (
            <>
              <ul className={cx('divide-y divide-enamel-600 transition-opacity', events.loading && 'opacity-60')}>
                {events.data.items.map((e) => (
                  <li key={e.id}>
                    <button type="button" onClick={() => setParams({ event: e.id })} className={cx('grid w-full grid-cols-[120px_1fr] gap-3 px-4 py-3 text-left transition-colors hover:bg-enamel-750 sm:grid-cols-[132px_1fr_auto]', eventId === e.id && 'bg-enamel-750')}>
                      <RouteChip line={EVENT_META[e.kind]?.line ?? 'ingestion'} label={EVENT_META[e.kind]?.label ?? e.kind} className="mt-0.5 w-full justify-center" />
                      <span className="min-w-0">
                        <span className="font-mono text-xs text-link">{e.memoryId || 'not stored'}</span>
                        <span className="block text-sm">{e.summary}</span>
                        {e.decision && <span className="block text-xs text-ink-3">{e.decision}</span>}
                      </span>
                      <span className="col-start-2 font-mono text-2xs text-ink-3 sm:col-start-3 sm:text-right">
                        {timeAgo(e.at)}
                        <span className="block">{dir.actorName(e.actorId)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <Pagination page={page} pageSize={12} total={events.data.total} onPage={setPage} />
            </>
          )}
        </Panel>

        <Panel
          title={
            <span className="inline-flex items-center gap-2">
              <RouteChip line="lifecycle" /> Version and supersession history
            </span>
          }
          subtitle="Nothing is erased: old versions stay, struck through"
        >
          {chains.length === 0 ? (
            <EmptyState title="No versioned memories in this scope" />
          ) : (
            <div className="flex flex-col gap-6">
              {chains.map((c) => (
                <ChainCard key={c.code} code={c.code} predecessors={c.predecessors} />
              ))}
            </div>
          )}
        </Panel>
      </div>

      {open.data && <EventDrawer key={open.data.id} ev={open.data} onClose={() => setParams({})} onOpen={(id) => setParams({ event: id })} />}
    </div>
  );
}
