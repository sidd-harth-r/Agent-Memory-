import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Logo } from '../components/layout/Sidebar';
import { Button } from '../components/common/Button';
import { Field, Segmented } from '../components/common/Layout';
import { LINES } from '../utils/vocab';

/** Seeded development accounts (created by `python -m app.seed.run`). Shown only in development builds. */
const DEMO_ACCOUNTS = [
  { email: 'ananya@agentmemory.dev', name: 'Ananya Rao', role: 'Developer A · owns the platform project', line: LINES.ingestion.color },
  { email: 'daniel@agentmemory.dev', name: 'Daniel Kim', role: 'Developer B · maintainer, Frontend Agent', line: LINES.retrieval.color },
  { email: 'priya@agentmemory.dev', name: 'Priya Shah', role: 'Developer C · member, Testing Agent', line: LINES.lifecycle.color },
];
const DEMO_PASSWORD = 'agentmemory-demo';

export default function LoginPage() {
  const { authStatus, login, register } = useApp();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = params.get('next') || '/overview';
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (authStatus === 'authenticated') return <Navigate to={next} replace />;

  const submit = async (e?: React.FormEvent, creds?: { email: string; password: string }) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'register' && !creds) await register(email.trim(), password, name.trim(), role.trim());
      else await login((creds?.email ?? email).trim(), creds?.password ?? password);
      navigate(next, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-enamel-900 text-porcelain lg:grid-cols-[1fr_minmax(420px,520px)]">
      <main className="flex flex-col px-6 py-8 sm:px-12 lg:px-16 lg:py-12">
        <header className="flex items-center justify-between">
          <Link to="/" className="rounded">
            <Logo />
          </Link>
          <Link to="/" className="text-sm font-semibold text-ink-2 hover:text-porcelain">
            Cover page
          </Link>
        </header>
        <div className="my-auto max-w-[460px] py-12">
          <h1 className="text-[clamp(36px,4.4vw,56px)] font-extrabold leading-[1] tracking-[-0.03em]">
            {mode === 'signin' ? 'Sign in to the Observatory' : 'Create an account'}
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-ink-2">
            {mode === 'signin' ? 'Memories, traces and lifecycle decisions are scoped to the projects you belong to.' : 'You start with no projects. Create one, or ask a project owner to add you.'}
          </p>
          <div className="mt-8">
            <Segmented
              label="Mode"
              value={mode}
              onChange={(m) => {
                setMode(m);
                setError(null);
              }}
              options={[
                { value: 'signin', label: 'Sign in' },
                { value: 'register', label: 'Register' },
              ]}
            />
          </div>
          <form onSubmit={submit} className="mt-6 grid gap-4">
            {mode === 'register' && (
              <>
                <Field label="Display name" htmlFor="lg-name">
                  <input id="lg-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required minLength={2} />
                </Field>
                <Field label="Role (optional)" htmlFor="lg-role">
                  <input id="lg-role" className="input" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Frontend engineer" />
                </Field>
              </>
            )}
            <Field label="Email" htmlFor="lg-email">
              <input id="lg-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            </Field>
            <Field label="Password" htmlFor="lg-pass" hint={mode === 'register' ? 'At least 8 characters.' : undefined}>
              <input id="lg-pass" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} required minLength={mode === 'register' ? 8 : 1} />
            </Field>
            {error && (
              <p role="alert" className="rounded-md border border-[#E0463C]/50 bg-[#E0463C]/10 px-3 py-2 text-sm text-[#FFB3AD]">
                {error}
              </p>
            )}
            <Button type="submit" variant="primary" className="h-11" loading={busy} icon={<ArrowRight className="h-4 w-4" />}>
              {mode === 'signin' ? 'Sign in' : 'Create account'}
            </Button>
          </form>
        </div>
        <p className="text-xs text-ink-3">Tokens are kept in this browser and sent only to the AgentMemory API.</p>
      </main>

      {import.meta.env.DEV && (
        <aside className="flex flex-col border-t border-enamel-600 bg-enamel-950 px-6 py-10 sm:px-10 lg:border-l lg:border-t-0 lg:py-14" aria-label="Seeded demo accounts">
          <h2 className="text-lg font-bold">Seeded demo accounts</h2>
          <p className="mt-1 text-sm text-ink-2">
            Created by the seed script for the PRD scenario. Development builds only. Password <span className="font-mono text-porcelain">{DEMO_PASSWORD}</span>.
          </p>
          <ol className="relative mt-6 ml-[7px] border-l-[5px] border-enamel-600 pl-5">
            {DEMO_ACCOUNTS.map((a) => (
              <li key={a.email} className="relative pb-5 last:pb-0">
                <span aria-hidden className="absolute -left-[30px] top-3 h-[15px] w-[15px] rounded-full" style={{ background: '#F2EFE6', border: `4px solid ${a.line}` }} />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setMode('signin');
                    setEmail(a.email);
                    setPassword(DEMO_PASSWORD);
                    submit(undefined, { email: a.email, password: DEMO_PASSWORD });
                  }}
                  className="w-full rounded-md border border-enamel-600 px-4 py-3 text-left transition-colors hover:border-line-cobalt hover:bg-enamel-850 disabled:opacity-50"
                >
                  <span className="block font-semibold">{a.name}</span>
                  <span className="block text-xs text-ink-3">{a.role}</span>
                  <span className="mt-1 block font-mono text-2xs text-ink-2">{a.email}</span>
                </button>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-xs text-ink-3">Signing in as different developers shows project sharing and personal-memory isolation in action.</p>
        </aside>
      )}
    </div>
  );
}
