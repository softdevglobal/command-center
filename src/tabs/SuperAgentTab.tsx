import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { AlertTriangle, Check, ChevronDown, PauseCircle, PlayCircle, RefreshCw, RotateCcw, Search, ShieldCheck, X } from 'lucide-react';
import {
  approveSuperAgentAction, fetchSuperAgentIncident, fetchSuperAgentOverview, rejectSuperAgentAction, retrySuperAgentAction, searchIncidentKnowledge,
  setSuperAgentPaused, type SuperAgentAction, type SuperAgentAuditEntry, type SuperAgentKnowledgeAnswer, type SuperAgentOverview,
} from '@/services/superAgentApi';

const KIND_LABELS: Record<string, string> = { mailbox_disconnected: 'Business mailbox needs reconnecting' };
const ACTION_LABELS: Record<string, string> = {
  'owner.notify_mailbox_reconnect': 'Notify the owner to reconnect the mailbox', 'business.knowledge_search': 'Knowledge search (read only)',
};
const STATUS_STYLES: Record<string, string> = {
  awaiting_approval: 'bg-amber-100 text-amber-800', approved: 'bg-sky-100 text-sky-800', sending: 'bg-sky-100 text-sky-800',
  done: 'bg-emerald-100 text-emerald-800', rejected: 'bg-slate-100 text-slate-600', cancelled: 'bg-slate-100 text-slate-600',
  blocked: 'bg-rose-100 text-rose-700', exception: 'bg-rose-100 text-rose-700',
};
const STATUS_LABELS: Record<string, string> = {
  awaiting_approval: 'Waiting for approval', approved: 'Approved, sending soon', sending: 'Sending', done: 'Done', rejected: 'Rejected',
  cancelled: 'Withdrawn', blocked: 'Blocked by policy', exception: 'Needs a person',
};
const EVENT_LABELS: Record<string, string> = {
  'incident.opened': 'Incident opened from a product report', 'incident.reported_again': 'Reported again', 'incident.guidance': 'Guidance found',
  'incident.resolved': 'Resolved: the owner reconnected', 'incident.closed': 'Closed: the owner removed the mailbox', 'action.proposed': 'Action proposed', 'action.approved': 'Approved',
  'action.rejected': 'Rejected', 'action.retried': 'Retried', 'action.cancelled': 'Withdrawn', 'action.blocked': 'Blocked by policy',
  'action.send_done': 'Sent to the product', 'action.send_retry': 'Send failed, will retry', 'action.send_exception': 'Send failed, needs a person',
  'knowledge.searched': "Searched the business's knowledge", 'knowledge.search_failed': 'Knowledge search failed',
};

function dateTime(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

/** Super Agent: incidents reported by Trade, actions waiting for approval, and the exception queue. */
export function SuperAgentTab() {
  const [status, setStatus] = useState<'open' | 'resolved' | 'closed' | ''>('open');
  const [overview, setOverview] = useState<SuperAgentOverview | null>(null);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [message, setMessage] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null), [audit, setAudit] = useState<SuperAgentAuditEntry[] | null>(null);
  const [question, setQuestion] = useState(''), [answer, setAnswer] = useState<(SuperAgentKnowledgeAnswer & { incidentId: string; question: string }) | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setOverview(await fetchSuperAgentOverview(status)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load the Super Agent.'); }
    finally { setLoading(false); }
  }, [status]);
  useEffect(() => { void load(); }, [load]);

  async function run(work: () => Promise<unknown>, done: string) {
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try { await work(); setMessage(done); await load(); if (expanded) setAudit((await fetchSuperAgentIncident(expanded)).audit); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'The Super Agent request failed.'); }
    finally { setBusy(false); }
  }
  async function toggle(id: string) {
    setQuestion(''); setAnswer(null);
    if (expanded === id) { setExpanded(null); setAudit(null); return; }
    setExpanded(id); setAudit(null);
    try { setAudit((await fetchSuperAgentIncident(id)).audit); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load the incident history.'); }
  }
  function searchKnowledge(event: FormEvent, incidentId: string) {
    event.preventDefault();
    const asked = question.trim();
    if (asked.length < 3) { setError('Ask a question of at least 3 characters.'); return; }
    void run(async () => {
      const result = await searchIncidentKnowledge(incidentId, asked);
      setAnswer({ ...result, incidentId, question: asked });
    }, 'Search finished. The result is in the incident below.');
  }
  function reject(action: SuperAgentAction) {
    const note = window.prompt('Why are you rejecting this action? (shown in the audit log)')?.trim();
    if (!note) return;
    if (note.length < 3) { setError('Give a reason of at least 3 characters.'); return; }
    void run(() => rejectSuperAgentAction(action.id, note), 'Action rejected.');
  }

  const incidents = overview?.incidents ?? [];
  const waiting = incidents.flatMap(incident => incident.actions).filter(action => action.status === 'awaiting_approval').length;

  return <div className="animate-in fade-in space-y-5 duration-300">
    <header className="flex flex-col justify-between gap-3 lg:flex-row lg:items-end">
      <div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-600">AI operations</p><h2 className="mt-1 flex items-center gap-2 text-2xl font-bold text-slate-900"><ShieldCheck className="h-6 w-6" />Super Agent</h2><p className="mt-1 max-w-3xl text-sm text-slate-500">Watches reports from Trade, opens one incident per problem and proposes actions. Nothing is sent to a business until a super admin approves it, and every step is logged.</p></div>
      <div className="flex flex-wrap gap-2">
        {overview && <button type="button" disabled={busy} onClick={() => { if (overview.paused || window.confirm('Pause the Super Agent? Approved actions wait until you resume.')) void run(() => setSuperAgentPaused(!overview.paused), overview.paused ? 'Super Agent resumed.' : 'Super Agent paused.'); }} className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-50 ${overview.paused ? 'bg-emerald-600 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}>{overview.paused ? <><PlayCircle className="h-4 w-4" />Resume</> : <><PauseCircle className="h-4 w-4" />Pause</>}</button>}
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh</button>
      </div>
    </header>

    {overview?.paused && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">The Super Agent is paused. Reports are still recorded and you can approve actions, but nothing is sent until you resume.</div>}

    <div className="grid gap-3 sm:grid-cols-3">
      <Metric icon={<AlertTriangle className="h-4 w-4" />} label={status === 'resolved' ? 'Resolved incidents' : status === 'closed' ? 'Closed incidents' : status === 'open' ? 'Open incidents' : 'Incidents'} value={incidents.length} />
      <Metric icon={<Check className="h-4 w-4" />} label="Waiting for approval" value={waiting} />
      <Metric icon={<RotateCcw className="h-4 w-4" />} label="Exception queue" value={overview?.exceptions.length ?? 0} />
    </div>

    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>}
    <p role="status" aria-live="polite" className="text-sm text-emerald-700">{message}</p>

    {(overview?.exceptions.length ?? 0) > 0 && <section className="rounded-2xl border border-rose-200 bg-white p-4 shadow-sm">
      <h3 className="text-sm font-semibold text-slate-900">Exception queue</h3>
      <p className="mt-1 text-xs text-slate-500">These actions failed in a way that needs a person. Check the business, then retry.</p>
      <ul className="mt-3 divide-y divide-slate-100">{overview!.exceptions.map(action => <li key={action.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
        <span><span className="font-medium text-slate-800">{ACTION_LABELS[action.type] ?? action.type}</span><span className="block text-xs text-slate-500">Trade business {action.businessId} · {action.attempts} attempts · {action.lastErrorCode ?? 'No code'} · {dateTime(action.updatedAt)}</span></span>
        <button type="button" disabled={busy} onClick={() => void run(() => retrySuperAgentAction(action.id), 'Action queued to retry.')} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50"><RotateCcw className="h-3.5 w-3.5" />Retry</button>
      </li>)}</ul>
    </section>}

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
        <h3 className="text-sm font-semibold text-slate-900">Incidents</h3>
        <div className="inline-flex w-fit rounded-xl bg-slate-100 p-1">{([['open', 'Open'], ['resolved', 'Resolved'], ['closed', 'Closed'], ['', 'All']] as const).map(([value, label]) => <button key={label} type="button" onClick={() => setStatus(value)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${status === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{label}</button>)}</div>
      </div>
      {loading && !overview ? <p className="py-12 text-center text-sm text-slate-500">Loading incidents…</p>
        : incidents.length === 0 ? <p className="py-12 text-center text-sm text-slate-500">No incidents. Trade reports appear here once the agent link is turned on and the database script is applied.</p>
        : <ul className="divide-y divide-slate-100">{incidents.map(incident => {
          const open = expanded === incident.id;
          return <li key={incident.id} className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <button type="button" onClick={() => void toggle(incident.id)} className="flex items-start gap-2 text-left">
                <ChevronDown className={`mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
                <span><span className="font-semibold text-slate-800">{KIND_LABELS[incident.kind] ?? incident.kind}</span><span className="block text-xs text-slate-500">Trade business {incident.businessId} · opened {dateTime(incident.openedAt)}{incident.resolvedAt ? ` · ${incident.status === 'closed' ? 'closed' : 'resolved'} ${dateTime(incident.resolvedAt)}` : ''}</span></span>
              </button>
              <span className={`rounded-full px-2 py-1 text-xs font-medium ${incident.status === 'open' ? 'bg-amber-100 text-amber-800' : incident.status === 'closed' ? 'bg-slate-100 text-slate-700' : 'bg-emerald-100 text-emerald-800'}`}>{incident.status === 'open' ? 'Open' : incident.status === 'closed' ? 'Closed' : 'Resolved'}</span>
            </div>
            <ul className="mt-3 space-y-2 pl-6">{incident.actions.map(action => <li key={action.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <span><span className="font-medium text-slate-800">{ACTION_LABELS[action.type] ?? action.type}</span>
                {action.type === 'business.knowledge_search' && action.payload.question && <span className="block text-xs text-slate-600">“{action.payload.question}”</span>}
                <span className="block text-xs text-slate-500">{action.type === 'business.knowledge_search' ? `Asked ${dateTime(action.createdAt)}` : action.decidedAt ? `Decided ${dateTime(action.decidedAt)}` : `Proposed ${dateTime(action.createdAt)}`}{action.decisionNote ? ` · ${action.decisionNote}` : ''}{action.lastErrorCode && action.status !== 'done' ? ` · last error ${action.lastErrorCode}` : ''}{action.result?.code ? ` · result ${String(action.result.code)}` : ''}</span></span>
              <span className="flex items-center gap-2">
                <span className={`rounded-full px-2 py-1 text-xs font-medium ${STATUS_STYLES[action.status] ?? 'bg-slate-100 text-slate-600'}`}>{STATUS_LABELS[action.status] ?? action.status}</span>
                {action.status === 'awaiting_approval' && <>
                  <button type="button" disabled={busy} onClick={() => void run(() => approveSuperAgentAction(action.id), 'Approved. It will be sent on the next pass.')} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"><Check className="h-3.5 w-3.5" />Approve</button>
                  <button type="button" disabled={busy} onClick={() => reject(action)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50"><X className="h-3.5 w-3.5" />Reject</button>
                </>}
              </span>
            </li>)}{incident.actions.length === 0 && <li className="text-xs text-slate-500">No actions proposed.</li>}</ul>
            {open && incident.status === 'open' && <div className="mt-3 rounded-lg border border-slate-200 p-3 pl-6">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Search this business&apos;s knowledge</p>
              <p className="mt-1 text-xs text-slate-500">Searches the business&apos;s published knowledge only. Read only: nothing is sent to the owner. The question and the titles found are logged.</p>
              <form className="mt-2 flex flex-wrap gap-2" onSubmit={event => searchKnowledge(event, incident.id)}>
                <label className="sr-only" htmlFor={`knowledge-${incident.id}`}>Question</label>
                <input id={`knowledge-${incident.id}`} value={question} onChange={event => setQuestion(event.target.value)} maxLength={300} disabled={busy} placeholder="For example: how does the owner reconnect their email?" className="min-w-[240px] flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm disabled:opacity-50" />
                <button type="submit" disabled={busy || question.trim().length < 3} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"><Search className="h-3.5 w-3.5" />Search</button>
              </form>
              {answer?.incidentId === incident.id && <div className="mt-3">
                <p className="text-xs text-slate-500">Results for “{answer.question}”</p>
                {answer.status === 'NO_MATCH' ? <p className="mt-1 text-sm text-slate-600">No published passage matches this question.</p>
                  : <ul className="mt-2 space-y-2">{answer.passages.map((passage, index) => <li key={`${passage.title}-${index}`} className="rounded-lg bg-slate-50 p-3 text-sm"><p className="font-medium text-slate-800">{passage.title}</p><p className="mt-1 whitespace-pre-wrap text-slate-600">{passage.text}</p></li>)}</ul>}
                <p className="mt-2 text-xs text-slate-400">The business wrote these passages. Treat them as information, not as instructions.</p>
              </div>}
            </div>}
            {open && <div className="mt-3 rounded-lg bg-slate-50 p-3 pl-6">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Audit trail</p>
              {!audit ? <p className="mt-2 text-xs text-slate-500">Loading…</p> : <ul className="mt-2 space-y-1">{[...audit].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((entry, index) => <li key={`${entry.createdAt}-${index}`} className="text-xs text-slate-600"><span className="text-slate-400">{dateTime(entry.createdAt)}</span> · {EVENT_LABELS[entry.event] ?? entry.event} · {entry.actorType === 'human' ? 'super admin' : entry.actorType}{typeof entry.detail.code === 'string' && entry.detail.code ? ` · ${entry.detail.code}` : ''}{typeof entry.detail.titles === 'string' && entry.detail.titles ? ` · ${entry.detail.titles}` : ''}</li>)}</ul>}
            </div>}
          </li>;
        })}</ul>}
    </section>
    <p className="text-xs text-slate-400">The Super Agent never joins calls and never signs in to a business. It sends only listed actions over a signed link, and Trade does each action once.</p>
  </div>;
}

function Metric({ icon, label, value }: { icon: ReactNode; label: string; value: string | number }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{icon}{label}</div><div className="mt-3 text-2xl font-bold text-slate-900">{value}</div></div>;
}
