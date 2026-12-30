import { useCallback, useEffect, useState } from 'react';
import { decideTrainingLesson, fetchTrainingLessons, type TrainingAction, type TrainingLesson, type TrainingOverview, type TrainingStatus } from '@/services/salesTrainingApi';
import { CallScriptsPanel } from '@/tabs/call-scripts/CallScriptsPanel';

const statuses: { id: TrainingStatus; label: string }[] = [
  { id: 'pending', label: 'Waiting' }, { id: 'active', label: 'Active' }, { id: 'rejected', label: 'Rejected' }, { id: 'retired', label: 'Retired' },
];
const tabClass = (selected: boolean) => `rounded-lg border px-3 py-2 text-sm ${selected ? 'bg-primary font-semibold text-primary-foreground' : ''}`;

/** Where a super admin controls what Tinara is allowed to use. */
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
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try { setOverview(await fetchTrainingLessons()); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load lessons.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const decide = async (lesson: TrainingLesson, action: TrainingAction) => {
    let note = '';
    if (action === 'reject') {
      const answer = window.prompt('Why are you rejecting this lesson?');
      if (answer === null) return;
      note = answer;
    } else if (!window.confirm(`${action === 'approve' ? 'Approve' : 'Retire'} "${lesson.title}" version ${lesson.version}?`)) return;
    setBusy(true); setError('');
    try { setOverview(await decideTrainingLesson(lesson, action, note)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not save your decision.'); }
    finally { setBusy(false); }
  };

  const rows = overview?.lessons.filter((lesson) => lesson.status === status) ?? [];
  const button = (lesson: TrainingLesson, action: TrainingAction, label: string) => (
    <button type="button" disabled={busy} onClick={() => void decide(lesson, action)} className="rounded-lg border px-3 py-1 text-sm disabled:opacity-50">{label}</button>
  );

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Lessons published in Trade Coaching. To change a lesson, create a new version in Coaching.</p>
      {overview && !overview.appliedToCalls && (
        <p role="status" className="rounded-lg border border-amber-500/50 p-3 text-sm">Approvals are saved here, but calls do not use them yet. To switch them on, set SALES_CALL_SCRIPTS_ENABLED and SALES_COACHING_LESSONS_ENABLED on the backend, and SALES_CALL_SCRIPTS_ENABLED on the voice bridge.</p>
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
        {statuses.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={status === item.id} onClick={() => setStatus(item.id)} className={tabClass(status === item.id)}>
            {item.label} ({overview?.lessons.filter((lesson) => lesson.status === item.id).length ?? 0})
          </button>
        ))}
      </div>
      {!overview && !error && <p className="text-sm text-muted-foreground">Loading lessons…</p>}
      {overview && !rows.length && <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No lessons here.</p>}
      {rows.map((lesson) => (
        <article key={`${lesson.lessonId}:${lesson.version}`} className="space-y-2 rounded-xl border bg-card p-4 text-sm">
          <h2 className="break-words font-semibold">{lesson.title} <span className="font-normal text-muted-foreground">version {lesson.version}</span></h2>
          {lesson.issue && <p className="break-words"><span className="font-medium">Problem:</span> {lesson.issue}</p>}
          <p className="whitespace-pre-wrap break-words"><span className="font-medium">Lesson:</span> {lesson.lesson}</p>
          {lesson.testResult?.cases?.map((item, index) => (
            <div key={index} className="rounded-lg bg-muted p-3">
              <p className="break-words"><span className="font-medium">Test customer:</span> {item.scenario}</p>
              <p className="break-words"><span className="font-medium">Tinara answered:</span> {item.response}</p>
              <p className="text-xs text-muted-foreground">{lesson.testResult?.passed ? 'Test passed' : 'Test failed'}</p>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            {lesson.publishedAt && `Published ${new Date(lesson.publishedAt).toLocaleString()}`}
            {lesson.coachingApprover && ` by ${lesson.coachingApprover}`}
            {lesson.sourceRef && ` · Call ${lesson.sourceRef}`}
            {lesson.reviewedAt && ` · Reviewed ${new Date(lesson.reviewedAt).toLocaleString()}`}
            {lesson.reviewedBy && ` by ${lesson.reviewedBy}`}
            {lesson.reviewNote && ` · ${lesson.reviewNote}`}
          </p>
          <div className="flex flex-wrap gap-2">
            {lesson.status === 'pending' && <>{button(lesson, 'approve', 'Approve')}{button(lesson, 'reject', 'Reject')}</>}
            {lesson.status === 'active' && button(lesson, 'retire', 'Retire')}
            {lesson.status === 'retired' && button(lesson, 'approve', 'Restore this version')}
          </div>
        </article>
      ))}
    </div>
  );
}
