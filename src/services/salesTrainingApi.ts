import { API_BASE, apiFetch } from '@/lib/api';

/** The Training Centre page. Talks to /api/super-admin/sales-training on the Command Center backend. */
export type TrainingStatus = 'pending' | 'active' | 'rejected' | 'retired';
export type TrainingAction = 'approve' | 'reject' | 'retire';

export interface TrainingLesson {
  lessonId: string;
  version: number;
  revision: number;
  title: string;
  issue: string;
  lesson: string;
  sourceRef: string;
  publishedAt: string | null;
  status: TrainingStatus;
  publishedBy: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string;
  activatedAt: string | null;
}

export interface TrainingOverview { lessons: TrainingLesson[]; appliedToCalls: boolean }

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(`${API_BASE}/super-admin/sales-training${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const body = await response.json().catch(() => null) as { error?: string } | null;
  if (!response.ok || !body) throw new Error(body?.error ?? 'The Training Centre is unavailable. Try again.');
  return body as T;
}

export const fetchTrainingLessons = () => request<TrainingOverview>('/lessons');

export const deleteTrainingLesson = (lesson: TrainingLesson) =>
  request<TrainingOverview>(`/lessons/${encodeURIComponent(lesson.lessonId)}/versions/${lesson.version}`, { method: 'DELETE' });

export const decideTrainingLesson = (lesson: TrainingLesson, action: TrainingAction, note: string) =>
  request<TrainingOverview>(`/lessons/${encodeURIComponent(lesson.lessonId)}/versions/${lesson.version}/${action}`, {
    method: 'POST',
    body: JSON.stringify({ expectedStatus: lesson.status, note }),
  });
