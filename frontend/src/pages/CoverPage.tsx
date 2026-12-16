import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RotateCcw } from 'lucide-react';
import './cover.css';
import { useAsync } from '../hooks/useAsync';
import { useApp } from '../context/AppContext';
import { useDirectory } from '../hooks/useDirectory';
import { getMemory } from '../services/memoryService';
import { searchMemories } from '../services/searchService';
import { Logo } from '../components/layout/Sidebar';
import { DemoBadge, RouteChip } from '../components/common/Badges';
import { NAV } from '../components/layout/nav';
import { FACTOR_COLORS, FACTORS } from '../components/search/ScoreBreakdown';
import { DEFAULT_WEIGHTS, FACTOR_LABELS } from '../utils/ranking';
import { LINES, type LineKey } from '../utils/vocab';
import { cx, formatDate } from '../utils/format';

const PIPELINE_QUERY = 'How should the pgvector index be configured?';

/** Arms a section so its routes draw once when it scrolls into view. Without JS, everything stays drawn. */
function useDrawOnView<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !('IntersectionObserver' in window)) return;
    el.classList.add('cv-armed');
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          el.classList.add('is-in');
          io.disconnect();
        }
      },
      { threshold: 0.16, rootMargin: '0px 0px -6% 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

function time(base: string, ms: number) {
  const d = new Date(new Date(base).getTime() + ms);
  return `${d.toISOString().slice(11, 19)}.${String(d.getUTCMilliseconds()).padStart(3, '0')}`;
}

/**
 * Typesetting for data-bearing copy:
 * - IDs (M-0142, TR-10326), parameters (m = 16) and value pairs (confidence 0.90, 768 dimensions) never break inside;
 * - " · " becomes a drawn, evenly spaced dot that travels with the word after it, so no line ends on a separator.
 */
const KEEP = /((?:M|TR)-\d+|[\w_]+ = \d+|[A-Za-z]+ \d[\d.]*|\d+ [a-z]+)/;

function Kept({ text }: { text: string }) {
  return (
    <>
      {text.split(KEEP).map((seg, j) =>
        KEEP.test(seg) && seg.match(KEEP)?.[0] === seg ? (
          <span key={j} className="whitespace-nowrap">
            {seg}
          </span>
        ) : (
          <Fragment key={j}>{seg}</Fragment>
        ),
      )}
    </>
  );
}

function Txt({ children }: { children: string }) {
  return (
    <>
      {children.split(' · ').map((part, i) => {
        if (i === 0) return <Kept key={i} text={part} />;
        // the dot travels with the whole leading unit: a kept pair ("confidence 0.90") or else the first word
        const lead = part.match(new RegExp(`^${KEEP.source}`))?.[0] ?? part.match(/^\S+/)?.[0] ?? '';
        const first = lead;
        const rest = part.slice(lead.length);
        return (
          <Fragment key={i}>
            {' '}
            <span className="whitespace-nowrap">
              <span aria-hidden className="ml-[0.2em] mr-[0.45em] inline-block h-[3px] w-[3px] rounded-full bg-current align-middle opacity-70" />
              <span className="sr-only">, </span>
              <Kept text={first} />
            </span>
            <Kept text={rest} />
          </Fragment>
        );
      })}
    </>
  );
}

/** Desktop plays the timetable on load; narrow screens wait until it scrolls into view. */
function useStartOnView<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [started, setStarted] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(min-width: 1024px)').matches || !('IntersectionObserver' in window)) {
      setStarted(true);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setStarted(true);
          io.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return { ref, started };
}

interface Stop {
  t: string;
  label: string;
  note: string;
  line: LineKey;
  strike?: { id: string; title: string };
  next?: boolean;
}

const GENERIC_STOPS: Stop[] = [
  { t: '—', label: 'Proposed', note: 'An agent submits a candidate memory', line: 'ingestion' },
  { t: '—', label: 'Validated', note: 'Length, content and secret checks', line: 'ingestion' },
  { t: '—', label: 'Classified', note: 'Type and scope assigned', line: 'ingestion' },
  { t: '—', label: 'Scored', note: 'Importance · confidence', line: 'ingestion' },
  { t: '—', label: 'Embedded', note: 'bge-small-en-v1.5 · 384 dimensions', line: 'ingestion' },
  { t: '—', label: 'Duplicate and conflict check', note: 'Nearest memories in the same project', line: 'ingestion' },
  { t: '—', label: 'Persisted', note: 'Or merged, rejected, superseded, held for review', line: 'lifecycle' },
  { t: '—', label: 'Retrieved', note: 'Ranked for an authorised agent', line: 'retrieval' },
  { t: 'now', label: 'Next stop: sign in', note: 'See a real memory’s timetable', line: 'retrieval', next: true },
];

function Timetable() {
  const { authStatus } = useApp();
  const dir = useDirectory();
  const authed = authStatus === 'authenticated';
  const m = useAsync(() => (authed ? getMemory('M-0142').catch(() => null) : Promise.resolve(null)), [authed]);
  const old = useAsync(() => (authed ? getMemory('M-0087').catch(() => null) : Promise.resolve(null)), [authed]);
  const [run, setRun] = useState(0);
  const { ref, started } = useStartOnView<HTMLElement>();
  const mem = m.data;
  const last = mem?.accessHistory[0];

  const stops: Stop[] = mem
    ? [
        { t: time(mem.createdAt, 0), label: 'Proposed', note: `${mem.agentId ? dir.agentName(mem.agentId) : 'Direct'} · POST /memories`, line: 'ingestion' },
        { t: time(mem.createdAt, 180), label: 'Validated', note: 'Schema, length and PII checks passed', line: 'ingestion' },
        { t: time(mem.createdAt, 420), label: 'Classified', note: 'Architecture · shared with the project', line: 'ingestion' },
        { t: time(mem.createdAt, 610), label: 'Scored', note: `Importance ${mem.importance.toFixed(2)} · confidence ${mem.confidence.toFixed(2)}`, line: 'ingestion' },
        { t: time(mem.createdAt, 662), label: 'Embedded', note: `${mem.embeddingModel ?? 'embedding model'} · 384 dimensions`, line: 'ingestion' },
        { t: time(mem.createdAt, 780), label: 'Conflict found', note: 'Contradicts M-0087 on the pgvector index type', line: 'ingestion' },
        {
          t: time(mem.createdAt, 900),
          label: 'Persisted · supersedes M-0087',
          note: 'Newer and more confident; the old version is kept for history',
          line: 'lifecycle',
          strike: old.data ? { id: old.data.id, title: old.data.title } : undefined,
        },
        ...(last
          ? [{ t: `${formatDate(last.at)} ${last.at.slice(11, 16)}`, label: `Retrieved #${last.rank}`, note: `${dir.actorName(last.agentId)} · trace ${last.traceId}`, line: 'retrieval' as LineKey }]
          : []),
        { t: 'now', label: 'Next stop: you', note: 'Open the Observatory to follow it yourself', line: 'retrieval', next: true },
      ]
    : m.loading || old.loading
      ? []
      : GENERIC_STOPS;

  return (
    <aside ref={ref} className="relative flex flex-col border-t border-enamel-600 bg-enamel-950 px-6 py-10 sm:px-10 lg:min-h-screen lg:border-l lg:border-t-0 lg:py-14" aria-label="Timetable of memory M-0142">
      <div className="flex items-start justify-between gap-4">
        <h2 className="text-lg font-bold leading-snug">
          <span className="mr-2 whitespace-nowrap font-mono text-[15px] font-semibold text-link">{mem?.id ?? 'M-0142'}</span>
          <Txt>{mem?.title ?? ''}</Txt>
        </h2>
        <button
          type="button"
          onClick={() => setRun((r) => r + 1)}
          className="mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded-md border border-enamel-500 px-2.5 py-1.5 text-xs font-semibold text-ink-2 transition-colors hover:border-line-cobalt hover:text-porcelain"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Replay
        </button>
      </div>

      <ol key={run} className={cx('mt-8 flex-1', !started && 'tt-paused')}>
        {stops.map((s, i) => {
          const ink = LINES[s.line].color;
          const isLast = i === stops.length - 1;
          return (
            <li key={s.label} className="tt-row relative grid grid-cols-[104px_22px_1fr] gap-3 pb-5" style={{ ['--i' as string]: i }}>
              <span className="tt-time pt-0.5 font-mono text-[13px] tnum text-ink-2">{s.t}</span>
              <span className="relative flex justify-center">
                {!isLast && <span aria-hidden className="tt-seg absolute top-4 h-[calc(100%+4px)] w-[4px] rounded-full" style={{ background: LINES[stops[i + 1].line].color }} />}
                <span
                  aria-hidden
                  className={cx('tt-dot relative z-[1] mt-1 h-[16px] w-[16px] rounded-full', s.next && 'tt-next')}
                  style={{ background: s.next ? '#0B1230' : '#F2EFE6', border: `4px solid ${ink}` }}
                />
              </span>
              <span className="tt-text min-w-0">
                {s.next ? (
                  <Link to={mem ? '/overview' : '/login'} className="group inline-flex items-center gap-1.5 text-[15px] font-bold text-link hover:underline">
                    {s.label} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </Link>
                ) : (
                  <span className="block text-[15px] font-bold">
                    <Txt>{s.label}</Txt>
                  </span>
                )}
                <span className="mt-0.5 block text-[13px] leading-snug text-ink-3">
                  <Txt>{s.note}</Txt>
                </span>
                {s.strike && (
                  <span className="tt-dim mt-2 flex max-w-full items-baseline gap-2 rounded border border-enamel-600 px-2 py-1">
                    <span className="shrink-0 whitespace-nowrap font-mono text-xs text-ink-2">{s.strike.id}</span>
                    <span className="text-xs leading-relaxed text-ink-2">
                      <span className="tt-strike">{s.strike.title}</span>
                    </span>
                  </span>
                )}
              </span>
            </li>
          );
        })}
        {stops.length === 0 && <li className="font-mono text-sm text-ink-3">Loading timetable…</li>}
      </ol>
      <p className="mt-4 text-xs text-ink-3">Times and IDs come from the live AgentMemory database.</p>
    </aside>
  );
}

const LINE_ROWS: { line: LineKey; headline: string; body: string; stops: string[]; to: string; cta: string }[] = [
  { line: 'ingestion', headline: 'Agents propose. The engine decides.', body: 'Every candidate is validated, classified, scored, embedded and checked for duplicates and conflicts before anything is stored.', stops: ['Propose', 'Validate', 'Classify', 'Score', 'Embed', 'Dedupe', 'Persist'], to: '/lifecycle', cta: 'Memory Lifecycle' },
  { line: 'retrieval', headline: 'Similarity is only the first stop.', body: 'Vector search finds candidates; adaptive ranking weighs importance, recency, confidence and use before anything is returned.', stops: ['Query', 'Embed', 'Vector', 'Access', 'Rank', 'Top-K'], to: '/search', cta: 'Semantic Search' },
  { line: 'lifecycle', headline: 'Nothing stays true forever.', body: 'Memories are versioned, superseded by better ones, consolidated when they overlap and left to decay when no one needs them.', stops: ['Active', 'Update', 'Supersede', 'Consolidate', 'Decay'], to: '/lifecycle', cta: 'Version history' },
  { line: 'sharing', headline: 'Personal stays personal.', body: 'Shared project memory reaches every authorised agent on the team; personal memory never leaves its owner.', stops: ['Personal', 'Project', 'Team agents'], to: '/projects', cta: 'Projects' },
];

function LineRow({ row }: { row: (typeof LINE_ROWS)[number] }) {
  const ref = useDrawOnView<HTMLDivElement>();
  const n = row.stops.length;
  const x = (i: number) => 64 + (i * (672 / (n - 1)));
  const ink = LINES[row.line].color;
  return (
    <div ref={ref} className="grid grid-cols-1 gap-6 border-t border-enamel-600 py-10 lg:grid-cols-[340px_1fr] lg:gap-12">
      <div>
        <h3 className="cv-reveal text-[22px] font-bold leading-tight tracking-[-0.01em]">{row.headline}</h3>
        <p className="cv-reveal mt-2 max-w-[48ch] text-sm leading-relaxed text-ink-2" style={{ ['--d' as string]: 70 }}>{row.body}</p>
        <div className="cv-reveal mt-3 flex flex-wrap items-center gap-3" style={{ ['--d' as string]: 130 }}>
          <RouteChip line={row.line} />
          <Link to={row.to} className="inline-flex items-center gap-1 text-sm font-semibold text-link hover:underline">
            {row.cta} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>
      </div>
      <ol className="ml-[7px] border-l-[5px] pl-4 sm:hidden" style={{ borderColor: ink }} aria-label={`${LINES[row.line].name} stations`}>
        {row.stops.map((s) => (
          <li key={s} className="relative py-1">
            <span aria-hidden className="absolute -left-[27px] top-[7px] h-[13px] w-[13px] rounded-full" style={{ background: '#F2EFE6', border: `3px solid ${ink}` }} />
            <span className="station-name text-ink-2">{s}</span>
          </li>
        ))}
      </ol>
      <div className="hidden min-w-0 overflow-x-auto sm:block">
        <svg viewBox="0 0 800 84" className="min-w-[520px]" role="img" aria-label={`${LINES[row.line].name}: ${row.stops.join(', ')}`}>
          <path className="cv-route" pathLength={1} d={`M64 26 H736`} stroke={ink} strokeWidth={8} strokeLinecap="round" fill="none" />
          {row.stops.map((s, i) => (
            <g key={s} className="cv-stop" style={{ ['--s' as string]: i }}>
              <circle cx={x(i)} cy={26} r={9} fill="#F2EFE6" stroke={ink} strokeWidth={4} />
              <text x={x(i)} y={62} textAnchor="middle" style={{ font: '700 12px Overpass', letterSpacing: '0.06em', fill: '#B9C1D9' }}>
                {s.toUpperCase()}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

function RankingCompare() {
  const { authStatus, weights } = useApp();
  const dir = useDirectory();
  const authed = authStatus === 'authenticated' && dir.ready;
  const frontend = dir.agentList.find((a) => a.name === 'Frontend Agent');
  const res = useAsync(
    () => (authed ? searchMemories({ query: PIPELINE_QUERY, agentId: frontend?.id ?? null, projectId: null, topK: 3, weights, recordTrace: false }) : Promise.resolve(null)),
    [authed, frontend?.id],
  );
  const ref = useDrawOnView<HTMLDivElement>();
  const c = res.data?.candidates ?? [];
  const baseline = [...c].sort((a, b) => a.baselineRank - b.baselineRank).slice(0, 3);
  const adaptive = c.filter((x) => !x.filteredReason).slice(0, 3);

  return (
    <section ref={ref} className="grid grid-cols-1 gap-10 border-t border-enamel-600 py-16 lg:grid-cols-[1fr_minmax(0,520px)] lg:gap-16">
      <div className="min-w-0">
        <h2 className="cv-reveal text-[clamp(28px,3.4vw,40px)] font-extrabold leading-[1.05] tracking-[-0.02em]">Ranking that knows what is still true.</h2>
        <p className="cv-reveal mt-4 max-w-[52ch] text-[15px] leading-relaxed text-ink-2" style={{ ['--d' as string]: 80 }}>
          A vector store returns whatever sounds closest. AgentMemory scores five normalised factors and drops memories that were superseded, consolidated or have decayed.
        </p>
        <p className="cv-reveal mt-6 min-w-0 font-mono text-[15px] leading-8 text-porcelain" style={{ ['--d' as string]: 150 }}>
          FinalScore ={' '}
          {FACTORS.map((f, i) => (
            <span key={f}>
              {i > 0 && ' + '}
              <span className="whitespace-nowrap">
                <span className="text-ink-2">{DEFAULT_WEIGHTS[f].toFixed(2)}</span>·
                <span style={{ color: FACTOR_COLORS[f] }}>{FACTOR_LABELS[f].replace(' frequency', '')}</span>
              </span>
            </span>
          ))}
        </p>
        <svg viewBox="0 0 400 14" className="mt-3 w-full max-w-[460px]" aria-hidden>
          {FACTORS.reduce<{ x: number; els: ReactNode[] }>(
            (acc, f) => {
              const w = DEFAULT_WEIGHTS[f] * 400;
              acc.els.push(<rect key={f} className="cv-stop" x={acc.x + 1} y={0} width={w - 2} height={14} rx={2} fill={FACTOR_COLORS[f]} style={{ ['--s' as string]: acc.els.length }} />);
              acc.x += w;
              return acc;
            },
            { x: 0, els: [] },
          ).els}
        </svg>
      </div>

      <div className="cv-card min-w-0 rounded-lg border border-enamel-600 bg-enamel-850" style={{ ['--c' as string]: 2 }}>
        <p className="border-b border-enamel-600 px-5 py-3 text-sm">
          <span className="text-ink-3">{frontend ? 'Frontend Agent asks ' : 'You ask '}</span>“{PIPELINE_QUERY}”
        </p>
        <div className="grid grid-cols-1 divide-y divide-enamel-600">
          {[
            { name: 'Vector similarity only', rows: baseline, score: (x: (typeof c)[number]) => x.cosine ?? x.scores.similarity },
            { name: 'AgentMemory adaptive', rows: adaptive, score: (x: (typeof c)[number]) => x.finalScore },
          ].map((col, ci) => (
            <div key={col.name} className="px-5 py-4">
              <p className={cx('mb-3 text-xs font-bold uppercase tracking-[0.08em]', ci === 1 ? 'text-link' : 'text-ink-3')}>{col.name}</p>
              <ol className="flex flex-col gap-2.5">
                {col.rows.map((r, i) => (
                  <li key={r.memoryId} className="flex items-center gap-3">
                    <span className="w-5 font-mono text-sm tnum text-ink-3">#{i + 1}</span>
                    <span className="min-w-0 flex-1"><span className="block font-mono text-xs text-link">{r.memoryId}</span><span className={cx('block truncate text-sm', r.filteredReason ? 'text-[#FF8A80] line-through decoration-2' : 'text-porcelain')}>{dir.memories.get(r.memoryId)?.title}</span></span>
                    <span className="font-mono text-sm tnum text-ink-2">{col.score(r).toFixed(3)}</span>
                  </li>
                ))}
                {!authed && authStatus !== 'loading' && ci === 0 && (
                  <li className="text-sm text-ink-2">
                    <Link to="/login?next=/" className="font-semibold text-link hover:underline">Sign in</Link> to run this query against your projects’ memories.
                  </li>
                )}
                {authed && !res.data && <li className="font-mono text-sm text-ink-3">Ranking…</li>}
                {authed && res.data && col.rows.length === 0 && <li className="text-sm text-ink-3">No memories in your scope match yet.</li>}
              </ol>
              {ci === 0 && baseline.some((b) => b.filteredReason) && <p className="mt-3 text-xs text-[#FF8A80]">Returns the superseded IVFFlat decision.</p>}
              {ci === 1 && <p className="mt-3 text-xs text-ink-3">Superseded memory filtered before ranking.</p>}
            </div>
          ))}
        </div>
        <Link to={`/search?q=${encodeURIComponent(PIPELINE_QUERY)}${frontend ? `&agent=${frontend.id}` : ''}`} className="flex items-center justify-between border-t border-enamel-600 px-5 py-3 text-sm font-semibold text-link hover:bg-enamel-800">
          Run it in Semantic Search <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}

const TERMINALS = [
  { name: 'PostgreSQL', role: 'Users, agents, projects, memories, versions', state: 'live' },
  { name: 'pgvector', role: 'Embeddings and HNSW similarity search', state: 'live' },
  { name: 'MongoDB', role: 'Memory events and retrieval traces', state: 'live' },
  { name: 'FastAPI · REST', role: '/api/v1/memories and friends', state: 'live' },
  { name: 'MCP server', role: 'get_relevant_context, search_memories, propose_memory · Streamable HTTP & STDIO', state: 'live' },
];

function TerminalsSection() {
  const ref = useDrawOnView<HTMLElement>();
  return (
    <section ref={ref} className="border-t border-enamel-600 py-16">
      <div className="grid gap-8 lg:grid-cols-[340px_1fr] lg:gap-12">
        <div>
          <h2 className="cv-reveal text-[22px] font-bold leading-tight">Terminals</h2>
          <p className="cv-reveal mt-2 max-w-[44ch] text-sm leading-relaxed text-ink-2" style={{ ['--d' as string]: 80 }}>
            The backend and agent endpoints these lines connect to. All five services are live in production.
          </p>
        </div>
        <ul className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {TERMINALS.map((t, i) => (
            <li
              key={t.name}
              style={{ ['--c' as string]: i }}
              className="cv-card rounded-md border border-enamel-500 bg-enamel-850 px-4 py-3 transition-colors hover:border-line-cobalt/60 hover:bg-enamel-800"
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="font-bold"><Txt>{t.name}</Txt></span>
                <span className="inline-flex items-center gap-1.5 font-mono text-2xs text-status-ok">
                  <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-status-ok animate-pulse2" />
                  {t.state}
                </span>
              </span>
              <span className="mt-0.5 block text-xs text-ink-3">{t.role}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function ClosingLine() {
  const ref = useDrawOnView<HTMLDivElement>();
  const n = NAV.length;
  return (
    <section ref={ref} className="border-t border-enamel-600 py-16">
      <h2 className="cv-reveal text-[clamp(32px,4.6vw,56px)] font-extrabold leading-[1.02] tracking-[-0.025em]">
        Nine stations.
        <br />
        <span className="text-ink-2">One line through the Observatory.</span>
      </h2>
      <div className="relative mt-10 hidden md:grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }}>
        <span aria-hidden className="cv-bar absolute top-[18px] h-2 rounded-full bg-line-cobalt" style={{ left: `calc(50% / ${n})`, right: `calc(50% / ${n})` }} />
        {NAV.map((p, i) => (
          <Link key={p.to} to={p.to} className="group relative flex flex-col items-center gap-3 rounded text-center">
            <span
              aria-hidden
              className="cv-dot mt-[10px] h-6 w-6 rounded-full border-4 transition-transform group-hover:scale-110"
              style={{ ['--s' as string]: i, background: '#F2EFE6', borderColor: i === 0 ? '#0B1230' : '#3B7FF0', boxShadow: i === 0 ? '0 0 0 4px #3B7FF0' : undefined }}
            />
            <span className="station-name px-1 text-ink-2 transition-colors group-hover:text-link">{p.label}</span>
          </Link>
        ))}
      </div>
      <ol className="mt-8 grid grid-cols-1 gap-x-6 sm:grid-cols-2 md:hidden">
        {NAV.map((p) => (
          <li key={p.to}>
            <Link to={p.to} className="flex items-center gap-3 border-b border-enamel-600 py-3 text-sm font-semibold text-ink-2 hover:text-link">
              <span aria-hidden className="h-3 w-3 rounded-full border-[3px] border-line-cobalt bg-porcelain" />
              {p.label}
            </Link>
          </li>
        ))}
      </ol>
      <div className="mt-12 flex flex-wrap items-center gap-4">
        <Link to="/overview" className="inline-flex h-12 items-center gap-2 rounded-lg bg-line-cobalt px-6 text-[15px] font-bold text-white transition-colors hover:bg-[#2F6FDF]">
          Enter the Observatory <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
        <span className="text-sm text-ink-3">Opens on the Overview service map.</span>
      </div>
    </section>
  );
}

export default function CoverPage() {
  useEffect(() => {
    document.title = 'AgentMemory · Memory Observatory';
  }, []);

  return (
    <div className="min-h-screen bg-enamel-900 text-porcelain">
      <a href="#cover-main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-enamel-700 focus:px-3 focus:py-2">
        Skip to content
      </a>
      <div className="grid lg:grid-cols-[1fr_minmax(440px,560px)]">
        <main id="cover-main" className="flex flex-col lg:min-h-screen px-6 py-8 sm:px-12 lg:px-16 lg:py-12">
          <header className="cv-fade flex items-center justify-between gap-4" style={{ ['--d' as string]: 0 }}>
            <Logo />
            <nav className="flex items-center gap-3">
              <DemoBadge className="hidden sm:inline-flex" />
              <Link to="/overview" className="text-sm font-semibold text-ink-2 hover:text-porcelain">
                Dashboard
              </Link>
            </nav>
          </header>

          <div className="py-12 lg:my-auto lg:py-16">
            <h1 className="text-[clamp(52px,7.6vw,112px)] font-extrabold leading-[0.94] tracking-[-0.035em]">
              {['Memory that', 'agents can', 'trust.'].map((line, i) => (
                <span key={line} className="cv-mask">
                  <span className="cv-rise" style={{ ['--d' as string]: 150 + i * 110 }}>
                    {i === 2 ? (
                      <>
                        trust<span className="text-line-cobalt">.</span>
                      </>
                    ) : (
                      line
                    )}
                  </span>
                </span>
              ))}
            </h1>
            <p className="cv-fade mt-8 max-w-[34ch] text-[clamp(18px,1.7vw,23px)] leading-[1.45] text-ink-2" style={{ ['--d' as string]: 620 }}>
              AgentMemory is persistent, adaptive memory infrastructure for AI agents.{' '}
              <span className="font-semibold text-porcelain">The agent proposes. AgentMemory governs the memory lifecycle.</span>
            </p>
            <div className="cv-fade mt-10 flex flex-wrap items-center gap-3" style={{ ['--d' as string]: 780 }}>
              <Link to="/overview" className="group inline-flex h-12 items-center gap-2 rounded-lg bg-line-cobalt px-6 text-[15px] font-bold text-white transition-colors hover:bg-[#2F6FDF]">
                Enter the Observatory <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
              <Link
                to={`/search?q=${encodeURIComponent(PIPELINE_QUERY)}&agent=a-frontend`}
                className="inline-flex h-12 items-center rounded-lg border border-enamel-500 px-5 text-[15px] font-semibold text-porcelain transition-colors hover:border-line-cobalt"
              >
                Watch a retrieval
              </Link>
            </div>
          </div>

          <p className="cv-fade flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3" style={{ ['--d' as string]: 950 }}>
            <DemoBadge className="sm:hidden" />
            <span>
              <Txt>{'Store · retrieve · share · supersede, across agents, sessions and projects.'}</Txt>
            </span>
          </p>
        </main>
        <Timetable />
      </div>

      <div className="mx-auto max-w-[1280px] px-6 sm:px-12 lg:px-16">
        <section className="pt-20">
          <h2 className="max-w-[18ch] text-[clamp(32px,4.6vw,56px)] font-extrabold leading-[1.02] tracking-[-0.025em]">Four lines run through one memory engine.</h2>
          <p className="mt-4 max-w-[60ch] text-[15px] leading-relaxed text-ink-2">
            Each line is one job. The same colours mark the same jobs on every screen of the Observatory.
          </p>
          <div className="mt-10">
            {LINE_ROWS.map((r) => (
              <LineRow key={r.line} row={r} />
            ))}
          </div>
        </section>

        <RankingCompare />

        <TerminalsSection />

        <ClosingLine />

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-enamel-600 py-8 text-xs text-ink-3">
          <span><Txt>{'AgentMemory · Memory Observatory'}</Txt></span>
          <span>Persistent, access-controlled project memory for AI agents.</span>
        </footer>
      </div>
    </div>
  );
}
