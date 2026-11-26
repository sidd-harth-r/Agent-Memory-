import { useState } from 'react';
import type { IngestionResult, Memory, MemoryInput, MemoryType, Scope } from '../../types';
import { useApp } from '../../context/AppContext';
import { useDirectory } from '../../hooks/useDirectory';
import { createMemory, updateMemory } from '../../services/memoryService';
import { TYPE_META, TYPE_ORDER } from '../../utils/vocab';
import { Modal } from '../common/Overlays';
import { Button } from '../common/Button';
import { Field, Select } from '../common/Layout';
import { cx } from '../../utils/format';

const DECISION_COPY: Record<IngestionResult['decision'], { title: string; tone: 'success' | 'error' | 'info' }> = {
  stored: { title: 'Stored', tone: 'success' },
  superseded: { title: 'Stored and superseded an older memory', tone: 'success' },
  merged: { title: 'Merged into an existing memory', tone: 'info' },
  held_for_review: { title: 'Stored, conflict held for review', tone: 'info' },
  rejected: { title: 'Rejected by the Memory Engine', tone: 'error' },
};

export function MemoryFormDialog({ memory, onClose, onSaved }: { memory?: Memory; onClose: () => void; onSaved: (code: string) => void }) {
  const { notify, projectId, user } = useApp();
  const dir = useDirectory();
  const defaultProject = projectId !== 'all' ? projectId : dir.projectList[0]?.id ?? null;
  const [form, setForm] = useState<MemoryInput>(() =>
    memory
      ? { title: memory.title, content: memory.content, type: memory.type, scope: memory.scope, projectId: memory.projectId, agentId: memory.agentId || null, tags: memory.tags }
      : { title: '', content: '', type: undefined, scope: 'shared', projectId: defaultProject, agentId: null, tags: [] },
  );
  const [overrideScores, setOverrideScores] = useState(false);
  const [importance, setImportance] = useState(memory?.importance ?? 0.7);
  const [confidence, setConfidence] = useState(memory?.confidence ?? 0.8);
  const [tagText, setTagText] = useState(form.tags.join(', '));
  const [supersedes, setSupersedes] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<IngestionResult | null>(null);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof MemoryInput>(k: K, v: MemoryInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  // Agents the signed-in user may store through: their own, attached to the chosen project when shared.
  const usableAgents = dir.agentList.filter(
    (a) => a.ownerId === user?.id && a.permissions.includes('memory_store') && (form.scope === 'personal' || (form.projectId && a.projectIds.includes(form.projectId))),
  );

  const submit = async () => {
    setSaving(true);
    setError(null);
    const tags = tagText.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    const scores = overrideScores ? { importance, confidence } : {};
    try {
      if (memory) {
        await updateMemory(memory.id, { title: form.title, content: form.content, type: form.type, tags, ...scores, note });
        notify({ tone: 'success', title: `${memory.id} saved as a new version`, body: 'The previous version is kept in the history.' });
        onSaved(memory.id);
      } else {
        if (form.scope === 'shared' && !form.projectId) throw new Error('Shared memories need a project. Choose one, or make the memory personal.');
        const r = await createMemory({ ...form, tags, ...scores, agentId: form.agentId || null, supersedes: supersedes.trim() || undefined });
        if (r.decision === 'rejected') {
          setResult(r);
          return;
        }
        const copy = DECISION_COPY[r.decision];
        notify({ tone: copy.tone, title: `${r.memory?.id ?? ''} ${copy.title}`, body: r.reason });
        onSaved(r.memory!.id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={memory ? `Edit ${memory.id}` : 'Propose a memory'}
      description={memory ? 'Saving creates a new version and re-embeds the text. Earlier versions stay in the history.' : 'The Memory Engine validates, classifies, scores and embeds the candidate, checks for duplicates and conflicts, then decides whether to store it.'}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} loading={saving}>
            {memory ? 'Save new version' : 'Submit candidate'}
          </Button>
        </>
      }
    >
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="sm:col-span-2">
          <Field label="Title" htmlFor="mf-title">
            <input id="mf-title" className="input" value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Vector index: pgvector HNSW (m = 16)" />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Content" htmlFor="mf-content" hint="State the fact, decision or fix so another agent could act on it. Never paste secrets: the engine rejects them.">
            <textarea id="mf-content" className="input h-32 resize-y py-2 leading-relaxed" value={form.content} onChange={(e) => set('content', e.target.value)} />
          </Field>
        </div>
        <Field label="Memory type" htmlFor="mf-type" hint={form.type ? undefined : 'Left empty, the engine classifies it.'}>
          <Select id="mf-type" value={form.type ?? ''} onChange={(v) => set('type', (v || undefined) as MemoryType | undefined)}>
            <option value="">Let the engine classify</option>
            {TYPE_ORDER.map((t) => (
              <option key={t} value={t}>
                {TYPE_META[t].label}
              </option>
            ))}
          </Select>
        </Field>
        {!memory && (
          <Field label="Scope" htmlFor="mf-scope" hint={form.scope === 'personal' ? 'Only your own agents can retrieve it.' : 'Every authorised agent in the project can retrieve it.'}>
            <Select id="mf-scope" value={form.scope} onChange={(v) => set('scope', v as Scope)}>
              <option value="shared">Shared with project</option>
              <option value="personal">Personal</option>
            </Select>
          </Field>
        )}
        {!memory && (
          <Field label="Project" htmlFor="mf-project">
            <Select id="mf-project" value={form.projectId ?? ''} onChange={(v) => set('projectId', v || null)}>
              <option value="">No project</option>
              {dir.projectList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {!memory && (
          <Field label="Proposed through agent" htmlFor="mf-agent" hint="Optional. Only your agents with memory_store that belong to the project are listed.">
            <Select id="mf-agent" value={form.agentId ?? ''} onChange={(v) => set('agentId', v || null)}>
              <option value="">Directly (REST, as you)</option>
              {usableAgents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {!memory && (
          <div className="sm:col-span-2">
            <Field label="Supersedes (optional)" htmlFor="mf-sup" hint="Code of a memory this candidate replaces, e.g. M-0087. The engine supersedes it only if the confidence rule allows; otherwise the conflict is held for review.">
              <input id="mf-sup" className="input font-mono" value={supersedes} onChange={(e) => setSupersedes(e.target.value)} placeholder="M-0000" />
            </Field>
          </div>
        )}
        <div className="sm:col-span-2">
          <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-2">
            <input type="checkbox" checked={overrideScores} onChange={(e) => setOverrideScores(e.target.checked)} className="accent-[#3B7FF0]" />
            Provide my own importance and confidence (otherwise the engine computes both)
          </label>
        </div>
        {overrideScores && (
          <>
            <Field label={`Importance · ${importance.toFixed(2)}`} htmlFor="mf-imp" hint="Stored as a provided value; the computed score is kept alongside.">
              <input id="mf-imp" type="range" min={0} max={1} step={0.01} value={importance} onChange={(e) => setImportance(Number(e.target.value))} />
            </Field>
            <Field label={`Confidence · ${confidence.toFixed(2)}`} htmlFor="mf-conf" hint="Capped at the computed confidence + 0.15: claims need evidence.">
              <input id="mf-conf" type="range" min={0} max={1} step={0.01} value={confidence} onChange={(e) => setConfidence(Number(e.target.value))} />
            </Field>
          </>
        )}
        <div className="sm:col-span-2">
          <Field label="Tags" htmlFor="mf-tags" hint="Comma separated.">
            <input id="mf-tags" className="input" value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="postgresql, index" />
          </Field>
        </div>
        {memory && (
          <div className="sm:col-span-2">
            <Field label="Change note" htmlFor="mf-note">
              <input id="mf-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What changed and why" />
            </Field>
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-md border border-[#E0463C]/50 bg-[#E0463C]/10 px-3 py-2 text-sm text-[#FFB3AD] sm:col-span-2">
            {error}
          </p>
        )}
        {result && (
          <div role="alert" className="rounded-md border border-[#E0463C]/50 bg-[#E0463C]/[0.08] px-3 py-3 sm:col-span-2">
            <p className="text-sm font-semibold text-[#FFB3AD]">{DECISION_COPY[result.decision].title}</p>
            <p className="mt-1 text-sm text-ink-2">{result.reason}</p>
            <ol className="mt-3 flex flex-wrap gap-1.5">
              {result.steps.map((s) => (
                <li key={s.step} className={cx('rounded border px-2 py-0.5 font-mono text-2xs', s.outcome === 'rejected' || s.outcome === 'exact_duplicate' ? 'border-[#E0463C]/60 text-[#FF8A80]' : 'border-enamel-500 text-ink-2')} title={s.detail}>
                  {s.step} · {s.outcome}
                </li>
              ))}
            </ol>
          </div>
        )}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
