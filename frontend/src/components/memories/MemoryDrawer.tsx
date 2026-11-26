import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, Pencil, Trash2 } from 'lucide-react';
import type { Memory } from '../../types';
import { useApp } from '../../context/AppContext';
import { useAsync } from '../../hooks/useAsync';
import { useDirectory } from '../../hooks/useDirectory';
import { deleteMemory, getMemory, getMemoryEvents, sendFeedback } from '../../services/memoryService';
import { Drawer, ConfirmDialog } from '../common/Overlays';
import { Button } from '../common/Button';
import { EmptyState, ErrorState, KeyValue, LoadingRows } from '../common/Layout';
import { RouteColumn } from '../common/RouteLine';
import { RouteChip, ScopeBadge, ScoreBar, StatusBadge, TypeBadge } from '../common/Badges';
import { MemoryFormDialog } from './MemoryFormDialog';
import { EVENT_META, LINES, STATUS_META } from '../../utils/vocab';
import { formatDateTime, formatFull, timeAgo } from '../../utils/format';

function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="border-b border-enamel-600 px-5 py-5 last:border-0">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="label-caps">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function MemoryDrawer({ id, onClose, onNavigate, siblings }: { id: string; onClose: () => void; onNavigate: (id: string) => void; siblings?: string[] }) {
  const { notify } = useApp();
  const dir = useDirectory();
  const mem = useAsync(() => getMemory(id), [id]);
  const events = useAsync(() => getMemoryEvents(id), [id]);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const m: Memory | undefined = mem.data;
  const pos = siblings?.indexOf(id) ?? -1;

  const doDelete = async () => {
    setDeleting(true);
    try {
      await deleteMemory(id);
      notify({ tone: 'success', title: `${id} deleted`, body: 'It no longer appears in retrieval. Its versions are kept for audit.' });
      setConfirm(false);
    } catch (e) {
      notify({ tone: 'error', title: 'Delete failed', body: e instanceof Error ? e.message : String(e) });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <Drawer
        onClose={onClose}
        title={m ? <span className={m.status === 'superseded' ? 'text-ink-2 line-through decoration-[#E0463C] decoration-2' : ''}>{m.title}</span> : id}
        subtitle={
          m && (
            <>
              <span className="font-mono text-link">{m.id}</span>
              <StatusBadge status={m.status} />
              <TypeBadge type={m.type} />
              <ScopeBadge scope={m.scope} />
            </>
          )
        }
        actions={
          siblings && pos >= 0 ? (
            <>
              <button type="button" disabled={pos <= 0} onClick={() => onNavigate(siblings[pos - 1])} className="rounded p-1.5 text-ink-3 hover:bg-enamel-700 hover:text-porcelain disabled:opacity-30" aria-label="Previous memory">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button type="button" disabled={pos >= siblings.length - 1} onClick={() => onNavigate(siblings[pos + 1])} className="rounded p-1.5 text-ink-3 hover:bg-enamel-700 hover:text-porcelain disabled:opacity-30" aria-label="Next memory">
                <ChevronRight className="h-4 w-4" />
              </button>
            </>
          ) : undefined
        }
      >
        {mem.error ? (
          <ErrorState error={mem.error} onRetry={mem.reload} />
        ) : !m ? (
          <LoadingRows rows={8} cols={2} />
        ) : (
          <div>
            {m.status === 'superseded' && m.supersededBy && (
              <div className="mx-5 mt-5 flex items-center justify-between gap-3 rounded-md border border-[#E0463C]/50 bg-[#E0463C]/10 px-3 py-2.5 text-sm">
                <span>Superseded and excluded from adaptive retrieval.</span>
                <button type="button" onClick={() => onNavigate(m.supersededBy!)} className="inline-flex items-center gap-1 font-semibold text-link hover:underline">
                  Open {m.supersededBy} <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            {m.supersedes && (
              <div className="mx-5 mt-5 flex items-center justify-between gap-3 rounded-md border border-[#C98500]/50 bg-[#C98500]/10 px-3 py-2.5 text-sm">
                <span>This memory supersedes an older decision.</span>
                <button type="button" onClick={() => onNavigate(m.supersedes!)} className="inline-flex items-center gap-1 font-semibold text-link hover:underline">
                  Open {m.supersedes} <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <Section
              title="Content"
              aside={
                m.status !== 'deleted' && (
                  <div className="flex gap-2">
                    <Button size="sm" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditing(true)}>
                      Edit
                    </Button>
                    <Button size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setConfirm(true)}>
                      Delete
                    </Button>
                  </div>
                )
              }
            >
              <p className="max-w-[70ch] whitespace-pre-line text-[15px] leading-relaxed text-porcelain">{m.content}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {m.tags.map((t) => (
                  <span key={t} className="rounded border border-enamel-500 px-1.5 py-0.5 font-mono text-2xs text-ink-2">
                    {t}
                  </span>
                ))}
              </div>
            </Section>

            <Section title="Scores">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-ink-2">Importance</span>
                  <ScoreBar value={m.importance} color="#C9702A" width="w-28" />
                </div>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-ink-2">Confidence</span>
                  <ScoreBar value={m.confidence} color="#D55181" width="w-28" />
                </div>
              </div>
              <p className="mt-3 font-mono text-2xs text-ink-3">
                importance {m.importanceSource === 'provided' ? 'provided' : 'computed'} (engine {m.importanceComputed?.toFixed(2)}) · confidence {m.confidenceProvided != null ? `provided ${m.confidenceProvided.toFixed(2)}` : 'computed'} (engine {m.confidenceComputed?.toFixed(2)}) · type {m.typeSource}
              </p>
              {m.status !== 'deleted' && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-ink-3">Feedback:</span>
                  {(['useful', 'not_useful', 'outdated', 'incorrect'] as const).map((sig) => (
                    <Button
                      key={sig}
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        try {
                          const r = await sendFeedback(m.id, sig);
                          notify({ tone: 'success', title: `Feedback recorded: ${sig.replace('_', ' ')}`, body: `Confidence is now ${r.confidence.toFixed(2)}.` });
                          mem.reload();
                        } catch (e) {
                          notify({ tone: 'error', title: 'Feedback failed', body: e instanceof Error ? e.message : String(e) });
                        }
                      }}
                    >
                      {sig.replace('_', ' ')}
                    </Button>
                  ))}
                </div>
              )}
            </Section>

            <Section title="Details">
              <KeyValue
                items={[
                  { k: 'Memory ID', v: <span className="font-mono">{m.id}</span> },
                  { k: 'Version', v: <span className="font-mono">v{m.version}</span> },
                  { k: 'Created', v: <span className="font-mono text-xs">{formatFull(m.createdAt)}</span> },
                  { k: 'Last updated', v: <span className="font-mono text-xs">{formatFull(m.updatedAt)}</span> },
                  { k: 'Owner', v: dir.userName(m.ownerId) },
                  { k: 'Source agent', v: <Link className="text-link hover:underline" to={`/agents?id=${m.agentId}`}>{dir.agentName(m.agentId)}</Link> },
                  { k: 'Project', v: m.projectId ? <Link className="text-link hover:underline" to={`/projects?id=${m.projectId}`}>{dir.projectName(m.projectId)}</Link> : 'None' },
                  { k: 'Retrieved', v: <span className="font-mono">{m.accessCount} times</span> },
                ]}
              />
            </Section>

            <Section title="Related memories">
              {m.relatedIds.length === 0 ? (
                <p className="text-sm text-ink-3">No related memories are linked.</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {m.relatedIds.map((rid) => {
                    const r = dir.memories.get(rid);
                    return (
                      <li key={rid}>
                        <button type="button" onClick={() => onNavigate(rid)} className="flex w-full items-center gap-3 rounded-md border border-enamel-600 px-3 py-2 text-left hover:border-enamel-500 hover:bg-enamel-750">
                          <span className="font-mono text-xs text-link">{rid}</span>
                          <span className="min-w-0 flex-1 truncate text-sm">{r?.title ?? 'Unknown memory'}</span>
                          {r && <StatusBadge status={r.status} />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Section>

            <Section title={`Versions (${m.versions.length})`}>
              <RouteColumn
                color={LINES.lifecycle.color}
                stops={[...m.versions].reverse().map((v, i) => ({
                  key: String(v.version),
                  color: LINES.lifecycle.color,
                  hollow: i > 0,
                  title: `v${v.version} · ${v.note}`,
                  time: formatDateTime(v.changedAt),
                  body: (
                    <>
                      <span className="text-xs text-ink-3">by {dir.actorName(v.changedBy)}</span>
                      {i > 0 && v.content && <p className="mt-1 text-ink-2">{v.content}</p>}
                    </>
                  ),
                }))}
              />
            </Section>

            <Section title="Lifecycle history">
              {events.data ? (
                events.data.length === 0 ? (
                  <p className="text-sm text-ink-3">No events recorded.</p>
                ) : (
                  <RouteColumn
                    color={LINES.ingestion.color}
                    stops={[...events.data]
                      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
                      .map((e) => ({
                        key: e.id,
                        color: LINES[EVENT_META[e.kind].line].color,
                        hollow: e.to ? STATUS_META[e.to].hollow : false,
                        title: (
                          <span className="inline-flex flex-wrap items-center gap-2">
                            <RouteChip line={EVENT_META[e.kind].line} label={EVENT_META[e.kind].label} />
                            {e.memoryId !== m.id && <span className="font-mono text-xs text-ink-3">on {e.memoryId}</span>}
                          </span>
                        ),
                        time: formatDateTime(e.at),
                        body: (
                          <>
                            {e.summary}
                            {e.decision && <span className="block text-xs text-ink-3">Decision: {e.decision}</span>}
                          </>
                        ),
                      }))}
                  />
                )
              ) : (
                <LoadingRows rows={3} cols={2} />
              )}
            </Section>

            <Section title={`Access history (${m.accessHistory.length})`}>
              {m.accessHistory.length === 0 ? (
                <EmptyState title="Never retrieved" body="No agent has received this memory in a search result yet." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[440px]">
                    <thead>
                      <tr className="border-b border-enamel-600">
                        <th className="th pl-0">Agent</th>
                        <th className="th">Rank</th>
                        <th className="th">Trace</th>
                        <th className="th text-right">When</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-enamel-600">
                      {m.accessHistory.slice(0, 10).map((a) => (
                        <tr key={`${a.traceId}`}>
                          <td className="td pl-0">{dir.actorName(a.agentId)}</td>
                          <td className="td font-mono tnum">#{a.rank}</td>
                          <td className="td">
                            <Link to={`/traces?id=${a.traceId}`} className="font-mono text-xs text-link hover:underline">
                              {a.traceId}
                            </Link>
                          </td>
                          <td className="td text-right font-mono text-xs text-ink-3">{timeAgo(a.at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {m.accessHistory.length > 10 && <p className="mt-2 text-xs text-ink-3">Showing the 10 most recent of {m.accessHistory.length} retrievals.</p>}
                </div>
              )}
            </Section>
          </div>
        )}
      </Drawer>
      {editing && m && <MemoryFormDialog memory={m} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
      {confirm && m && (
        <ConfirmDialog
          title={`Delete ${m.id}?`}
          confirmLabel="Delete memory"
          loading={deleting}
          onClose={() => setConfirm(false)}
          onConfirm={doDelete}
          body={
            <>
              <p className="text-porcelain">“{m.title}”</p>
              <p className="mt-2">The memory stops being returned to agents. Its metadata and versions are kept for audit. Deletion is a soft delete: the record stays in PostgreSQL for audit.</p>
            </>
          }
        />
      )}
    </>
  );
}
