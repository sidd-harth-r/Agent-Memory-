import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { RankingWeights, User } from '../types';
import { DEFAULT_WEIGHTS } from '../utils/ranking';
import { getToken, onDataChanged, onUnauthorized } from '../services/api';
import * as auth from '../services/authService';
import { getDirectory, type Directory } from '../services/directoryService';

export interface Toast {
  id: number;
  title: string;
  body?: string;
  tone: 'success' | 'error' | 'info';
}

type AuthStatus = 'loading' | 'anonymous' | 'authenticated';

interface AppState {
  authStatus: AuthStatus;
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name: string, role?: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  directory: Directory | null;
  dataVersion: number;
  projectId: string; // 'all' or a project id
  setProjectId: (id: string) => void;
  weights: RankingWeights;
  setWeights: (w: RankingWeights) => Promise<void>;
  resetWeights: () => Promise<void>;
  toasts: Toast[];
  notify: (t: Omit<Toast, 'id'>) => void;
  dismiss: (id: number) => void;
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
}

const Ctx = createContext<AppState | null>(null);

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeStored(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: preference lasts for this session only */
  }
}

let toastSeq = 1;

export function AppProvider({ children }: { children: ReactNode }) {
  const [authStatus, setAuthStatus] = useState<AuthStatus>(getToken() ? 'loading' : 'anonymous');
  const [user, setUser] = useState<User | null>(null);
  const [directory, setDirectory] = useState<Directory | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const [projectId, setProjectIdState] = useState<string>(() => readStored('am.project', 'all'));
  const [weights, setWeightsState] = useState<RankingWeights>(DEFAULT_WEIGHTS);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [commandOpen, setCommandOpen] = useState(false);
  const loadSeq = useRef(0);

  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const notify = useCallback(
    (t: Omit<Toast, 'id'>) => {
      const id = toastSeq++;
      setToasts((ts) => [...ts.slice(-3), { ...t, id }]);
      setTimeout(() => dismiss(id), 4800);
    },
    [dismiss],
  );

  const clearSession = useCallback(() => {
    auth.logout();
    setUser(null);
    setDirectory(null);
    setAuthStatus('anonymous');
  }, []);

  // Resolve the session on load.
  useEffect(() => {
    if (!getToken()) return;
    auth
      .me()
      .then((u) => {
        setUser(u);
        setAuthStatus('authenticated');
      })
      .catch(() => clearSession());
  }, [clearSession]);

  useEffect(
    () =>
      onUnauthorized(() => {
        clearSession();
        notify({ tone: 'info', title: 'Signed out', body: 'Your session expired. Sign in again to continue.' });
      }),
    [clearSession, notify],
  );
  useEffect(() => onDataChanged(() => setDataVersion((v) => v + 1)), []);

  // Directory + server settings follow the session and every data change.
  useEffect(() => {
    if (authStatus !== 'authenticated') return;
    const seq = ++loadSeq.current;
    getDirectory()
      .then((d) => {
        if (seq !== loadSeq.current) return;
        setDirectory(d);
        setProjectIdState((pid) => (pid === 'all' || d.projects.some((p) => p.id === pid) ? pid : 'all'));
      })
      .catch(() => undefined);
    auth
      .getSettings()
      .then((s) => setWeightsState(s.weights))
      .catch(() => undefined);
  }, [authStatus, dataVersion]);

  const login = useCallback(async (email: string, password: string) => {
    const u = await auth.login(email, password);
    setUser(u);
    setAuthStatus('authenticated');
  }, []);
  const register = useCallback(async (email: string, password: string, name: string, role?: string) => {
    const u = await auth.register(email, password, name, role);
    setUser(u);
    setAuthStatus('authenticated');
  }, []);
  const refreshUser = useCallback(async () => setUser(await auth.me()), []);

  const setProjectId = useCallback((id: string) => {
    setProjectIdState(id);
    writeStored('am.project', id);
  }, []);
  const setWeights = useCallback(async (w: RankingWeights) => {
    const s = await auth.updateSettings({ weights: w });
    setWeightsState(s.weights);
  }, []);
  const resetWeights = useCallback(() => setWeights(DEFAULT_WEIGHTS), [setWeights]);

  const value = useMemo(
    () => ({
      authStatus, user, login, register, logout: clearSession, refreshUser, directory, dataVersion, projectId, setProjectId,
      weights, setWeights, resetWeights, toasts, notify, dismiss, commandOpen, setCommandOpen,
    }),
    [authStatus, user, login, register, clearSession, refreshUser, directory, dataVersion, projectId, setProjectId, weights, setWeights, resetWeights, toasts, notify, dismiss, commandOpen],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApp must be used inside AppProvider');
  return c;
}
