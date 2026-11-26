import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Check, Plus, Search, X } from 'lucide-react';
import type { Agent, AgentPermission } from '../types';
import { useAsync } from '../hooks/useAsync';
import { useDirectory } from '../hooks/useDirectory';
import { listAgents, registerAgent } from '../services/directoryService';
import { useApp } from '../context/AppContext';
import { Button } from '../components/common/Button';
import { Field } from '../components/common/Layout';
import { Modal } from '../components/common/Overlays';
import { listEvents, listTraces } from '../services/observabilityService';
import { EmptyState, ErrorState, KeyValue, LoadingRows, PageHeader, Panel, Select } from '../components/common/Layout';
import { Drawer } from '../components/common/Overlays';
import { Avatar, ConnectionStatus, DemoBadge, RouteChip, StatusBadge } from '../components/common/Badges';
import { AXIS, ChartTooltip, GRID } from '../components/common/ChartBits';
import { EVENT_META } from '../utils/vocab';
import { cx, formatDate, formatDateTime, timeAgo } from '../utils/format';

const TOOLS: AgentPermission[] = ['memory_store', 'memory_search', 'memory_get', 'memory_update', 'memory_delete', 'memory_consolidate', 'memory_feedback'];

function AgentDrawer({ agent, onClose }: { agent: Agent; onClose: () => void }) {
  const dir = useDirectory();
  const traces = useAsync(() => listTraces({ agent: agent.id, pageSize: 200 }), [agent.id]);
  const events = useAsync(() => listEvents({ group: 'notable', pageSize: 200 }), []);
  const mine = useMemo(() => traces.data?.items ?? [], [traces.data]);
  const daily = useMemo(() => {
    return Array.from({ length: 14 }).map((_, i) => {
      const d = new Date(Date.now() - (13 - i) * 86_400_000).toISOString().slice(0, 10);
      return { date: d, retrievals: mine.filter((t) => t.at.slice(0, 10) === d).length };
    });
  }, [mine]);
  const contributions = Array.from(dir.memories.values())
    .filter((m) => m.agentId === agent.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const ops = useMemo(
    () =>
      [
        ...(events.data?.items ?? [])
          .filter((e) => e.actorId === agent.id && e.memoryId)
          .map((e) => ({ key: e.id, at: e.at, line: EVENT_META[e.kind].line, label: e.kind === 'created' ? 'memory_store' : 'memory_update', text: `${e.memoryId} · ${e.summary}`, to: `/memories?id=${e.memoryId}` })),
        ...mine.map((t) => ({ key: t.id, at: t.at, line: 'retrieval' as const, label: 'memory_search', text: `“${t.query}” → ${(t.selectedCodes ?? []).join(', ') || 'no results'}`, to: `/traces?id=${t.id}` })),
      ]
        .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
        .slice(0, 10),
    [events.data, mine, agent.id],
  );

  return (
    <Drawer
      title={agent.name}
      subtitle={
        <>
          <ConnectionStatus s={agent.status} />
          <span>{agent.type} agent</span>
          <span>via {agent.protocol}</span>
        </>
      }
      onClose={onClose}
    >
      <section className="border-b border-enamel-600 px-5 py-5">
        <p className="max-w-[70ch] text-sm text-ink-2">{agent.description}</p>
        <div className="mt-4">
          <KeyValue
            cols={3}
            items={[
              { k: 'Owner', v: dir.userName(agent.ownerId) },
              { k: 'Registered', v: <span className="font-mono text-xs">{formatDate(agent.registeredAt)}</span> },
              { k: 'Last active', v: <span className="font-mono text-xs">{timeAgo(agent.lastActiveAt)}</span> },
              { k: 'Memories contributed', v: <span className="font-mono">{agent.memoriesContributed}</span> },
              { k: 'Retrievals', v: <span className="font-mono">{agent.retrievalCount}</span> },
              { k: 'Agent ID', v: <span className="font-mono text-xs">{agent.id}</span> },
            ]}
          />
        </div>
      </section>
      <section className="grid gap-5 border-b border-enamel-600 px-5 py-5 md:grid-cols-2">
        <div>
          <h3 className="label-caps mb-3">MCP tool permissions</h3>
          <ul className="grid gap-1.5">
            {TOOLS.map((t) => {
              const ok = agent.permissions.includes(t);
              return (
                <li key={t} className={cx('flex items-center gap-2 font-mono text-xs', ok ? 'text-porcelain' : 'text-ink-3')}>
                  {ok ? <Check className="h-3.5 w-3.5 text-status-ok" aria-label="Allowed" /> : <X className="h-3.5 w-3.5" aria-label="Not allowed" />}
                  {t}
                </li>
              );
            })}
          </ul>
        </div>
        <div>
          <h3 className="label-caps mb-3">Associated projects</h3>
          {agent.projectIds.length === 0 ? (
            <p className="text-sm text-ink-3">None. The agent can only read its owner’s personal memories.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {agent.projectIds.map((pid) => (
                <li key={pid}>
                  <Link to={`/projects?id=${pid}`} className="block rounded-md border border-enamel-600 px-3 py-2 text-sm hover:border-enamel-500 hover:bg-enamel-750">
                    {dir.projectName(pid)}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      <section className="border-b border-enamel-600 px-5 py-5">
        <h3 className="label-caps mb-3">Retrieval activity, last 14 days</h3>
        <div className="h-36">
          <ResponsiveContainer>
            <BarChart data={daily} margin={{ top: 4, right: 4, left: -26, bottom: 0 }} barCategoryGap={2}>
              <CartesianGrid {...GRID} />
              <XAxis dataKey="date" tickFormatter={(d) => formatDate(`${d}T12:00:00Z`)} {...AXIS} tickLine={false} minTickGap={24} />
              <YAxis {...AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip content={<ChartTooltip labelFormat={(l) => formatDate(`${l}T12:00:00Z`)} />} cursor={{ fill: '#1B2A58' }} />
              <Bar isAnimationActive={false} dataKey="retrievals" name="Retrievals" fill="#3B7FF0" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
      <section className="border-b border-enamel-600 px-5 py-5">
        <h3 className="label-caps mb-3">Memory contributions ({contributions.length})</h3>
        {contributions.length === 0 ? (
          <p className="text-sm text-ink-3">This agent has not stored any memories.</p>
        ) : (
          <ul className="divide-y divide-enamel-600 rounded-md border border-enamel-600">
            {contributions.map((m) => (
              <li key={m.id}>
                <Link to={`/memories?id=${m.id}`} className="row-hover flex items-center gap-3 px-3 py-2.5">
                  <span className="font-mono text-xs text-link">{m.id}</span>
                  <span className={cx('min-w-0 flex-1 truncate text-sm', m.status === 'superseded' && 'text-ink-3 line-through decoration-[#E0463C]')}>{m.title}</span>
                  <span className="hidden font-mono text-2xs text-ink-3 sm:block">{formatDate(m.createdAt)}</span>
                  <StatusBadge status={m.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="px-5 py-5">
        <h3 className="label-caps mb-3">Recent operations</h3>
        {!traces.data ? (
          <LoadingRows rows={4} cols={2} />
        ) : ops.length === 0 ? (
          <p className="text-sm text-ink-3">No operations recorded.</p>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {ops.map((o) => (
              <li key={o.key}>
                <Link to={o.to} className="flex items-start gap-3 hover:text-link">
                  <RouteChip line={o.line} label={o.label} className="mt-0.5 w-[122px] justify-center normal-case tracking-normal" />
                  <span className="min-w-0 flex-1 text-sm text-ink-2">{o.text}</span>
                  <span className="shrink-0 font-mono text-2xs text-ink-3">{formatDateTime(o.at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Drawer>
  );
}


const ALL_TOOLS: AgentPermission[] = ['memory_store', 'memory_search', 'memory_get', 'memory_update', 'memory_delete', 'memory_consolidate', 'memory_feedback'];

function RegisterAgentDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { notify } = useApp();
  const dir = useDirectory();
  const [name, setName] = useState('');
  const [agentType, setAgentType] = useState('Coding');
  const [description, setDescription] = useState('');
  const [protocol, setProtocol] = useState<'MCP' | 'REST'>('REST');
  const [perms, setPerms] = useState<string[]>(['memory_store', 'memory_search', 'memory_get']);
  const [projects, setProjects] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const toggle = (xs: string[], x: string) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);
  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      const a = await registerAgent({ name, agentType, description, protocol, permissions: perms, projectIds: projects });
      notify({ tone: 'success', title: a.name + ' registered', body: a.permissions.length + ' tool permissions, ' + a.projectIds.length + ' project(s).' });
      onCreated(a.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      title="Register an agent"
      description="An agent acts for you. It can only use the tools you grant and only read shared memory of projects it is attached to."
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} loading={saving}>
            Register agent
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="ag-name">
          <input id="ag-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Coding Agent" />
        </Field>
        <Field label="Type" htmlFor="ag-type">
          <Select id="ag-type" value={agentType} onChange={setAgentType}>
            {['Coding', 'Frontend', 'Testing', 'Research', 'Documentation', 'Review', 'Planning', 'Other'].map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Description" htmlFor="ag-desc">
            <textarea id="ag-desc" className="input h-20 resize-y py-2" value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
        </div>
        <Field label="Protocol" htmlFor="ag-proto" hint="MCP connections arrive in Milestone 5; registration works today.">
          <Select id="ag-proto" value={protocol} onChange={(v) => setProtocol(v as 'MCP' | 'REST')}>
            <option value="REST">REST</option>
            <option value="MCP">MCP</option>
          </Select>
        </Field>
        <fieldset className="sm:col-span-2">
          <legend className="mb-2 text-xs font-semibold text-ink-2">Tool permissions</legend>
          <div className="flex flex-wrap gap-2">
            {ALL_TOOLS.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={perms.includes(t)}
                onClick={() => setPerms((p) => toggle(p, t))}
                className={cx('rounded-full border px-3 py-1 font-mono text-xs transition-colors', perms.includes(t) ? 'border-line-cobalt bg-line-cobalt/20 text-porcelain' : 'border-enamel-500 text-ink-2 hover:text-porcelain')}
              >
                {t}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="sm:col-span-2">
          <legend className="mb-2 text-xs font-semibold text-ink-2">Attach to projects (you need write access)</legend>
          <div className="flex flex-wrap gap-2">
            {dir.projectList.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={projects.includes(p.id)}
                onClick={() => setProjects((x) => toggle(x, p.id))}
                className={cx('rounded-full border px-3 py-1 text-xs font-semibold transition-colors', projects.includes(p.id) ? 'border-line-green bg-line-green/20 text-porcelain' : 'border-enamel-500 text-ink-2 hover:text-porcelain')}
              >
                {p.name}
              </button>
            ))}
          </div>
        </fieldset>
        {error && (
          <p role="alert" className="rounded-md border border-[#E0463C]/50 bg-[#E0463C]/10 px-3 py-2 text-sm text-[#FFB3AD] sm:col-span-2">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

export default function AgentsPage() {
  const dir = useDirectory();
  const [params, setParams] = useSearchParams();
  const agents = useAsync(() => listAgents(), []);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const list = (agents.data ?? []).filter((a) => (!status || a.status === status) && (!q || `${a.name} ${a.type} ${dir.userName(a.ownerId)}`.toLowerCase().includes(q.toLowerCase())));
  const open = agents.data?.find((a) => a.id === params.get('id'));
  const [registering, setRegistering] = useState(false);

  return (
    <div>
      <PageHeader
        title="AI Agents"
        description="Agents registered with AgentMemory. Each acts for one owner, belongs to zero or more projects, and may only call the MCP tools it is permitted."
        meta={<DemoBadge />}
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setRegistering(true)}>
            Register agent
          </Button>
        }
      />
      <Panel flush>
        <div className="flex flex-col gap-2 border-b border-enamel-600 p-4 sm:flex-row">
          <label className="relative flex-1">
            <span className="sr-only">Search agents</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, type or owner" className="input pl-9" />
          </label>
          <Select ariaLabel="Connection status" value={status} onChange={setStatus} className="sm:w-48">
            <option value="">Any connection status</option>
            <option value="connected">Connected</option>
            <option value="idle">Idle</option>
            <option value="disconnected">Disconnected</option>
          </Select>
        </div>
        {agents.error ? (
          <ErrorState error={agents.error} onRetry={agents.reload} />
        ) : !agents.data ? (
          <LoadingRows rows={7} cols={6} />
        ) : list.length === 0 ? (
          <EmptyState title="No agents match" body="Clear the search or status filter." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px]">
              <thead className="border-b border-enamel-600">
                <tr>
                  <th className="th">Agent</th>
                  <th className="th">Owner</th>
                  <th className="th">Projects</th>
                  <th className="th">Connection</th>
                  <th className="th text-right">Memories contributed</th>
                  <th className="th text-right">Retrievals</th>
                  <th className="th text-right">Last active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-enamel-600">
                {list.map((a) => (
                  <tr key={a.id} tabIndex={0} className="row-hover" onClick={() => setParams({ id: a.id })} onKeyDown={(e) => e.key === 'Enter' && setParams({ id: a.id })}>
                    <td className="td">
                      <span className="block font-semibold">{a.name}</span>
                      <span className="text-xs text-ink-3">
                        {a.type} · {a.protocol}
                      </span>
                    </td>
                    <td className="td">
                      <span className="inline-flex items-center gap-2 whitespace-nowrap text-ink-2">
                        <Avatar initials={dir.users.get(a.ownerId)?.initials ?? '?'} size="sm" />
                        {dir.userName(a.ownerId)}
                      </span>
                    </td>
                    <td className="td max-w-[260px] text-ink-2">
                      <span className="block truncate">{a.projectIds.length ? a.projectIds.map((p) => dir.projectName(p)).join(', ') : 'Personal only'}</span>
                    </td>
                    <td className="td">
                      <ConnectionStatus s={a.status} />
                    </td>
                    <td className="td text-right font-mono tnum">{a.memoriesContributed}</td>
                    <td className="td text-right font-mono tnum">{a.retrievalCount}</td>
                    <td className="td whitespace-nowrap text-right font-mono text-xs tnum text-ink-3">{timeAgo(a.lastActiveAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {open && <AgentDrawer agent={open} onClose={() => setParams({})} />}
      {registering && (
        <RegisterAgentDialog
          onClose={() => setRegistering(false)}
          onCreated={(id) => {
            setRegistering(false);
            setParams({ id });
          }}
        />
      )}
    </div>
  );
}
