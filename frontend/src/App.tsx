import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { EmptyState } from './components/common/Layout';
import { Button } from './components/common/Button';
import { lazy, Suspense, type ReactNode } from 'react';
import { useApp } from './context/AppContext';
import { ChartSkeleton } from './components/common/Layout';

const CoverPage = lazy(() => import('./pages/CoverPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const OverviewPage = lazy(() => import('./pages/OverviewPage'));
const MemoriesPage = lazy(() => import('./pages/MemoriesPage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const ProjectsPage = lazy(() => import('./pages/ProjectsPage'));
const AgentsPage = lazy(() => import('./pages/AgentsPage'));
const TracesPage = lazy(() => import('./pages/TracesPage'));
const LifecyclePage = lazy(() => import('./pages/LifecyclePage'));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));

function NotFound() {
  return (
    <div className="panel">
      <EmptyState
        title="This station is not on the map"
        body="The page you asked for does not exist. Return to the overview to pick a line."
        action={
          <Link to="/overview">
            <Button variant="primary">Back to overview</Button>
          </Link>
        }
      />
    </div>
  );
}

/** Dashboard routes need a signed-in user; anonymous visitors go to /login and come back afterwards. */
function RequireAuth({ children }: { children: ReactNode }) {
  const { authStatus } = useApp();
  const location = useLocation();
  if (authStatus === 'loading') return <div className="p-8"><ChartSkeleton height={300} /></div>;
  if (authStatus === 'anonymous') return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route index element={<Suspense fallback={null}><CoverPage /></Suspense>} />
      <Route path="login" element={<Suspense fallback={null}><LoginPage /></Suspense>} />
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route path="overview" element={<OverviewPage />} />
        <Route path="memories" element={<MemoriesPage />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="agents" element={<AgentsPage />} />
        <Route path="traces" element={<TracesPage />} />
        <Route path="lifecycle" element={<LifecyclePage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
