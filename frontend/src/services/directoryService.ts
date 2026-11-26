/** Users, projects and agents — REST /api/v1/users, /projects, /agents, /directory */
import type { Agent, Memory, ProjectMember, User } from '../types';
import { dataChanged, del, get, patch, post } from './api';
import { toAgent, toProject, toUser, type ProjectWithCounts } from './mappers';

/* eslint-disable @typescript-eslint/no-explicit-any */

export type { ProjectWithCounts };

export type MemoryIndexEntry = Pick<
  Memory,
  'id' | 'uuid' | 'title' | 'status' | 'projectId' | 'scope' | 'type' | 'agentId' | 'createdAt' | 'statusChangedAt' | 'supersededBy' | 'consolidatedInto' | 'accessCount' | 'version'
>;

export interface Directory {
  users: User[];
  agents: Agent[];
  projects: ProjectWithCounts[];
  memories: MemoryIndexEntry[];
}

export async function getDirectory(): Promise<Directory> {
  const d = await get<any>('/directory');
  return {
    users: d.users.map(toUser),
    agents: d.agents.map(toAgent),
    projects: d.projects.map(toProject),
    memories: d.memories.map((m: any) => ({
      id: m.code,
      uuid: m.id,
      title: m.title,
      status: m.status,
      projectId: m.projectId,
      scope: m.scope,
      type: m.type,
      agentId: m.agentId ?? '',
      createdAt: m.createdAt,
      statusChangedAt: m.statusChangedAt,
      supersededBy: m.supersededBy ?? undefined,
      consolidatedInto: m.consolidatedInto ?? undefined,
      accessCount: m.accessCount,
      version: m.version,
    })),
  };
}

export async function listUsers(): Promise<User[]> {
  return (await get<any[]>('/users')).map(toUser);
}

export async function listProjects(): Promise<ProjectWithCounts[]> {
  return (await get<any[]>('/projects')).map(toProject);
}

export async function getProject(id: string): Promise<ProjectWithCounts> {
  return toProject(await get(`/projects/${id}`));
}

export interface ProjectInput {
  name: string;
  description: string;
  members: ProjectMember[];
  agentIds: string[];
}

export async function createProject(input: ProjectInput): Promise<ProjectWithCounts> {
  const p = toProject(await post('/projects', { ...input, members: input.members.filter((m) => m.role !== 'owner') }));
  dataChanged();
  return p;
}

export async function updateProject(id: string, body: { name?: string; description?: string; status?: string }): Promise<ProjectWithCounts> {
  const p = toProject(await patch(`/projects/${id}`, body));
  dataChanged();
  return p;
}

export async function addProjectMember(projectId: string, userId: string, role: 'maintainer' | 'member' | 'viewer'): Promise<ProjectWithCounts> {
  const p = toProject(await post(`/projects/${projectId}/members`, { userId, role }));
  dataChanged();
  return p;
}

export async function removeProjectMember(projectId: string, userId: string): Promise<void> {
  await del(`/projects/${projectId}/members/${userId}`);
  dataChanged();
}

export async function listAgents(): Promise<Agent[]> {
  return (await get<any[]>('/agents')).map(toAgent);
}

export async function getAgent(id: string): Promise<Agent> {
  return toAgent(await get(`/agents/${id}`));
}

export interface AgentInput {
  name: string;
  agentType: string;
  description: string;
  protocol: 'MCP' | 'REST';
  permissions: string[];
  projectIds: string[];
}

export async function registerAgent(input: AgentInput): Promise<Agent> {
  const a = toAgent(await post('/agents', input));
  dataChanged();
  return a;
}

export async function updateAgent(id: string, body: Partial<AgentInput> & { status?: string }): Promise<Agent> {
  const a = toAgent(await patch(`/agents/${id}`, body));
  dataChanged();
  return a;
}
