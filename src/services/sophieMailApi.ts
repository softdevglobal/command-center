import { API_BASE, apiFetch } from '@/lib/api';

export interface SophieMailThread {
  messageId: string;
  threadId: string;
  folderId: string;
  mailboxFolder: 'inbox' | 'sent';
  fromAddress: string;
  toAddress: string;
  subject: string;
  summary: string;
  receivedTime: string | null;
  control: { state: 'sophie' | 'human'; ownerId: string | null };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(`${API_BASE}/super-admin/sophie-mail${path}`, {
    ...init,
    headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
    logoutOnUnauthorized: false,
    logoutOnSessionExpired: false,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error || `Sophie Mail request failed (${response.status}).`);
  return body as T;
}

export async function fetchSophieInbox(folder: 'inbox' | 'sent' = 'inbox'): Promise<SophieMailThread[]> {
  const result = await request<{ data: SophieMailThread[] }>(`/threads?folder=${folder}&limit=100`);
  return result.data;
}

export async function fetchSophieMessage(message: SophieMailThread): Promise<string> {
  const query = new URLSearchParams({ folderId: message.folderId });
  const result = await request<{ content: string }>(`/messages/${encodeURIComponent(message.messageId)}/content?${query}`);
  return result.content;
}

export async function setSophieThreadControl(threadId: string, state: 'sophie' | 'human'): Promise<void> {
  await request(`/threads/${encodeURIComponent(threadId)}/control`, { method: 'PUT', body: JSON.stringify({ state }) });
}

export async function sendSophieReply(messageId: string, content: string): Promise<void> {
  await request(`/messages/${encodeURIComponent(messageId)}/reply`, { method: 'POST', body: JSON.stringify({ content }) });
}

export interface SophieBusinessKnowledgeInput {
  scope: 'bms_pros' | 'business';
  product: 'all' | 'black' | 'pink' | 'trade';
  businessName: string;
  title: string;
  content: string;
  source: string;
  owner: string;
  expiresAt: string | null;
  published: boolean;
}

export interface SophieBusinessKnowledge {
  id: string;
  scope: SophieBusinessKnowledgeInput['scope'];
  product: SophieBusinessKnowledgeInput['product'];
  business_name: string;
  title: string;
  content: string;
  fact_source: string;
  fact_owner: string;
  fact_expires_at: string | null;
  published: boolean;
  updated_at: string;
}

export async function fetchSophieBusinessKnowledge(): Promise<SophieBusinessKnowledge[]> {
  return (await request<{ data: SophieBusinessKnowledge[] }>('/knowledge')).data;
}

export interface SophieSaveResult {
  data: SophieBusinessKnowledge;
  warning?: string;
  historyWarning?: string;
  similar?: { knowledgeId: string; title: string }[];
}

export async function saveSophieBusinessKnowledge(id: string | null, input: SophieBusinessKnowledgeInput): Promise<SophieSaveResult> {
  const path = id ? `/knowledge/${encodeURIComponent(id)}` : '/knowledge';
  return request<SophieSaveResult>(path, { method: id ? 'PUT' : 'POST', body: JSON.stringify(input) });
}

export async function deleteSophieBusinessKnowledge(id: string): Promise<void> {
  await request(`/knowledge/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export interface SophieKnowledgeVersion {
  id: string; savedAt: string; versionUpdatedAt: string; title: string; content: string;
  source: string; owner: string; expiresAt: string | null; published: boolean;
}

export async function fetchSophieKnowledgeVersions(id: string): Promise<SophieKnowledgeVersion[]> {
  return (await request<{ data: SophieKnowledgeVersion[] }>(`/knowledge/${encodeURIComponent(id)}/versions`)).data;
}

export async function restoreSophieKnowledgeVersion(id: string, versionId: string): Promise<SophieSaveResult> {
  return request<SophieSaveResult>(`/knowledge/${encodeURIComponent(id)}/restore`, { method: 'POST', body: JSON.stringify({ versionId }) });
}

export interface SophieMissedQuestion { question: string; count: number; lastAsked: string; lowConfidence: number; noMatch: number }

export async function fetchSophieKnowledgeGaps(days = 30): Promise<SophieMissedQuestion[]> {
  return (await request<{ data: SophieMissedQuestion[] }>(`/knowledge/gaps?days=${days}`)).data;
}

export interface SophieTestSearchResult {
  question: string;
  status: 'FOUND' | 'NO_MATCH' | 'UNAVAILABLE';
  confidence: 'high' | 'low' | null;
  passages: { title: string; text: string }[];
  topics: string[];
  stats: { meaning: string; text: string; retried: boolean; closestDistance: number | null; ms: number } | null;
}

export async function testSophieKnowledgeSearch(questions: string[]): Promise<SophieTestSearchResult[]> {
  return (await request<{ data: SophieTestSearchResult[] }>('/knowledge/test-search', { method: 'POST', body: JSON.stringify({ questions }) })).data;
}

export interface SophiePlanFactInput {
  planKey: string; name: string; priceCents: number; currency: 'AUD'; billingPeriod: 'week' | '4weeks' | 'month' | 'year' | 'once';
  trialDays: number | null; includes: string; limits: string; notes: string; validFrom: string | null; validTo: string | null; published: boolean;
}
export type SophiePlanFact = SophiePlanFactInput & { id: string; updatedAt: string };

export async function fetchSophiePlanFacts(): Promise<SophiePlanFact[]> {
  return (await request<{ data: SophiePlanFact[] }>('/facts')).data;
}

export async function saveSophiePlanFact(id: string | null, input: SophiePlanFactInput): Promise<SophiePlanFact> {
  return (await request<{ data: SophiePlanFact }>(id ? `/facts/${encodeURIComponent(id)}` : '/facts', { method: id ? 'PUT' : 'POST', body: JSON.stringify(input) })).data;
}

export async function deleteSophiePlanFact(id: string): Promise<void> {
  await request(`/facts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
