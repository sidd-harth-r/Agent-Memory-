import { Activity, BarChart3, Bot, Database, FolderKanban, GitBranch, LayoutDashboard, Search, Settings, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  description: string;
}

export const NAV: NavItem[] = [
  { to: '/overview', label: 'Overview', icon: LayoutDashboard, description: 'Service map and platform health' },
  { to: '/memories', label: 'Memories', icon: Database, description: 'Browse, filter and manage stored memories' },
  { to: '/search', label: 'Semantic Search', icon: Search, description: 'Run a query through the retrieval pipeline' },
  { to: '/projects', label: 'Projects', icon: FolderKanban, description: 'Members, agents and shared memory' },
  { to: '/agents', label: 'AI Agents', icon: Bot, description: 'Registered agents and their activity' },
  { to: '/traces', label: 'Retrieval Traces', icon: Activity, description: 'Why each memory was selected' },
  { to: '/lifecycle', label: 'Memory Lifecycle', icon: GitBranch, description: 'Validation, supersession, consolidation, decay' },
  { to: '/analytics', label: 'Analytics', icon: BarChart3, description: 'Trends and retrieval evaluation' },
  { to: '/settings', label: 'Settings', icon: Settings, description: 'Ranking weights, models and integrations' },
];
