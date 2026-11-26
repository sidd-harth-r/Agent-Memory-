import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Plus, Search, X } from 'lucide-react';
import type { LifecycleStatus, MemoryQuery, MemoryType } from '../types';
import { useApp } from '../context/AppContext';
import { useAsync } from '../hooks/useAsync';
import { useDirectory } from '../hooks/useDirectory';
import { listMemories } from '../services/memoryService';
import { Button } from '../components/common/Button';
import { EmptyState, ErrorState, LoadingRows, PageHeader, Pagination, Panel, Select } from '../components/common/Layout';
import { DemoBadge, ScopeBadge, ScoreBar, StatusBadge, TypeBadge } from '../components/common/Badges';
import { MemoryDrawer } from '../components/memories/MemoryDrawer';
import { MemoryFormDialog } from '../components/memories/MemoryFormDialog';
import { STATUS_META, STATUS_ORDER, TYPE_META, TYPE_ORDER } from '../utils/vocab';
import { cx, timeAgo } from '../utils/format';

type SortKey = NonNullable<MemoryQuery['sortBy']>;

export default function MemoriesPage() {
  const { projectId: ctxProject } = useApp();
  const dir = useDirectory();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [type, setType] = useState<MemoryType | ''>('');
  const [status, setStatus] = useState<LifecycleStatus | ''>((params.get('status') as LifecycleStatus) ?? '');
  const [project, setProject] = useState<string>(ctxProject);
  const [scope, setScope] = useState<'all' | 'personal' | 'shared'>((params.get('scope') as 'personal') ?? 'all');
  const [minImp, setMinImp] = useState('0');
  const [minConf, setMinConf] = useState('0');
  const [sortBy, setSortBy] = useState<SortKey>('updatedAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const openId = params.get('id');

  useEffect(() => setProject(ctxProject), [ctxProject]);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 220);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => setPage(1), [debounced, type, status, project, scope, minImp, minConf, sortBy, sortDir]);

  const q: MemoryQuery = {
    search: debounced,
    types: type ? [type] : undefined,
    statuses: status ? [status] : undefined,
    projectId: project,
    scope,
    minImportance: Number(minImp),
    minConfidence: Number(minConf),
    sortBy,
    sortDir,
    page,
    pageSize: 10,
  };
  const res = useAsync(() => listMemories(q), [JSON.stringify(q)]);
  const active = [type, status, scope !== 'all', minImp !== '0', minConf !== '0', debounced, project !== 'all' && project !== ctxProject].filter(Boolean).length;

  const openMemory = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('id', id);
    else next.delete('id');
    setParams(next, { replace: !id });
  };
  const clear = () => {
    setSearch('');
    setType('');
    setStatus('');
    setScope('all');
    setMinImp('0');
    setMinConf('0');
    setProject(ctxProject);
  };
  const sortHeader = (key: SortKey, label: string, align = 'text-left') => (
    <th className={cx('th', align)} aria-sort={sortBy === key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        className={cx('inline-flex items-center gap-1 uppercase hover:text-porcelain', sortBy === key && 'text-porcelain')}
        onClick={() => {
          if (sortBy === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
          else {
            setSortBy(key);
            setSortDir('desc');
          }
        }}
      >
        {label}
        {sortBy === key && (sortDir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
      </button>
    </th>
  );

  return (
    <div>
      <PageHeader
        title="Memories"
        description="Every memory the engine has accepted, with its scores, scope and lifecycle state. Select a row to inspect its versions, retrievals and history."
        meta={<DemoBadge />}
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
            Propose memory
          </Button>
        }
      />

      <Panel flush>
        <div className="flex flex-col gap-3 border-b border-enamel-600 p-4">
          <div className="flex flex-col gap-3 lg:flex-row">
            <label className="relative flex-1">
              <span className="sr-only">Search memories</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title, content, tags or ID (e.g. M-0142)" className="input pl-9" />
            </label>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Select ariaLabel="Sort by" value={sortBy} onChange={(v) => setSortBy(v as SortKey)} className="sm:w-44">
                <option value="updatedAt">Sort: last updated</option>
                <option value="importance">Sort: importance</option>
                <option value="confidence">Sort: confidence</option>
              </Select>
              <Button aria-label={`Sort ${sortDir === 'asc' ? 'descending' : 'ascending'}`} onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))} icon={sortDir === 'asc' ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}>
                {sortDir === 'asc' ? 'Ascending' : 'Descending'}
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
            <Select ariaLabel="Memory type" value={type} onChange={(v) => setType(v as MemoryType | '')}>
              <option value="">All types</option>
              {TYPE_ORDER.map((t) => (
                <option key={t} value={t}>
                  {TYPE_META[t].label}
                </option>
              ))}
            </Select>
            <Select ariaLabel="Lifecycle status" value={status} onChange={(v) => setStatus(v as LifecycleStatus | '')}>
              <option value="">All states</option>
              {STATUS_ORDER.map((s) => (
                <option key={s} value={s}>
                  {STATUS_META[s].label}
                </option>
              ))}
            </Select>
            <Select ariaLabel="Project" value={project} onChange={setProject}>
              <option value="all">All projects</option>
              {dir.projectList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
            <Select ariaLabel="Scope" value={scope} onChange={(v) => setScope(v as 'all')}>
              <option value="all">Personal + shared</option>
              <option value="shared">Shared only</option>
              <option value="personal">Personal only</option>
            </Select>
            <Select ariaLabel="Minimum importance" value={minImp} onChange={setMinImp}>
              <option value="0">Any importance</option>
              <option value="0.5">Importance ≥ 0.50</option>
              <option value="0.7">Importance ≥ 0.70</option>
              <option value="0.85">Importance ≥ 0.85</option>
            </Select>
            <Select ariaLabel="Minimum confidence" value={minConf} onChange={setMinConf}>
              <option value="0">Any confidence</option>
              <option value="0.7">Confidence ≥ 0.70</option>
              <option value="0.85">Confidence ≥ 0.85</option>
              <option value="0.9">Confidence ≥ 0.90</option>
            </Select>
          </div>
          {active > 0 && (
            <div className="flex items-center gap-3 text-xs text-ink-3">
              <span>
                {active} filter{active > 1 ? 's' : ''} applied
              </span>
              <button type="button" onClick={clear} className="inline-flex items-center gap-1 font-semibold text-link hover:underline">
                <X className="h-3 w-3" /> Clear filters
              </button>
            </div>
          )}
        </div>

        {res.error ? (
          <ErrorState error={res.error} onRetry={res.reload} />
        ) : !res.data ? (
          <LoadingRows rows={10} cols={6} />
        ) : res.data.items.length === 0 ? (
          <EmptyState
            title="No memories match these filters"
            body="Widen the importance or confidence threshold, or clear the filters to see every memory."
            action={
              <Button size="sm" onClick={clear}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <>
            <div className={cx('overflow-x-auto transition-opacity', res.loading && 'opacity-60')}>
              <table className="w-full min-w-[820px]">
                <thead className="border-b border-enamel-600">
                  <tr>
                    <th className="th">Memory</th>
                    <th className="th">Type · scope</th>
                    {sortHeader('importance', 'Importance')}
                    {sortHeader('confidence', 'Confidence')}
                    <th className="th">Source agent · project</th>
                    <th className="th">State</th>
                    {sortHeader('updatedAt', 'Updated', 'hidden text-right xl:table-cell')}
                  </tr>
                </thead>
                <tbody className="divide-y divide-enamel-600">
                  {res.data.items.map((m) => (
                    <tr
                      key={m.id}
                      tabIndex={0}
                      onClick={() => openMemory(m.id)}
                      onKeyDown={(e) => e.key === 'Enter' && openMemory(m.id)}
                      className={cx('row-hover focus-visible:bg-enamel-750 focus-visible:outline-none', openId === m.id && 'bg-enamel-750')}
                    >
                      <td className="td">
                        <span className="font-mono text-xs text-link">{m.id}</span>
                        <span className={cx('block max-w-[250px] truncate font-semibold xl:max-w-[380px]', (m.status === 'superseded' || m.status === 'deleted') && 'text-ink-3 line-through decoration-[#E0463C] decoration-2')}>{m.title}</span>
                      </td>
                      <td className="td">
                        <span className="flex flex-col items-start gap-1.5">
                          <TypeBadge type={m.type} />
                          <ScopeBadge scope={m.scope} />
                        </span>
                      </td>
                      <td className="td">
                        <ScoreBar value={m.importance} color="#C9702A" width="w-8 xl:w-12" />
                      </td>
                      <td className="td">
                        <ScoreBar value={m.confidence} color="#D55181" width="w-8 xl:w-12" />
                      </td>
                      <td className="td max-w-[170px] text-ink-2" title={dir.projectName(m.projectId)}>
                        <span className="block whitespace-nowrap">{dir.agentName(m.agentId)}</span>
                        <span className="block truncate text-xs text-ink-3">{m.projectId ? dir.projectName(m.projectId) : 'No project'}</span>
                      </td>
                      <td className="td">
                        <StatusBadge status={m.status} />
                      </td>
                      <td className="td hidden whitespace-nowrap text-right font-mono text-xs tnum text-ink-3 xl:table-cell">{timeAgo(m.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={res.data.page} pageSize={res.data.pageSize} total={res.data.total} onPage={setPage} />
          </>
        )}
      </Panel>

      {openId && <MemoryDrawer id={openId} onClose={() => openMemory(null)} onNavigate={openMemory} siblings={res.data?.items.map((m) => m.id)} />}
      {creating && (
        <MemoryFormDialog
          onClose={() => setCreating(false)}
          onSaved={(code) => {
            setCreating(false);
            openMemory(code);
          }}
        />
      )}
    </div>
  );
}
