import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Lock, Plus, Users } from 'lucide-react';
import type { Project, ProjectMember, ProjectRole } from '../types';
import { useApp } from '../context/AppContext';
import { useAsync } from '../hooks/useAsync';
import { useDirectory } from '../hooks/useDirectory';
import { addProjectMember, createProject, listProjects, listUsers, removeProjectMember } from '../services/directoryService';
import { listMemories } from '../services/memoryService';
import { listEvents, listTraces } from '../services/observabilityService';
import { Button } from '../components/common/Button';
import { EmptyState, ErrorState, Field, KeyValue, LoadingRows, PageHeader, Panel } from '../components/common/Layout';
import { Drawer, Modal } from '../components/common/Overlays';
import { Avatar, DemoBadge, RouteChip, StatusBadge, TypeBadge } from '../components/common/Badges';
import { EVENT_META } from '../utils/vocab';
import { cx, formatDate, timeAgo } from '../utils/format';

const STATUS_STYLE: Record<Project['status'], string> = {
  active: 'text-status-ok',
  paused: 'text-status-warn',
  archived: 'text-ink-3',
};

function ProjectStatus({ s }: { s: Project['status'] }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 text-xs font-semibold capitalize', STATUS_STYLE[s])}>
      <span aria-hidden className={cx('h-2 w-2 rounded-full', s === 'active' ? 'bg-status-ok' : s === 'paused' ? 'bg-status-warn' : 'border-2 border-ink-3')} />
      {s}
    </span>
  );
}

function CreateProjectDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (p: Project) => void }) {
  const { notify, user } = useApp();
  const dir = useDirectory();
  const allUsers = useAsync(() => listUsers(), []);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [members, setMembers] = useState<Record<string, ProjectRole | ''>>({});
  const [agents, setAgents] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      const ms: ProjectMember[] = Object.entries(members)
        .filter(([, r]) => r)
        .map(([userId, role]) => ({ userId, role: role as ProjectRole }));
      const p = await createProject({ name, description, members: ms, agentIds: agents });
      notify({ tone: 'success', title: `Project “${p.name}” created`, body: `${p.members.length} members and ${p.agentIds.length} agents can now share memory.` });
      onCreated(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Create project"
      description="A project is a shared memory scope. Members' agents can read and write its shared memories; personal memories stay with their owners."
      onClose={onClose}
      size="lg"
      footer={
        <>
          <span className="mr-auto self-center text-xs text-ink-3">You become the owner.</span>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} loading={saving}>
            Create project
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="Project name" htmlFor="pj-name">
          <input id="pj-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Agent Evaluation Harness" />
        </Field>
        <Field label="Description" htmlFor="pj-desc">
          <textarea id="pj-desc" className="input h-20 resize-y py-2" value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <fieldset>
          <legend className="mb-2 text-xs font-semibold text-ink-2">Members (you are the owner)</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(allUsers.data ?? [])
              .filter((u) => u.id !== user?.id)
              .map((u) => (
                <label key={u.id} className="flex items-center gap-3 rounded-md border border-enamel-600 px-3 py-2">
                  <Avatar initials={u.initials} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-sm">{u.name}</span>
                  <select
                    aria-label={`Role for ${u.name}`}
                    value={members[u.id] ?? ''}
                    onChange={(e) => setMembers((m) => ({ ...m, [u.id]: e.target.value as ProjectRole }))}
                    className="h-8 rounded border border-enamel-600 bg-enamel-850 px-2 text-xs text-porcelain"
                  >
                    <option value="">Not a member</option>
                    <option value="maintainer">Maintainer</option>
                    <option value="member">Member</option>
                    <option value="viewer">Viewer</option>
                  </select>
                </label>
              ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-xs font-semibold text-ink-2">Connected agents</legend>
          <div className="flex flex-wrap gap-2">
            {dir.agentList.filter((a) => a.ownerId === user?.id).map((a) => {
              const on = agents.includes(a.id);
              return (
                <button
                  key={a.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setAgents((xs) => (on ? xs.filter((x) => x !== a.id) : [...xs, a.id]))}
                  className={cx('rounded-full border px-3 py-1 text-xs font-semibold transition-colors', on ? 'border-line-cobalt bg-line-cobalt/20 text-porcelain' : 'border-enamel-500 text-ink-2 hover:text-porcelain')}
                >
                  {a.name}
                </button>
              );
            })}
          </div>
        </fieldset>
        {error && (
          <p role="alert" className="rounded-md border border-[#E0463C]/50 bg-[#E0463C]/10 px-3 py-2 text-sm text-[#FFB3AD]">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

function ProjectDrawer({ project, onClose }: { project: Project; onClose: () => void }) {
  const dir = useDirectory();
  const { user, notify } = useApp();
  const mems = useAsync(() => listMemories({ projectId: project.id, pageSize: 200, sortBy: 'importance' }), [project.id]);
  const events = useAsync(() => listEvents({ project: project.id, group: 'notable', pageSize: 12 }), [project.id]);
  const traces = useAsync(() => listTraces({ project: project.id, pageSize: 6 }), [project.id]);
  const allUsers = useAsync(() => listUsers(), []);
  const myRole = project.members.find((m) => m.userId === user?.id)?.role;
  const canManage = myRole === 'owner' || myRole === 'maintainer';
  const [newMember, setNewMember] = useState('');
  const [newRole, setNewRole] = useState<'maintainer' | 'member' | 'viewer'>('member');
  const memberAction = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      notify({ tone: 'success', title: ok });
    } catch (e) {
      notify({ tone: 'error', title: 'Membership change failed', body: e instanceof Error ? e.message : String(e) });
    }
  };
  const shared = mems.data?.items.filter((m) => m.scope === 'shared' && m.status !== 'deleted') ?? [];
  const personal = mems.data?.items.filter((m) => m.scope === 'personal' && m.status !== 'deleted') ?? [];
  const activity = useMemo(() => {
    const ev = (events.data?.items ?? []).filter((e) => !['classified', 'scored', 'embedded', 'validated'].includes(e.kind)).slice(0, 8);
    const tr = traces.data?.items ?? [];
    return [
      ...ev.map((e) => ({ at: e.at, key: e.id, line: EVENT_META[e.kind]?.line ?? 'ingestion', label: EVENT_META[e.kind]?.label ?? e.kind, text: `${e.memoryId || 'candidate'} · ${e.summary}`, to: `/lifecycle?event=${e.id}` })),
      ...tr.map((t) => ({ at: t.at, key: t.id, line: 'retrieval' as const, label: 'Retrieval', text: `${dir.agentName(t.agentId)}: “${t.query}”`, to: `/traces?id=${t.id}` })),
    ]
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .slice(0, 10);
  }, [events.data, traces.data, dir]);

  return (
    <Drawer title={project.name} subtitle={<><ProjectStatus s={project.status} /> <span>Created {formatDate(project.createdAt)}</span></>} onClose={onClose}>
      <div className="flex flex-col gap-0">
        <section className="border-b border-enamel-600 px-5 py-5">
          <p className="max-w-[70ch] text-sm text-ink-2">{project.description || 'No description.'}</p>
          <div className="mt-4">
            <KeyValue
              cols={3}
              items={[
                { k: 'Owner', v: dir.userName(project.ownerId) },
                { k: 'Shared memories', v: <span className="font-mono">{shared.length}</span> },
                { k: 'Last activity', v: <span className="font-mono text-xs">{timeAgo(project.lastActivityAt)}</span> },
              ]}
            />
          </div>
        </section>
        <section className="grid gap-5 border-b border-enamel-600 px-5 py-5 md:grid-cols-2">
          <div>
            <h3 className="label-caps mb-3">Members ({project.members.length})</h3>
            <ul className="flex flex-col gap-2">
              {project.members.map((m) => {
                const u = dir.users.get(m.userId);
                return (
                  <li key={m.userId} className="flex items-center gap-3">
                    <Avatar initials={u?.initials ?? '?'} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{u?.name}</span>
                      <span className="block truncate text-xs text-ink-3">{u?.role}</span>
                    </span>
                    <span className="text-xs capitalize text-ink-2">{m.role}</span>
                    {canManage && m.role !== 'owner' && (
                      <button type="button" className="text-xs font-semibold text-[#FF8A80] hover:underline" onClick={() => memberAction(() => removeProjectMember(project.id, m.userId), `${u?.name ?? 'Member'} removed`)}>
                        Remove
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            {canManage && (
              <div className="mt-3 flex flex-wrap gap-2">
                <select aria-label="User to add" value={newMember} onChange={(e) => setNewMember(e.target.value)} className="h-8 min-w-0 flex-1 rounded border border-enamel-600 bg-enamel-850 px-2 text-xs text-porcelain">
                  <option value="">Add a member…</option>
                  {(allUsers.data ?? []).filter((u) => !project.members.some((m) => m.userId === u.id)).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
                <select aria-label="Role" value={newRole} onChange={(e) => setNewRole(e.target.value as 'member')} className="h-8 rounded border border-enamel-600 bg-enamel-850 px-2 text-xs text-porcelain">
                  <option value="maintainer">Maintainer</option>
                  <option value="member">Member</option>
                  <option value="viewer">Viewer</option>
                </select>
                <Button size="sm" disabled={!newMember} onClick={() => memberAction(() => addProjectMember(project.id, newMember, newRole), 'Member added').then(() => setNewMember(''))}>
                  Add
                </Button>
              </div>
            )}
          </div>
          <div>
            <h3 className="label-caps mb-3">Connected agents ({project.agentIds.length})</h3>
            {project.agentIds.length === 0 ? (
              <p className="text-sm text-ink-3">No agents connected yet.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {project.agentIds.map((id) => {
                  const a = dir.agents.get(id);
                  return (
                    <li key={id}>
                      <Link to={`/agents?id=${id}`} className="flex items-center justify-between gap-3 rounded-md border border-enamel-600 px-3 py-2 hover:border-enamel-500 hover:bg-enamel-750">
                        <span className="text-sm font-semibold">{a?.name}</span>
                        <span className="text-xs text-ink-3">{a && dir.userName(a.ownerId)}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
        <section className="border-b border-enamel-600 px-5 py-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="label-caps flex items-center gap-2">
              <Users className="h-3.5 w-3.5" /> Shared project memory ({shared.length})
            </h3>
            <Link to={`/memories`} className="text-xs font-semibold text-link hover:underline">
              Open in Memories
            </Link>
          </div>
          {mems.error ? (
            <ErrorState error={mems.error} onRetry={mems.reload} />
          ) : !mems.data ? (
            <LoadingRows rows={4} cols={3} />
          ) : shared.length === 0 ? (
            <EmptyState title="No shared memories yet" body="Memories that agents store with shared scope in this project will appear here." />
          ) : (
            <ul className="divide-y divide-enamel-600 rounded-md border border-enamel-600">
              {shared.slice(0, 8).map((m) => (
                <li key={m.id}>
                  <Link to={`/memories?id=${m.id}`} className="row-hover flex items-center gap-3 px-3 py-2.5">
                    <span className="font-mono text-xs text-link">{m.id}</span>
                    <span className={cx('min-w-0 flex-1 truncate text-sm', m.status === 'superseded' && 'text-ink-3 line-through decoration-[#E0463C]')}>{m.title}</span>
                    <TypeBadge type={m.type} />
                    <StatusBadge status={m.status} />
                  </Link>
                </li>
              ))}
              {shared.length > 8 && <li className="px-3 py-2 text-xs text-ink-3">+{shared.length - 8} more</li>}
            </ul>
          )}
          <div className="mt-4 flex items-start gap-3 rounded-md border border-[#9085E9]/40 bg-[#9085E9]/[0.08] px-3 py-2.5 text-sm text-ink-2">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#C3BCF7]" aria-hidden />
            <p>
              <span className="font-semibold text-porcelain">{personal.length} personal {personal.length === 1 ? 'memory is' : 'memories are'}</span> tagged with this project. Only their owners’ agents can retrieve them;{' '}
              other members’ agents never see them, even in search.
            </p>
          </div>
        </section>
        <section className="px-5 py-5">
          <h3 className="label-caps mb-3">Recent project activity</h3>
          {activity.length === 0 ? (
            <p className="text-sm text-ink-3">No activity recorded.</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {activity.map((a) => (
                <li key={a.key}>
                  <Link to={a.to} className="flex items-start gap-3 hover:text-link">
                    <RouteChip line={a.line} label={a.label} className="mt-0.5 w-[118px] justify-center" />
                    <span className="min-w-0 flex-1 text-sm text-ink-2">{a.text}</span>
                    <span className="shrink-0 font-mono text-2xs text-ink-3">{timeAgo(a.at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Drawer>
  );
}

export default function ProjectsPage() {
  const dir = useDirectory();
  const { setProjectId } = useApp();
  const [params, setParams] = useSearchParams();
  const projects = useAsync(() => listProjects(), []);
  const [creating, setCreating] = useState(false);
  const openId = params.get('id');
  const open = projects.data?.find((p) => p.id === openId);

  return (
    <div>
      <PageHeader
        title="Projects"
        description="A project is a shared memory scope. Every authorised member and agent reads its shared memories; personal memories never cross between users."
        meta={<DemoBadge />}
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
            New project
          </Button>
        }
      />
      <Panel flush>
        {projects.error ? (
          <ErrorState error={projects.error} onRetry={projects.reload} />
        ) : !projects.data ? (
          <LoadingRows rows={4} cols={6} />
        ) : projects.data.length === 0 ? (
          <EmptyState title="No projects yet" body="Create a project to let several agents share memory." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px]">
              <thead className="border-b border-enamel-600">
                <tr>
                  <th className="th w-[34%]">Project</th>
                  <th className="th">Owner</th>
                  <th className="th text-right">Members</th>
                  <th className="th text-right">Agents</th>
                  <th className="th text-right">Shared memories</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Last activity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-enamel-600">
                {projects.data.map((p) => (
                  <tr key={p.id} tabIndex={0} className="row-hover" onClick={() => setParams({ id: p.id })} onKeyDown={(e) => e.key === 'Enter' && setParams({ id: p.id })}>
                    <td className="td">
                      <span className="block font-semibold">{p.name}</span>
                      <span className="block max-w-[460px] truncate text-xs text-ink-3">{p.description}</span>
                    </td>
                    <td className="td whitespace-nowrap text-ink-2">{dir.userName(p.ownerId)}</td>
                    <td className="td text-right">
                      <span className="inline-flex -space-x-1.5">
                        {p.members.slice(0, 4).map((m) => (
                          <Avatar key={m.userId} initials={dir.users.get(m.userId)?.initials ?? '?'} size="sm" />
                        ))}
                      </span>
                    </td>
                    <td className="td text-right font-mono tnum">{p.agentIds.length}</td>
                    <td className="td text-right font-mono tnum">{p.sharedMemoryCount}</td>
                    <td className="td">
                      <ProjectStatus s={p.status} />
                    </td>
                    <td className="td whitespace-nowrap text-right font-mono text-xs tnum text-ink-3">{timeAgo(p.lastActivityAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {open && <ProjectDrawer project={open} onClose={() => setParams({})} />}
      {creating && (
        <CreateProjectDialog
          onClose={() => setCreating(false)}
          onCreated={(p) => {
            setCreating(false);
            setProjectId(p.id);
            setParams({ id: p.id });
          }}
        />
      )}
    </div>
  );
}
