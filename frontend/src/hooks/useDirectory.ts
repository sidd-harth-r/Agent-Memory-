import { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import type { MemoryIndexEntry } from '../services/directoryService';
import type { ProjectWithCounts } from '../services/mappers';
import type { Agent, User } from '../types';

/**
 * Synchronous id → entity lookups for rendering names, backed by GET /api/v1/directory
 * (refetched after every mutation). Memories are keyed by code (M-0142).
 */
export function useDirectory() {
  const { directory, user } = useApp();
  return useMemo(() => {
    const userList: User[] = directory?.users ?? (user ? [user] : []);
    const agentList: Agent[] = directory?.agents ?? [];
    const projectList: ProjectWithCounts[] = directory?.projects ?? [];
    const users = new Map(userList.map((u) => [u.id, u]));
    const agents = new Map(agentList.map((a) => [a.id, a]));
    const projects = new Map(projectList.map((p) => [p.id, p]));
    const memories = new Map<string, MemoryIndexEntry>((directory?.memories ?? []).map((m) => [m.id, m]));
    const actorName = (id: string) => (id === 'engine' ? 'Memory Engine' : agents.get(id)?.name ?? users.get(id)?.name ?? 'Unknown');
    return {
      ready: directory !== null,
      users,
      agents,
      projects,
      memories,
      userList,
      agentList,
      projectList,
      actorName,
      userName: (id: string) => users.get(id)?.name ?? 'Unknown user',
      agentName: (id: string) => (id ? agents.get(id)?.name ?? 'Unknown agent' : 'Direct (REST)'),
      projectName: (id: string | null) => (id ? projects.get(id)?.name ?? 'Project' : 'No project'),
    };
  }, [directory, user]);
}
