import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Check, Copy, RotateCcw } from 'lucide-react';
import type { RankingWeights } from '../types';
import { useApp } from '../context/AppContext';
import { useAsync } from '../hooks/useAsync';
import { useDirectory } from '../hooks/useDirectory';
import { getInfrastructure } from '../services/observabilityService';
import { rerank, searchMemories, type SearchResponse } from '../services/searchService';
import { createApiToken, getSettings, listApiTokens, revokeApiToken, updateProfile, updateSettings, type ApiToken } from '../services/authService';
import { API_BASE_URL } from '../services/api';
import { Button } from '../components/common/Button';
import { Field, KeyValue, LoadingRows, PageHeader, Select } from '../components/common/Layout';
import { Avatar, DemoBadge } from '../components/common/Badges';
import { SystemHealth } from '../components/dashboard/SystemHealth';
import { FACTOR_COLORS, FACTORS } from '../components/search/ScoreBreakdown';
import { FACTOR_LABELS, normalizeWeights } from '../utils/ranking';
import { cx } from '../utils/format';

const SECTIONS = [
  { id: 'profile', label: 'User profile' },
  { id: 'project', label: 'Project preferences' },
  { id: 'memory', label: 'Memory configuration' },
  { id: 'embedding', label: 'Embedding model' },
  { id: 'ranking', label: 'Adaptive ranking' },
  { id: 'api', label: 'API configuration' },
  { id: 'mcp', label: 'MCP integration' },
  { id: 'database', label: 'Database health' },
  { id: 'security', label: 'Security & permissions' },
];

function Section({ id, title, description, children, footer }: { id: string; title: string; description: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <section id={id} className="panel scroll-mt-20">
      <header className="border-b border-enamel-600 px-5 py-4">
        <h2 className="text-md font-bold">{title}</h2>
        <p className="mt-0.5 max-w-[70ch] text-sm text-ink-2">{description}</p>
      </header>
      <div className="px-5 py-5">{children}</div>
      {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-enamel-600 px-5 py-3">{footer}</footer>}
    </section>
  );
}

function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size="sm"
      variant="ghost"
      icon={done ? <Check className="h-3.5 w-3.5 text-status-ok" /> : <Copy className="h-3.5 w-3.5" />}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        } catch {
          /* clipboard blocked; text remains selectable */
        }
      }}
    >
      {done ? 'Copied' : label}
    </Button>
  );
}

const PREVIEW_QUERY = 'How should the pgvector index be configured?';

function RankingSection() {
  const { weights, setWeights, resetWeights, notify } = useApp();
  const dir = useDirectory();
  const [draft, setDraft] = useState<RankingWeights>(weights);
  const [preview, setPreview] = useState<SearchResponse | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(weights), [weights]);
  useEffect(() => {
    // recordTrace: false — a settings preview is not an agent retrieval
    searchMemories({ query: PREVIEW_QUERY, agentId: null, projectId: null, topK: 3, weights, recordTrace: false })
      .then(setPreview)
      .catch(() => setPreview(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const n = normalizeWeights(draft);
  const ranked = useMemo(() => (preview ? rerank(preview.candidates, draft, 3).filter((c) => !c.filteredReason).slice(0, 3) : []), [preview, draft]);
  const dirty = FACTORS.some((f) => Math.abs(draft[f] - weights[f]) > 1e-9);
  const apply = async (fn: () => Promise<void>, title: string) => {
    setSaving(true);
    try {
      await fn();
      notify({ tone: 'success', title, body: 'Semantic Search, new traces and the Analytics evaluation use these weights.' });
    } catch (e) {
      notify({ tone: 'error', title: 'Could not save weights', body: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section
      id="ranking"
      title="Adaptive ranking weights"
      description="FinalScore = w₁·Similarity + w₂·Importance + w₃·Recency + w₄·Confidence + w₅·AccessFrequency. Weights are normalised to sum to 1 and stored on the server (system_settings)."
      footer={
        <>
          <Button variant="ghost" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => apply(resetWeights, 'Ranking weights reset to defaults')}>
            Reset to defaults
          </Button>
          <Button variant="primary" disabled={!dirty} loading={saving} onClick={() => apply(() => setWeights(draft), 'Ranking weights applied')}>
            Apply weights
          </Button>
        </>
      }
    >
      <div className="grid gap-8 lg:grid-cols-[1.2fr_1fr]">
        <div className="flex flex-col gap-4">
          {FACTORS.map((f) => (
            <div key={f}>
              <div className="flex items-baseline justify-between">
                <label htmlFor={`w-${f}`} className="flex items-center gap-2 text-sm font-semibold">
                  <span aria-hidden className="h-2.5 w-2.5 rounded-[2px]" style={{ background: FACTOR_COLORS[f] }} />
                  {FACTOR_LABELS[f]}
                </label>
                <span className="font-mono text-xs tnum text-ink-2">
                  raw {draft[f].toFixed(2)} · <span className="text-porcelain">normalised {n[f].toFixed(2)}</span>
                </span>
              </div>
              <input id={`w-${f}`} type="range" min={0} max={1} step={0.01} value={draft[f]} onChange={(e) => setDraft({ ...draft, [f]: Number(e.target.value) })} className="mt-1.5 w-full" />
            </div>
          ))}
          <div className="flex h-3 overflow-hidden rounded-[3px]" aria-label="Normalised weight mix">
            {FACTORS.map((f) => (
              <span key={f} style={{ width: `${n[f] * 100}%`, background: FACTOR_COLORS[f] }} className="border-r-2 border-enamel-800 transition-[width] last:border-0" />
            ))}
          </div>
        </div>
        <div className="rounded-md border border-enamel-600 bg-enamel-850 p-4">
          <p className="label-caps">Live preview</p>
          <p className="mt-1 text-sm text-ink-2">“{PREVIEW_QUERY}” in your own scope, re-ranked as you drag. No trace is recorded.</p>
          {!preview ? (
            <LoadingRows rows={3} cols={2} />
          ) : ranked.length === 0 ? (
            <p className="mt-3 text-sm text-ink-3">No memories in your scope match this query yet.</p>
          ) : (
            <ol className="mt-3 flex flex-col gap-2">
              {ranked.map((c) => (
                <li key={c.memoryId} className="flex items-center gap-3 rounded-md border border-enamel-600 bg-enamel-800 px-3 py-2 transition-all">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-line-cobalt font-mono text-xs font-semibold text-white">{c.adaptiveRank}</span>
                  <span className="min-w-0 flex-1">
                    <span className="font-mono text-xs text-link">{c.memoryId}</span>
                    <span className="block truncate text-sm">{dir.memories.get(c.memoryId)?.title}</span>
                  </span>
                  <span className="font-mono text-sm tnum">{c.finalScore.toFixed(3)}</span>
                </li>
              ))}
            </ol>
          )}
          <p className="mt-3 text-xs text-ink-3">Superseded memories never appear here, whatever the weights: lifecycle filtering runs before ranking.</p>
        </div>
      </div>
    </Section>
  );
}

const THRESHOLDS: { key: string; label: string; min: number; max: number; step: number; hint: string; fmt?: (v: number) => string }[] = [
  { key: 'duplicate_similarity', label: 'Duplicate nomination (cosine)', min: 0.8, max: 0.99, step: 0.01, hint: 'At or above this similarity a candidate is checked as a duplicate.' },
  { key: 'duplicate_lexical', label: 'Duplicate confirmation (word overlap)', min: 0.3, max: 0.95, step: 0.01, hint: 'A merge also needs this much word overlap: never merge on vectors alone.' },
  { key: 'conflict_similarity', label: 'Conflict check (cosine)', min: 0.5, max: 0.95, step: 0.01, hint: 'Neighbours above this are tested for contradicting values.' },
  { key: 'conflict_confidence_margin', label: 'Supersession confidence margin', min: 0, max: 0.2, step: 0.01, hint: 'A newer memory supersedes only if new ≥ old − margin.' },
  { key: 'recency_half_life_days', label: 'Recency half-life', min: 3, max: 60, step: 1, hint: 'Days for the recency factor to halve.', fmt: (v) => `${v} days` },
  { key: 'decay_max_importance', label: 'Decay: maximum importance', min: 0.05, max: 0.6, step: 0.01, hint: 'Only memories at or below this importance can decay.' },
  { key: 'decay_idle_days', label: 'Decay: idle days', min: 7, max: 120, step: 1, hint: 'And only if not retrieved for this long. Age alone never decays a memory.', fmt: (v) => `${v} days` },
];

function MemoryConfigSection() {
  const { notify } = useApp();
  const settings = useAsync(() => getSettings(), []);
  const [draft, setDraft] = useState<Record<string, number> | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (settings.data) setDraft(settings.data.thresholds);
  }, [settings.data]);
  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await updateSettings({ thresholds: draft });
      notify({ tone: 'success', title: 'Engine thresholds saved', body: 'New candidates and searches use them immediately.' });
    } catch (e) {
      notify({ tone: 'error', title: 'Could not save thresholds', body: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };
  return (
    <Section
      id="memory"
      title="Memory configuration"
      description="Thresholds the Memory Engine uses when it decides to persist, merge, supersede or decay. Stored on the server and shared by every user of this deployment."
      footer={
        <Button variant="primary" onClick={save} loading={saving} disabled={!draft}>
          Save configuration
        </Button>
      }
    >
      {!draft ? (
        <LoadingRows rows={4} cols={2} />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          {THRESHOLDS.map((t) => (
            <Field key={t.key} label={`${t.label} · ${t.fmt ? t.fmt(draft[t.key]) : draft[t.key].toFixed(2)}`} htmlFor={`th-${t.key}`} hint={t.hint}>
              <input id={`th-${t.key}`} type="range" min={t.min} max={t.max} step={t.step} value={draft[t.key]} onChange={(e) => setDraft({ ...draft, [t.key]: Number(e.target.value) })} />
            </Field>
          ))}
        </div>
      )}
    </Section>
  );
}

export default function SettingsPage() {
  const { notify, projectId, setProjectId, user, refreshUser } = useApp();
  const dir = useDirectory();
  const { hash } = useLocation();
  const infra = useAsync(() => getInfrastructure(), []);
  const engine = useAsync(() => getSettings(), []);
  const [displayName, setDisplayName] = useState(user?.name ?? '');
  const [roleTitle, setRoleTitle] = useState(user?.role ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [tokens, setTokens] = useState<ApiToken[] | null>(null);
  const [tokenName, setTokenName] = useState('');
  const [creatingToken, setCreatingToken] = useState(false);
  const [newTokenValue, setNewTokenValue] = useState<string | null>(null);

  useEffect(() => {
    listApiTokens().then(setTokens).catch(() => setTokens([]));
  }, []);

  const handleCreateToken = async () => {
    const trimmed = tokenName.trim();
    if (trimmed.length < 2) return;
    setCreatingToken(true);
    try {
      const created = await createApiToken(trimmed, 90);
      setNewTokenValue(created.token);
      setTokenName('');
      setTokens((prev) => (prev ? [created, ...prev] : [created]));
      notify({ tone: 'success', title: 'Personal access token created', body: 'Copy it now — it will not be shown again.' });
    } catch (e) {
      notify({ tone: 'error', title: 'Could not create token', body: e instanceof Error ? e.message : String(e) });
    } finally {
      setCreatingToken(false);
    }
  };

  const handleRevokeToken = async (id: string) => {
    try {
      await revokeApiToken(id);
      setTokens((prev) => prev?.map((t) => (t.id === id ? { ...t, revokedAt: new Date().toISOString() } : t)) ?? null);
      notify({ tone: 'success', title: 'Token revoked' });
    } catch (e) {
      notify({ tone: 'error', title: 'Could not revoke token', body: e instanceof Error ? e.message : String(e) });
    }
  };

  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [hash]);

  const saveProfile = async () => {
    setSavingProfile(true);
    try {
      await updateProfile({ displayName, roleTitle });
      await refreshUser();
      notify({ tone: 'success', title: 'Profile saved' });
    } catch (e) {
      notify({ tone: 'error', title: 'Could not save profile', body: e instanceof Error ? e.message : String(e) });
    } finally {
      setSavingProfile(false);
    }
  };
  const mcpEndpoint = typeof window !== 'undefined' ? `${window.location.origin}/mcp` : 'http://localhost:8765/mcp';
  const mcpConfig = `{
  "mcpServers": {
    "agentmemory": {
      "serverUrl": "${mcpEndpoint}",
      "headers": {
        "Authorization": "Bearer ${newTokenValue ?? '<AGENTMEMORY_PAT_TOKEN>'}",
        "X-Agent-Id": "<optional-agent-uuid>"
      }
    }
  }
}`;

  if (!user) return null;
  return (
    <div>
      <PageHeader title="Settings" description="Your profile, this browser's preferences and the Memory Engine's server-side configuration." meta={<DemoBadge />} />
      <div className="grid gap-6 lg:grid-cols-[200px_1fr]">
        <nav aria-label="Settings sections" className="lg:sticky lg:top-20 lg:self-start">
          <ul className="flex gap-1 overflow-x-auto lg:flex-col">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className={cx('block whitespace-nowrap rounded-md px-3 py-1.5 text-sm text-ink-2 hover:bg-enamel-750 hover:text-porcelain', hash === `#${s.id}` && 'bg-enamel-700 text-porcelain')}>
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex min-w-0 flex-col gap-5">
          <Section id="profile" title="User profile" description={`Signed in as ${user.email}.`} footer={<Button variant="primary" onClick={saveProfile} loading={savingProfile}>Save profile</Button>}>
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
              <Avatar initials={user.initials} />
              <div className="grid flex-1 gap-4 sm:grid-cols-2">
                <Field label="Display name" htmlFor="st-name">
                  <input id="st-name" className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
                </Field>
                <Field label="Role" htmlFor="st-role">
                  <input id="st-role" className="input" value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} placeholder="e.g. Backend lead" />
                </Field>
                <Field label="Email" htmlFor="st-email" hint="Your sign-in identity; not editable here.">
                  <input id="st-email" className="input opacity-70" value={user.email} readOnly />
                </Field>
              </div>
            </div>
          </Section>

          <Section id="project" title="Project preferences" description="Stored in this browser.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Default project context" htmlFor="st-proj" hint="Also changeable from the top bar; applies immediately.">
                <Select id="st-proj" value={projectId} onChange={setProjectId}>
                  <option value="all">All projects</option>
                  {dir.projectList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </Section>

          <MemoryConfigSection />

          <Section id="embedding" title="Embedding model" description="Used for both memories and queries. Configured on the server (EMBEDDING_MODEL, EMBEDDING_DIMENSIONS); changing it needs a migration and re-embedding, so it is read-only here.">
            <KeyValue
              cols={3}
              items={[
                { k: 'Model', v: <span className="font-mono text-xs">{engine.data?.embeddingModel ?? '…'}</span> },
                { k: 'Dimensions', v: <span className="font-mono">{engine.data?.embeddingDimensions ?? '…'}</span> },
                { k: 'Candidate pool', v: <span className="font-mono">{engine.data?.candidatePool ?? '…'}</span> },
                { k: 'Distance', v: 'Cosine (vectors L2-normalised)' },
                { k: 'Index', v: 'pgvector HNSW (m 16, ef_construction 64)' },
                { k: 'Runs on', v: 'Local Sentence Transformers, CPU' },
              ]}
            />
          </Section>

          <RankingSection />

          <Section id="api" title="API configuration" description="The REST API this Observatory talks to (PRD FR-12). Tokens are kept in this browser's storage and never shown.">
            <KeyValue
              cols={2}
              items={[
                { k: 'Base URL', v: <span className="font-mono text-xs">{API_BASE_URL}</span> },
                { k: 'Auth', v: 'Bearer JWT from POST /auth/login' },
                { k: 'OpenAPI', v: <a className="font-mono text-xs text-link hover:underline" href={API_BASE_URL.replace(/\/api\/v1$/, '') + '/docs'} target="_blank" rel="noreferrer">/docs</a> },
              ]}
            />
            <div className="mt-5 overflow-x-auto rounded-md border border-enamel-600">
              <table className="w-full min-w-[520px] text-sm">
                <tbody className="divide-y divide-enamel-600">
                  {[
                    ['POST', '/api/v1/memories', 'Submit a candidate memory (ingestion pipeline)'],
                    ['POST', '/api/v1/memories/search', 'Semantic search with adaptive ranking'],
                    ['GET', '/api/v1/memories/{code}', 'Retrieve a memory with versions and access history'],
                    ['PATCH', '/api/v1/memories/{code}', 'Update (new version)'],
                    ['DELETE', '/api/v1/memories/{code}', 'Soft delete'],
                  ].map(([m, p, d]) => (
                    <tr key={p + m}>
                      <td className="w-20 px-3 py-2 font-mono text-xs font-semibold text-link">{m}</td>
                      <td className="px-3 py-2 font-mono text-xs">{p}</td>
                      <td className="px-3 py-2 text-ink-2">{d}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section id="mcp" title="MCP integration" description="Remote Streamable HTTP endpoint for IDE agents (Antigravity, Cursor, VS Code). Uses per-user Bearer token pass-through.">
            <div className="flex flex-wrap gap-1.5">
              {['get_relevant_context', 'search_memories', 'propose_memory'].map((t) => (
                <span key={t} className="rounded border border-enamel-500 px-2 py-0.5 font-mono text-xs text-ink-2">
                  {t}
                </span>
              ))}
            </div>
            <div className="relative mt-4">
              <pre className="overflow-x-auto rounded-md border border-enamel-600 bg-enamel-950 p-4 font-mono text-xs leading-relaxed text-ink-2">{mcpConfig}</pre>
              <div className="absolute right-2 top-2">
                <CopyButton text={mcpConfig} />
              </div>
            </div>
            <p className="mt-2 text-xs text-ink-3">Generate a personal access token below and paste it as your Bearer token. Never commit tokens to version control.</p>

            <div className="mt-5 border-t border-enamel-600 pt-4">
              <h4 className="text-sm font-semibold text-porcelain">Personal Access Tokens</h4>
              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  type="text"
                  value={tokenName}
                  onChange={(e) => setTokenName(e.target.value)}
                  placeholder="Token label (e.g. Antigravity Laptop)"
                  className="input flex-1 min-w-[200px]"
                />
                <Button variant="primary" onClick={handleCreateToken} loading={creatingToken} disabled={tokenName.trim().length < 2}>
                  Generate token
                </Button>
              </div>
              {newTokenValue && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-md border border-status-ok/50 bg-enamel-950 px-3 py-2">
                  <code className="truncate font-mono text-xs text-status-ok">{newTokenValue}</code>
                  <CopyButton text={newTokenValue} />
                </div>
              )}
              <div className="mt-3 divide-y divide-enamel-600 rounded-md border border-enamel-600">
                {tokens === null ? (
                  <div className="p-3 text-xs text-ink-3">Loading tokens...</div>
                ) : tokens.length === 0 ? (
                  <div className="p-3 text-xs text-ink-3">No personal access tokens yet.</div>
                ) : (
                  tokens.map((t) => (
                    <div key={t.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                      <div>
                        <span className="font-semibold text-porcelain">{t.name}</span>{' '}
                        <span className="font-mono text-ink-3">({t.tokenPrefix}…)</span>
                        {t.revokedAt ? (
                          <span className="ml-2 text-status-err">Revoked</span>
                        ) : t.lastUsedAt ? (
                          <span className="ml-2 text-ink-3">Last used {new Date(t.lastUsedAt).toLocaleDateString()}</span>
                        ) : (
                          <span className="ml-2 text-ink-3">Never used</span>
                        )}
                      </div>
                      {!t.revokedAt && (
                        <Button variant="ghost" onClick={() => handleRevokeToken(t.id)}>
                          Revoke
                        </Button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </Section>

          <Section id="database" title="Database health" description="Live checks from GET /api/v1/system/health.">
            <div className="-mx-5 -my-5">{infra.data ? <SystemHealth items={infra.data} /> : <LoadingRows rows={5} cols={2} />}</div>
          </Section>

          <Section id="security" title="Security and permissions" description="Rules enforced by the API on every request (PRD NFR-03). They are not configurable.">
            <ul className="flex flex-col gap-2 text-sm text-ink-2">
              <li>Personal memories are returned only to their owner and the owner's own agents; the filter is part of the vector-search SQL.</li>
              <li>Agents read shared memory only from projects they are attached to, and only through tools they are permitted.</li>
              <li>Non-members get “not found” for a project, so its existence is not disclosed.</li>
              <li>Every lifecycle decision is recorded with its reason in the event log.</li>
              <li>Passwords are bcrypt-hashed; candidate memories containing secrets are rejected.</li>
            </ul>
            <div className="mt-5 overflow-x-auto rounded-md border border-enamel-600">
              <table className="w-full min-w-[520px] text-sm">
                <thead className="border-b border-enamel-600">
                  <tr>
                    <th className="th">Project role</th>
                    <th className="th">Read shared</th>
                    <th className="th">Write shared</th>
                    <th className="th">Edit / delete others’ memories</th>
                    <th className="th">Manage members</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-enamel-600">
                  {[
                    ['Owner', 1, 1, 1, 1],
                    ['Maintainer', 1, 1, 1, 1],
                    ['Member', 1, 1, 0, 0],
                    ['Viewer', 1, 0, 0, 0],
                  ].map(([r, ...cells]) => (
                    <tr key={r as string}>
                      <td className="px-3 py-2 font-semibold">{r}</td>
                      {cells.map((c, i) => (
                        <td key={i} className="px-3 py-2">
                          {c ? <Check className="h-4 w-4 text-status-ok" aria-label="Allowed" /> : <span className="text-ink-3" aria-label="Not allowed">—</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
