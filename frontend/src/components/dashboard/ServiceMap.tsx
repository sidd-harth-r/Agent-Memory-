import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import type { StationStats } from '../../services/overviewService';
import { LINES, type LineKey } from '../../utils/vocab';
import { cx, formatNumber } from '../../utils/format';

interface StationDef {
  id: string;
  line: LineKey;
  x: number;
  y: number;
  label: string;
  labelPos: 'above' | 'below';
  interchange?: boolean;
  metricLabel: string;
  description: string;
  link: { to: string; label: string };
}

const Y = { lifecycle: 50, ingestion: 125, retrieval: 205, sharing: 285 };

const STATIONS: StationDef[] = [
  { id: 'propose', line: 'ingestion', x: 70, y: Y.ingestion, label: 'Propose', labelPos: 'above', metricLabel: 'candidates submitted', description: 'Agents submit candidate memories through MCP memory_store or POST /v1/memories. The agent proposes; nothing is stored yet.', link: { to: '/lifecycle', label: 'Open lifecycle' } },
  { id: 'validate', line: 'ingestion', x: 175, y: Y.ingestion, label: 'Validate', labelPos: 'above', metricLabel: 'validated', description: 'Schema, length and PII checks. Invalid candidates are rejected before any scoring is spent on them.', link: { to: '/lifecycle', label: 'Open lifecycle' } },
  { id: 'classify', line: 'ingestion', x: 280, y: Y.ingestion, label: 'Classify', labelPos: 'above', metricLabel: 'classified', description: 'The engine assigns a memory type (architecture, decision, bug & fix…) and a personal or shared scope.', link: { to: '/memories', label: 'Browse memories' } },
  { id: 'score', line: 'ingestion', x: 385, y: Y.ingestion, label: 'Score', labelPos: 'above', metricLabel: 'scored', description: 'Importance and confidence are scored from 0 to 1. Both factors feed adaptive ranking later.', link: { to: '/analytics', label: 'Score distributions' } },
  { id: 'embed', line: 'ingestion', x: 510, y: 165, label: 'Embed', labelPos: 'below', interchange: true, metricLabel: 'embeddings (memories + queries)', description: 'Interchange: memories and search queries are embedded by the same model (bge-base-en-v1.5), so both lines pass through here.', link: { to: '/settings', label: 'Embedding settings' } },
  { id: 'dedupe', line: 'ingestion', x: 615, y: Y.ingestion, label: 'Dedupe', labelPos: 'above', metricLabel: 'duplicates & conflicts caught', description: 'Each candidate is compared with existing memories. Duplicates merge; conflicts are resolved by confidence and recency, or held for review.', link: { to: '/lifecycle', label: 'Duplicate & conflict events' } },
  { id: 'persist', line: 'ingestion', x: 700, y: Y.ingestion, label: 'Persist', labelPos: 'above', metricLabel: 'memories persisted', description: 'The persistence decision is made here: store, update, merge, reject or supersede. Each decision is recorded with its reason.', link: { to: '/lifecycle', label: 'Persistence decisions' } },
  { id: 'active', line: 'ingestion', x: 790, y: Y.ingestion, label: 'Active', labelPos: 'above', interchange: true, metricLabel: 'memories active now', description: 'Interchange with the Lifecycle line. Active memories are retrievable; from here they can be updated, superseded, consolidated or decay.', link: { to: '/memories?status=active', label: 'Active memories' } },
  { id: 'query', line: 'retrieval', x: 70, y: Y.retrieval, label: 'Query', labelPos: 'below', metricLabel: 'search requests', description: 'An agent asks a natural-language question through memory_search or POST /v1/memories/search.', link: { to: '/search', label: 'Try semantic search' } },
  { id: 'auth', line: 'retrieval', x: 175, y: Y.retrieval, label: 'Auth', labelPos: 'below', metricLabel: 'requests authorised', description: 'The agent identity and its project permissions are validated before any vectors are touched.', link: { to: '/agents', label: 'Agent permissions' } },
  { id: 'vector', line: 'retrieval', x: 600, y: Y.retrieval, label: 'Vector', labelPos: 'below', metricLabel: 'candidates from pgvector', description: 'pgvector HNSW cosine search returns the nearest candidates. This is where a conventional vector store would stop.', link: { to: '/traces', label: 'Inspect traces' } },
  { id: 'access', line: 'retrieval', x: 760, y: Y.retrieval, label: 'Access', labelPos: 'above', interchange: true, metricLabel: 'out-of-scope memories excluded', description: 'Interchange with the Sharing line. Personal memories of other users and projects the agent does not belong to are excluded.', link: { to: '/projects', label: 'Projects & scope' } },
  { id: 'rank', line: 'retrieval', x: 870, y: Y.retrieval, label: 'Rank', labelPos: 'below', metricLabel: 'ranked result sets', description: 'Adaptive ranking: similarity, importance, recency, confidence and access frequency, weighted. Superseded and decayed memories drop out here.', link: { to: '/search', label: 'See the score breakdown' } },
  { id: 'topk', line: 'retrieval', x: 980, y: Y.retrieval, label: 'Top-K', labelPos: 'below', metricLabel: 'memories delivered', description: 'The top K memories are returned with their full score breakdown, and the trace is written to MongoDB.', link: { to: '/traces', label: 'Retrieval traces' } },
  { id: 'agent', line: 'retrieval', x: 1110, y: Y.retrieval, label: 'Agent', labelPos: 'below', metricLabel: 'agents served', description: 'Results arrive back at the requesting agent, which can send memory_feedback to strengthen access frequency.', link: { to: '/agents', label: 'AI agents' } },
  { id: 'update', line: 'lifecycle', x: 925, y: Y.lifecycle, label: 'Update', labelPos: 'above', metricLabel: 'versioned updates', description: 'An edit creates a new version. Earlier versions are preserved, and the new content is re-embedded.', link: { to: '/lifecycle', label: 'Version history' } },
  { id: 'supersede', line: 'lifecycle', x: 1006, y: Y.lifecycle, label: 'Supersede', labelPos: 'above', metricLabel: 'memories superseded', description: 'A newer, sufficiently confident memory replaces an older one. The old one is kept for history but leaves retrieval.', link: { to: '/lifecycle', label: 'Supersession events' } },
  { id: 'consolidate', line: 'lifecycle', x: 1094, y: Y.lifecycle, label: 'Consolidate', labelPos: 'above', metricLabel: 'consolidations', description: 'Closely related memories merge into one stronger memory, which reduces redundancy.', link: { to: '/lifecycle', label: 'Consolidation history' } },
  { id: 'decay', line: 'lifecycle', x: 1172, y: Y.lifecycle, label: 'Decay', labelPos: 'above', metricLabel: 'memories decayed', description: 'Memories that are unimportant, never used and old fall below the retention threshold and stop being retrieved.', link: { to: '/lifecycle', label: 'Decay activity' } },
  { id: 'personal', line: 'sharing', x: 900, y: Y.sharing, label: 'Personal', labelPos: 'below', metricLabel: 'personal memories', description: "Visible only to the owner's own agents, even when tagged with a project.", link: { to: '/memories?scope=personal', label: 'Personal memories' } },
  { id: 'project', line: 'sharing', x: 1005, y: Y.sharing, label: 'Project', labelPos: 'below', metricLabel: 'shared project memories', description: 'Shared with every authorised member and agent of the project.', link: { to: '/projects', label: 'Projects' } },
  { id: 'team', line: 'sharing', x: 1110, y: Y.sharing, label: 'Team agents', labelPos: 'below', metricLabel: 'agents with project access', description: 'Agents belonging to different developers read the same shared knowledge base.', link: { to: '/agents', label: 'AI agents' } },
];

const PATHS: Record<LineKey, string> = {
  ingestion: `M70 ${Y.ingestion} H470 L510 165 L550 ${Y.ingestion} H790`,
  retrieval: `M70 ${Y.retrieval} H470 L510 165 L550 ${Y.retrieval} H1110`,
  lifecycle: `M790 ${Y.ingestion} L865 ${Y.lifecycle} H1172`,
  sharing: `M760 ${Y.retrieval} L840 ${Y.sharing} H1110`,
};

const DRAW_ORDER: LineKey[] = ['sharing', 'lifecycle', 'retrieval', 'ingestion'];

/** Stores sit at the end of spurs from the stations that write to them. */
const TERMINALS: { name: string; line: LineKey; cx: number; fromX: number; fromY: number; feeds: string }[] = [
  { name: 'MongoDB', line: 'retrieval', cx: 110, fromX: 70, fromY: Y.retrieval, feeds: 'Query: every search writes a retrieval trace' },
  { name: 'pgvector', line: 'retrieval', cx: 600, fromX: 600, fromY: Y.retrieval, feeds: 'Vector: cosine search over stored embeddings' },
  { name: 'PostgreSQL', line: 'ingestion', cx: 730, fromX: 700, fromY: Y.ingestion, feeds: 'Persist: records, permissions and versions' },
];

export function ServiceMap({ stats }: { stats: StationStats }) {
  const [line, setLine] = useState<LineKey | null>(null);
  const [stationId, setStationId] = useState<string>('rank');
  const station = STATIONS.find((s) => s.id === stationId)!;
  const dim = (l: LineKey) => line !== null && line !== l;

  const selectStation = (s: StationDef) => {
    setStationId(s.id);
    setLine(s.line);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-4 pt-3" role="group" aria-label="Highlight a line">
        {(Object.keys(LINES) as LineKey[]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setLine(line === k ? null : k)}
            aria-pressed={line === k}
            className={cx(
              'inline-flex h-7 items-center gap-2 rounded-[4px] border px-2.5 text-xs font-bold uppercase tracking-[0.06em] transition-[opacity,background]',
              line === k ? 'border-transparent' : 'border-enamel-500 bg-transparent text-ink-2 hover:text-porcelain',
              dim(k) && 'opacity-50',
            )}
            style={line === k ? { background: LINES[k].color, color: LINES[k].text } : undefined}
          >
            <span aria-hidden className="h-1 w-4 rounded-full" style={{ background: line === k ? LINES[k].text : LINES[k].color }} />
            {LINES[k].name}
          </button>
        ))}
        {line && (
          <button type="button" onClick={() => setLine(null)} className="ml-1 text-xs font-semibold text-link hover:underline">
            Show all lines
          </button>
        )}
      </div>

      {/* Phones: each line becomes a vertical route; same stations, same selection. */}
      <div className="flex flex-col gap-5 px-4 py-4 sm:hidden">
        {(Object.keys(LINES) as LineKey[])
          .filter((k) => line === null || line === k)
          .map((k) => (
            <div key={k}>
              <span className="inline-flex h-5 items-center rounded-[3px] px-1.5 text-[10.5px] font-bold uppercase tracking-[0.07em]" style={{ background: LINES[k].color, color: LINES[k].text }}>
                {LINES[k].name}
              </span>
              <ol className="relative ml-[7px] mt-2 border-l-[5px] pl-4" style={{ borderColor: LINES[k].color }}>
                {STATIONS.filter((s) => s.line === k).map((s) => (
                  <li key={s.id} className="relative">
                    <button type="button" onClick={() => selectStation(s)} className={cx('flex w-full items-center justify-between py-1.5 text-left', s.id === stationId && 'text-link')}>
                      <span
                        aria-hidden
                        className="absolute -left-[27px] h-[13px] w-[13px] rounded-full"
                        style={{ background: '#F2EFE6', border: `3px solid ${s.interchange ? '#0B1230' : LINES[k].color}`, boxShadow: s.id === stationId ? `0 0 0 3px ${LINES[k].color}` : undefined }}
                      />
                      <span className="station-name">{s.label}</span>
                      <span className="font-mono text-xs tnum text-ink-2">{formatNumber(stats[s.id] ?? 0)}</span>
                    </button>
                  </li>
                ))}
              </ol>
              {TERMINALS.filter((t) => t.line === k).map((t) => (
                <div key={t.name} className="ml-[7px] flex items-stretch">
                  <span aria-hidden className="w-[5px]" style={{ background: LINES[k].color }} />
                  <div className="ml-3 mt-1 flex-1 rounded border border-enamel-500 bg-enamel-750 px-3 py-2" style={{ boxShadow: `inset 0 4px 0 ${LINES[k].color}` }}>
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-bold">{t.name}</span>
                      <span className="font-mono text-2xs text-status-ok">live</span>
                    </span>
                    <span className="block text-xs text-ink-3">{t.feeds}</span>
                  </div>
                </div>
              ))}
            </div>
          ))}
      </div>

      <div className="hidden overflow-x-auto px-2 sm:block">
        <svg viewBox="0 0 1220 340" className="min-w-[860px]" role="img" aria-label="AgentMemory service map: ingestion, retrieval, lifecycle and sharing lines">
          {/* Store terminals */}
          <g aria-label="Storage terminals">
            {TERMINALS.map((t) => (
              <g key={t.name} style={{ opacity: dim(t.line) ? 0.25 : 1, transition: 'opacity .3s' }}>
                {/* spur in the feeding line's own ink, running into the terminus */}
                <path d={`M${t.fromX} ${t.fromY} V272`} stroke={LINES[t.line].color} strokeWidth={5} strokeLinecap="round" fill="none" />
                <rect x={t.cx - 58} y={272} width={116} height={40} rx={4} fill="#16234D" stroke="#33477E" />
                <rect x={t.cx - 58} y={272} width={116} height={5} rx={2} fill={LINES[t.line].color} />
                <text x={t.cx} y={292} textAnchor="middle" style={{ font: '700 11.5px Overpass', fill: '#F2EFE6' }}>
                  {t.name}
                </text>
                <text x={t.cx} y={306} textAnchor="middle" style={{ font: '400 10px "Overpass Mono"', fill: '#3CCB86' }}>
                  live
                </text>
              </g>
            ))}
          </g>
          {DRAW_ORDER.map((k) => (
            <path
              key={k}
              d={PATHS[k]}
              fill="none"
              stroke={LINES[k].color}
              strokeWidth={line === k ? 9 : 7}
              strokeLinejoin="round"
              strokeLinecap="round"
              style={{ opacity: dim(k) ? 0.18 : 1, transition: 'opacity .3s, stroke-width .3s' }}
            />
          ))}
          {STATIONS.map((s) => {
            const sel = s.id === stationId;
            const faded = dim(s.line) && !s.interchange;
            const labelY = s.labelPos === 'above' ? s.y - 32 : s.y + 30;
            const metaY = labelY + 14;
            return (
              <g
                key={s.id}
                role="button"
                tabIndex={0}
                aria-label={`${s.label}: ${formatNumber(stats[s.id] ?? 0)} ${s.metricLabel}`}
                onClick={() => selectStation(s)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), selectStation(s))}
                className="cursor-pointer outline-none [&:focus-visible>circle]:stroke-[#8DB3FA]"
                style={{ opacity: faded ? 0.3 : 1, transition: 'opacity .3s' }}
              >
                <circle cx={s.x} cy={s.y} r={22} fill="transparent" />
                {sel && <circle cx={s.x} cy={s.y} r={s.interchange ? 17 : 13} fill="none" stroke={LINES[s.line].color} strokeWidth={2} strokeDasharray="3 3" />}
                <circle cx={s.x} cy={s.y} r={s.interchange ? 11 : 7} fill="#F2EFE6" stroke={s.interchange ? '#0B1230' : LINES[s.line].color} strokeWidth={s.interchange ? 4 : 3.5} />
                <text x={s.x} y={labelY} textAnchor="middle" className="fill-porcelain" style={{ font: '700 11.5px Overpass', letterSpacing: '0.06em', textTransform: 'uppercase', stroke: '#121D42', strokeWidth: 6, paintOrder: 'stroke' }}>
                  {s.label.toUpperCase()}
                </text>
                <text x={s.x} y={metaY} textAnchor="middle" style={{ font: '400 11px "Overpass Mono"', fill: '#B9C1D9', stroke: '#121D42', strokeWidth: 6, paintOrder: 'stroke' }}>
                  {formatNumber(stats[s.id] ?? 0)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-col gap-3 border-t border-enamel-600 px-4 py-3 sm:flex-row sm:items-center sm:justify-between" aria-live="polite">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 inline-flex h-5 shrink-0 items-center rounded-[3px] px-1.5 text-[10.5px] font-bold uppercase tracking-[0.07em]" style={{ background: LINES[station.line].color, color: LINES[station.line].text }}>
            {station.label}
          </span>
          <p className="text-sm text-ink-2">
            <span className="font-mono tnum font-semibold text-porcelain">{formatNumber(stats[station.id] ?? 0)}</span> {station.metricLabel}. {station.description}
          </p>
        </div>
        <Link to={station.link.to} className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-link hover:underline">
          {station.link.label} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
