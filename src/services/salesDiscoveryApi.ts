import { API_BASE, apiFetch } from '@/lib/api';

export interface DiscoveryPolicy {
  permission_prompt: string;
  max_questions: number;
  answer_customer_question_first: boolean;
  stop_if_busy: boolean;
  stop_if_driving: boolean;
  stop_if_declined: boolean;
}

export interface DiscoveryQuestion {
  need_id: string;
  prompt: string;
  approved_demo_id: string | null;
}

export interface DiscoveryConfigInput {
  profile_id: string;
  fact_set_id: string;
  policy_version: string;
  campaign: string;
  policy: DiscoveryPolicy;
  questions: DiscoveryQuestion[];
}

export interface DiscoveryConfig extends DiscoveryConfigInput {
  id: string;
  tenant_id: string;
  version: number;
  state: 'draft' | 'published' | 'archived';
  change_reason: string;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

export interface PublishedDiscoveryConfig {
  profile_id: string;
  fact_set_id: string;
  policy_version: string;
  campaign: string;
  version: number;
}

export interface DiscoveryPreview {
  problems: { field: string; message: string }[];
  publishedConfig: PublishedDiscoveryConfig;
  preview: {
    permission_prompt: string;
    answer_customer_question_first: boolean;
    maximum_questions: number;
    stop_when: string[];
    question_bank: DiscoveryQuestion[];
  };
}

export class DiscoveryConfigError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) { super(message); }
}

const URL = `${API_BASE}/super-admin/sales-discovery`;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new DiscoveryConfigError('The server did not answer within 20 seconds. Check that the backend and database are reachable, then retry.', 0, 'TIMEOUT'));
      controller.abort();
    }, 20_000);
  });
  let response: Response;
  try {
    response = await Promise.race([apiFetch(`${URL}${path === '/' ? '' : path}`, {
      ...init,
      signal: controller.signal,
      headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
      logoutOnUnauthorized: false,
      logoutOnSessionExpired: false,
    }), timeout]);
  } catch (error) {
    if (error instanceof DiscoveryConfigError) throw error;
    throw new DiscoveryConfigError('Could not reach the discovery configuration API. Check the backend connection and try again.', 0, 'NETWORK');
  } finally {
    if (timer) clearTimeout(timer);
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new DiscoveryConfigError(body?.error || `Discovery configuration request failed (${response.status}).`, response.status, typeof body?.code === 'string' ? body.code : '');
  if (!body || typeof body !== 'object') throw new DiscoveryConfigError('The server did not return discovery configuration data.', response.status, 'BAD_RESPONSE');
  return body as T;
}

const post = <T>(path: string, payload: unknown) => request<T>(path, { method: 'POST', body: JSON.stringify(payload) });

export const fetchDiscoveryConfigs = () => request<{ campaigns: string[]; configs: DiscoveryConfig[]; available_demo_ids: string[] }>('/');
export const previewDiscoveryConfig = (config: DiscoveryConfigInput) => post<DiscoveryPreview>('/preview', config);
export const saveDiscoveryDraft = (config: DiscoveryConfigInput, changeReason: string, expectedUpdatedAt: string | null) =>
  request<{ draft: DiscoveryConfig }>('/draft', { method: 'PUT', body: JSON.stringify({ config, changeReason, expectedUpdatedAt }) });
export const discardDiscoveryDraft = (campaign: string) => request<{ discarded: boolean }>('/draft', { method: 'DELETE', body: JSON.stringify({ campaign }) });
export const publishDiscoveryConfig = (campaign: string) => post<{ published: DiscoveryConfig; publishedConfig: PublishedDiscoveryConfig }>('/publish', { campaign });
export const rollbackDiscoveryConfig = (campaign: string, version: number) => post<{ published: DiscoveryConfig; publishedConfig: PublishedDiscoveryConfig }>('/rollback', { campaign, version });
