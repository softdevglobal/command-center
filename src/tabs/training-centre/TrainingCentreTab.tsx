import { useCallback, useEffect, useState } from 'react';
import {
  decideTrainingLesson,
  deleteTrainingLesson,
  fetchTrainingLessons,
  type TrainingAction,
  type TrainingLesson,
  type TrainingOverview,
  type TrainingStatus,
} from '@/services/salesTrainingApi';
import { CallScriptsPanel } from '@/tabs/call-scripts/CallScriptsPanel';

const statuses: { id: TrainingStatus; label: string }[] = [
  { id: 'pending', label: 'Waiting' }, { id: 'active', label: 'Active' }, { id: 'rejected', label: 'Rejected' }, { id: 'retired', label: 'Retired' },
];
const tabClass = (selected: boolean) => `rounded-lg border px-3 py-2 text-sm ${selected ? 'bg-primary font-semibold text-primary-foreground' : ''}`;

/** A super admin publishes Trade Coaching lessons to Tinara instructions here. */
export function TrainingCentreTab() {
  const [section, setSection] = useState<'lessons' | 'scripts'>('lessons');
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Training Centre</h1>
      <div role="tablist" aria-label="Training Centre sections" className="flex flex-wrap gap-2">
        <button type="button" role="tab" aria-selected={section === 'lessons'} onClick={() => setSection('lessons')} className={tabClass(section === 'lessons')}>Coaching lessons</button>
        <button type="button" role="tab" aria-selected={section === 'scripts'} onClick={() => setSection('scripts')} className={tabClass(section === 'scripts')}>Call scripts and rules</button>
      </div>
      {section === 'lessons' ? <Lessons /> : <CallScriptsPanel />}
    </div>
  );
}

function Lessons() {
  const [overview, setOverview] = useState<TrainingOverview | null>(null);
  const [status, setStatus] = useState<TrainingStatus>('pending');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setError(''); setLoading(true);
    try { setOverview(await fetchTrainingLessons()); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load lessons.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const decide = async (lesson: TrainingLesson, action: TrainingAction) => {
    let note = '';
    if (action === 'reject') {
      const answer = window.prompt('Why are you rejecting this lesson?');
      if (answer === null) return;
      note = answer;
    } else {
      const verb = action === 'approve' ? 'Publish' : 'Remove';
      const destination = action === 'approve' ? 'to Tinara instructions' : 'from Tinara instructions';
      if (!window.confirm(`${verb} "${lesson.title}" version ${lesson.version} ${destination}?`)) return;
    }
    setBusy(true); setError('');
    try { setOverview(await decideTrainingLesson(lesson, action, note)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not save your decision.'); }
    finally { setBusy(false); }
  };

  const remove = async (lesson: TrainingLesson) => {
    if (!window.confirm(`Permanently delete "${lesson.title}" version ${lesson.version}? It is also removed from Trade Coaching and cannot be restored.`)) return;
    setBusy(true); setError('');
    try { setOverview(await deleteTrainingLesson(lesson)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not delete the lesson.'); }
    finally { setBusy(false); }
  };

  const rows = overview?.lessons.filter(lesson => lesson.status === status) ?? [];
  const button = (lesson: TrainingLesson, action: TrainingAction, label: string) => (
    <button type="button" disabled={busy} onClick={() => void decide(lesson, action)} className="rounded-lg border px-3 py-1 text-sm disabled:opacity-50">{label}</button>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Lessons sent from Trade Coaching appear here. Publish one to add it to Tinara instructions. To change its wording, create a new version in Coaching.</p>
        <button type="button" disabled={loading || busy} onClick={() => void load()} className="shrink-0 rounded-lg border px-3 py-2 text-sm disabled:opacity-50">{loading ? 'Refreshing…' : 'Refresh lessons'}</button>
      </div>
      {overview && !overview.appliedToCalls && (
        <p role="status" className="rounded-lg border border-amber-500/50 p-3 text-sm">Lessons can be published here, but calls do not use them yet. To switch them on, set SALES_CALL_SCRIPTS_ENABLED and SALES_COACHING_LESSONS_ENABLED on the backend, and SALES_CALL_SCRIPTS_ENABLED on the voice bridge.</p>
      )}
      {overview?.appliedToCalls && (
        <p role="status" className="rounded-lg border p-3 text-sm">Active lessons are given to new outbound calls. The voice bridge also needs SALES_CALL_SCRIPTS_ENABLED on.</p>
      )}
      {error && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">{error}</p>
          <button type="button" disabled={busy} onClick={() => void load()} className="rounded-lg border px-3 py-2 text-sm">Refresh</button>
        </div>
      )}
      <div role="tablist" aria-label="Lesson status" className="flex flex-wrap gap-2">
        {statuses.map(item => (
          <button key={item.id} type="button" role="tab" aria-selected={status === item.id} onClick={() => setStatus(item.id)} className={tabClass(status === item.id)}>
            {item.label} ({overview?.lessons.filter(lesson => lesson.status === item.id).length ?? 0})
          </button>
        ))}
      </div>
      {!overview && loading && <p role="status" className="text-sm text-muted-foreground">Loading lessons…</p>}
      {overview && !rows.length && <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No lessons in this status. Send a lesson from Trade Coaching, then refresh.</p>}
      {rows.map(lesson => (
        <article key={`${lesson.lessonId}:${lesson.version}`} className="space-y-3 rounded-xl border bg-card p-4 text-sm">
          <h2 className="break-words font-semibold">{lesson.title} <span className="font-normal text-muted-foreground">version {lesson.version}</span></h2>
          {lesson.issue && <p className="break-words"><span className="font-medium">Problem:</span> {lesson.issue}</p>}
          <p className="whitespace-pre-wrap break-words"><span className="font-medium">Lesson:</span> {lesson.lesson}</p>
          <p className="text-xs text-muted-foreground">
            {lesson.publishedAt && `Sent to Training Centre ${new Date(lesson.publishedAt).toLocaleString()}`}
            {lesson.publishedBy && ` · Sent by ${lesson.publishedBy}`}
            {lesson.activatedAt && ` · Published to Tinara ${new Date(lesson.activatedAt).toLocaleString()}`}
            {lesson.reviewedBy && ` by ${lesson.reviewedBy}`}
            {lesson.sourceRef && ` · Call ${lesson.sourceRef}`}
            {lesson.reviewNote && ` · ${lesson.reviewNote}`}
          </p>
          <div className="flex flex-wrap gap-2">
            {lesson.status === 'pending' && <>{button(lesson, 'approve', 'Publish to Tinara')}{button(lesson, 'reject', 'Reject')}</>}
            {lesson.status === 'active' && button(lesson, 'retire', 'Remove from Tinara')}
            {lesson.status === 'retired' && button(lesson, 'approve', 'Publish to Tinara')}
            {lesson.status === 'rejected' && <button type="button" disabled={busy} onClick={() => void remove(lesson)} className="rounded-lg border px-3 py-1 text-sm text-red-700 disabled:opacity-50">Delete</button>}
          </div>
        </article>
      ))}
    </div>
  );
}
