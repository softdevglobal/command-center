import { API_BASE, apiFetch } from '@/lib/api';

/** Command Center's Super Agent API (command-center-backend src/routes/super-agent.routes.ts). Super admins only. */
export type SuperAgentActionStatus = 'awaiting_approval' | 'approved' | 'rejected' | 'blocked' | 'sending' | 'done' | 'exception' | 'cancelled';

export interface SuperAgentAction {
  id: string;
  incidentId: string;
  product: 'trade';
  businessId: string;
  type: string;
  payload: Record<string, string>;
  policyResult: 'allow' | 'needs_approval' | 'blocked';
  status: SuperAgentActionStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string;
  attempts: number;
  nextAttemptAt: string | null;
  lastErrorCode: string | null;
  result: Record<string, string | number | boolean | null> | null;
  createdAt: string;
  updatedAt: string;
}

export interface SuperAgentIncident {
  id: string;
  product: 'trade';
  businessId: string;
  kind: string;
  status: 'open' | 'resolved' | 'closed';
  summary: string;
  openedAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

export interface SuperAgentOverview {
  paused: boolean;
  incidents: (SuperAgentIncident & { actions: SuperAgentAction[] })[];
  exceptions: SuperAgentAction[];
}

export interface SuperAgentAuditEntry {
  incidentId: string | null;
  actionId: string | null;
  actorType: 'system' | 'human' | 'product';
  actorId: string;
  event: string;
  detail: Record<string, string | number | boolean | null>;
  createdAt: string;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(`${API_BASE}/super-agent${path}`, {
    ...init,
    headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    logoutOnUnauthorized: false,
    logoutOnSessionExpired: false,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error || `The Super Agent request failed (${response.status}).`);
  if (!body || typeof body !== 'object') throw new Error('The backend returned an invalid Super Agent response.');
  return body as T;
}

export const fetchSuperAgentOverview = (status: 'open' | 'resolved' | 'closed' | '' = 'open') =>
  request<SuperAgentOverview>(`/incidents${status ? `?status=${status}` : ''}`);

export const fetchSuperAgentIncident = (id: string) =>
  request<{ incident: SuperAgentIncident; actions: SuperAgentAction[]; audit: SuperAgentAuditEntry[] }>(`/incidents/${encodeURIComponent(id)}`);

/** Published passages of the incident's business, as plain text. Read only: nothing reaches the owner. */
export interface SuperAgentKnowledgeAnswer {
  status: 'FOUND' | 'NO_MATCH';
  passages: { title: string; text: string }[];
}

export const searchIncidentKnowledge = (incidentId: string, question: string) =>
  request<SuperAgentKnowledgeAnswer>(`/incidents/${encodeURIComponent(incidentId)}/knowledge-search`, { method: 'POST', body: JSON.stringify({ question }) });

export const approveSuperAgentAction = (id: string, note = '') =>
  request<{ action: SuperAgentAction }>(`/actions/${encodeURIComponent(id)}/approve`, { method: 'POST', body: JSON.stringify({ note }) });

export const rejectSuperAgentAction = (id: string, note: string) =>
  request<{ action: SuperAgentAction }>(`/actions/${encodeURIComponent(id)}/reject`, { method: 'POST', body: JSON.stringify({ note }) });

export const retrySuperAgentAction = (id: string) =>
  request<{ action: SuperAgentAction }>(`/actions/${encodeURIComponent(id)}/retry`, { method: 'POST', body: '{}' });

export const setSuperAgentPaused = (paused: boolean) =>
  request<{ paused: boolean; updatedBy: string; updatedAt: string }>('/settings/pause', { method: 'POST', body: JSON.stringify({ paused }) });
