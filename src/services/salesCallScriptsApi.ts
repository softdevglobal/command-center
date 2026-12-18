import { API_BASE, apiFetch } from '@/lib/api';

/** The Call scripts page (Sophie Inbox). Talks to /api/super-admin/sales-call-scripts on the Command Center backend. */
export interface ScriptRecord {
  id: string;
  callType: string;
  version: number;
  state: 'draft' | 'published' | 'archived';
  useCustom: boolean;
  opening: string | null;
  openingReturning: string | null;
  askForContact: boolean;
  offerDemo: boolean | null;
  behaviourText: string | null;
  behaviourNotes: string | null;
  styleDirectText: string | null;
  styleConsultativeText: string | null;
  demoOfferText: string | null;
  structureText: string | null;
  structureReturningText: string | null;
  changeReason: string;
  updatedBy: string;
  updatedAt: string;
}

export type ScriptFieldsInput = Omit<ScriptRecord, 'id' | 'callType' | 'version' | 'state' | 'changeReason' | 'updatedBy' | 'updatedAt'>;

export interface ScriptKeyOverview {
  key: string;
  label: string;
  stages: string[];
  retired: boolean;
  published: ScriptRecord | null;
  draft: ScriptRecord | null;
  archived: { version: number; updatedAt: string; updatedBy: string; changeReason: string }[];
}

export interface ScriptDefaults {
  opening: string;
  behaviour: Record<string, string>;
  style: { direct: string; consultative: string };
  demoOffer: string;
  structure: string;
  structureReturning: string;
}

export interface ScriptOverview { enabled: boolean; defaults: ScriptDefaults; keys: ScriptKeyOverview[] }
export interface ScriptProblem { field: string; code: string; message: string }
type Part = { source: 'custom' | 'default'; text: string };

export interface ScriptPreview {
  problems: ScriptProblem[];
  warnings: ScriptProblem[];
  openings: { newContact: string; returningContact: string; callbackExample?: string } | null;
  behaviour: Part | null;
  offerDemo: { source: 'custom' | 'default'; value: boolean } | null;
  teamNotes: string | null;
  shared: { styleDirect: Part; styleConsultative: Part; demoOffer: Part; structure: Part; structureReturning: Part } | null;
}

export interface ScriptUse { planId: string; versions: Record<string, number>; applied: boolean | null; at: string }

export class CallScriptsError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) { super(message); }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(`${API_BASE}/super-admin/sales-call-scripts${path}`, {
    ...init,
    headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
    logoutOnUnauthorized: false,
    logoutOnSessionExpired: false,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new CallScriptsError(body?.error || `Call scripts request failed (${response.status}).`, response.status, typeof body?.code === 'string' ? body.code : '');
  return body as T;
}

const post = <T>(path: string, payload?: unknown) => request<T>(path, { method: 'POST', ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) });

export const fetchScriptOverview = () => request<ScriptOverview>('/');
export const fetchScriptUses = () => request<{ uses: ScriptUse[] }>('/applied');
export const previewScript = (key: string, fields: ScriptFieldsInput) => post<ScriptPreview>(`/${key}/preview`, { fields });
export const saveScriptDraft = (key: string, fields: ScriptFieldsInput, changeReason: string, expectedUpdatedAt: string | null) =>
  request<{ draft: ScriptRecord; warnings: ScriptProblem[] }>(`/${key}/draft`, { method: 'PUT', body: JSON.stringify({ fields, changeReason, expectedUpdatedAt }) });
export const discardScriptDraft = (key: string) => request<{ discarded: boolean }>(`/${key}/draft`, { method: 'DELETE' });
export const publishScript = (key: string) => post<{ published: ScriptRecord }>(`/${key}/publish`);
export const rollbackScript = (key: string, version: number) => post<{ published: ScriptRecord }>(`/${key}/rollback`, { version });

// ---- Protected rules (Rules view): booking, link, handoff, recording, brief, campaign, core safety text, demo screens -------------
export interface RuleRoute { id: string; enabled: boolean; label?: string }
export interface RuleRecord {
  id: string;
  ruleKey: string;
  version: number;
  state: 'draft' | 'published' | 'archived';
  text: string | null;
  data: RuleRoute[] | null;
  changeReason: string;
  updatedBy: string;
  updatedAt: string;
}
export interface RuleItem {
  key: string;
  label: string;
  group: 'Tools' | 'Compliance' | 'Safety' | 'Demo';
  description: string;
  usedWhen: string;
  defaultText: string | null;
  /** What the text must still say, in plain words. */
  required: string[];
  published: RuleRecord | null;
  draft: RuleRecord | null;
  archived: { version: number; updatedAt: string; updatedBy: string; changeReason: string }[];
}
export interface RulesOverview { enabled: boolean; maxChars: number; totalMaxChars: number; availableRoutes: string[]; allRoutes: string[]; items: RuleItem[] }
export interface RuleCheck { problems: ScriptProblem[]; warnings: ScriptProblem[]; text: string | null; data: RuleRoute[] | null }
export interface RuleDiff extends RuleCheck { ruleKey: string; defaultText: string | null; required: string[]; published: RuleRecord | null; draft: RuleRecord | null; draftUpdatedAt: string | null }
export interface RuleInput { text: string | null; data: RuleRoute[] | null }

export const fetchRules = () => request<RulesOverview>('/rules');
export const fetchRuleDiff = (key: string) => request<RuleDiff>(`/rules/${key}/diff`);
export const checkRule = (key: string, input: RuleInput) => post<RuleCheck>(`/rules/${key}/validate`, input);
export const saveRuleDraft = (key: string, input: RuleInput, changeReason: string, expectedUpdatedAt: string | null) =>
  request<{ draft: RuleRecord; warnings: ScriptProblem[] }>(`/rules/${key}/draft`, { method: 'PUT', body: JSON.stringify({ ...input, changeReason, expectedUpdatedAt }) });
export const discardRuleDraft = (key: string) => request<{ discarded: boolean }>(`/rules/${key}/draft`, { method: 'DELETE' });
/** `confirm` must be the word PUBLISH, and `reviewedUpdatedAt` the draft version the person just compared with the built-in text. */
export const publishRule = (key: string, reviewedUpdatedAt: string) => post<{ published: RuleRecord }>(`/rules/${key}/publish`, { confirm: 'PUBLISH', reviewedUpdatedAt });
export const rollbackRule = (key: string, version: number) => post<{ published: RuleRecord }>(`/rules/${key}/rollback`, { confirm: 'PUBLISH', version });
