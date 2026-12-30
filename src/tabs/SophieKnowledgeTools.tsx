import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, RefreshCw, Save, Search, Trash2 } from 'lucide-react';
import {
  deleteSophiePlanFact, fetchSophieKnowledgeGaps, fetchSophiePlanFacts, saveSophiePlanFact, testSophieKnowledgeSearch,
  type SophieMissedQuestion, type SophiePlanFact, type SophiePlanFactInput, type SophieTestSearchResult,
} from '@/services/sophieMailApi';

const fieldClass = 'w-full rounded-lg border bg-background px-3 py-2 text-sm';
const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);
const Alert = ({ error, notice }: { error?: string; notice?: string }) => <>
  {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</div>}
  {notice && <div role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
</>;

/** Runs the real search for several phrasings of one question, so a gap shows up before a customer finds it. */
export function SophieTestSearchPanel() {
  const [text, setText] = useState('');
  const [results, setResults] = useState<SophieTestSearchResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (event: FormEvent) => {
    event.preventDefault();
    const questions = text.split('\n').map((line) => line.trim()).filter((line) => line.length >= 2).slice(0, 6);
    if (!questions.length) { setError('Enter at least one question.'); return; }
    setBusy(true); setError('');
    try { setResults(await testSophieKnowledgeSearch(questions)); }
    catch (err) { setError(message(err, 'Could not run the test search.')); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Type the same question the way different customers might ask it, one per line (up to 6). This runs the real search Sophie uses on a call and shows what she would be given. Nothing is saved.</p>
      <Alert error={error} />
      <form onSubmit={(event) => void run(event)} className="space-y-3">
        <textarea className={fieldClass} rows={5} maxLength={1800} value={text} disabled={busy} onChange={(event) => setText(event.target.value)}
          placeholder={'How much is the starter plan?\nwhat does it cost\nis there a free trial'} aria-label="Questions to test" />
        <button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"><Search className="h-4 w-4" />{busy ? 'Searching…' : 'Test search'}</button>
      </form>
      <div className="space-y-3">
        {results.map((result) => <div key={result.question} className="rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="break-words text-sm font-semibold">{result.question}</p>
            <span className={`rounded-full px-2 py-0.5 text-xs ${result.status === 'FOUND' && result.confidence === 'high' ? 'bg-emerald-100 text-emerald-800' : result.status === 'FOUND' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'}`}>
              {result.status === 'FOUND' ? (result.confidence === 'low' ? 'Loose match' : 'Found') : result.status === 'NO_MATCH' ? 'No answer' : 'Search unavailable'}
            </span>
          </div>
          {result.stats && <p className="mt-1 text-xs text-muted-foreground">Meaning search: {result.stats.meaning} · Word search: {result.stats.text}{result.stats.retried ? ' · retried looser' : ''} · {result.stats.ms} ms</p>}
          {result.passages.map((passage, index) => <div key={index} className="mt-2 rounded-lg bg-muted p-3 text-sm"><p className="font-medium">{passage.title}</p><p className="mt-1 whitespace-pre-wrap text-muted-foreground">{passage.text}</p></div>)}
          {result.status === 'NO_MATCH' && <p className="mt-2 text-sm text-muted-foreground">Sophie would say she does not have this to hand. {result.topics.length ? `She would steer toward: ${result.topics.join(', ')}.` : ''} Add an approved entry that answers it.</p>}
        </div>)}
      </div>
    </div>
  );
}

/** Questions Sophie could not answer lately, most asked first. */
export function SophieGapsPanel() {
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState<SophieMissedQuestion[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError(''); setRows(null);
    try { setRows(await fetchSophieKnowledgeGaps(days)); }
    catch (err) { setError(message(err, 'Could not load the report.')); }
  }, [days]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Questions callers asked that Sophie had no approved answer for, or only a loose one. Add or improve an entry for the ones asked most. Personal details are removed before a question is saved.</p>
      <div className="flex items-center gap-2">
        <select className="rounded-lg border bg-background px-3 py-2 text-sm" value={days} onChange={(event) => setDays(Number(event.target.value))} aria-label="Period">
          <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
        </select>
        <button type="button" onClick={() => void load()} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"><RefreshCw className="h-4 w-4" /> Refresh</button>
      </div>
      <Alert error={error} />
      {!error && rows === null && <p className="text-sm text-muted-foreground">Loading…</p>}
      {rows && !rows.length && <p className="text-sm text-muted-foreground">Nothing yet. If this stays empty, check that the search log is switched on (AI_SUPER_RAG_SEARCH_LOG=true) and that calls have happened.</p>}
      {rows && rows.length > 0 && <div className="overflow-hidden rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted text-left text-xs uppercase text-muted-foreground"><tr><th className="p-3">Question</th><th className="p-3">Times</th><th className="p-3">No answer</th><th className="p-3">Loose</th><th className="p-3">Last asked</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.question} className="border-t"><td className="break-words p-3">{row.question}</td><td className="p-3 font-semibold">{row.count}</td><td className="p-3">{row.noMatch}</td><td className="p-3">{row.lowConfidence}</td><td className="p-3 text-muted-foreground">{new Date(row.lastAsked).toLocaleDateString()}</td></tr>)}</tbody>
        </table>
      </div>}
    </div>
  );
}

const emptyFact = (): SophiePlanFactInput => ({ planKey: '', name: '', priceCents: 0, currency: 'AUD', billingPeriod: '4weeks', trialDays: null, includes: '', limits: '', notes: '', validFrom: null, validTo: null, published: false });
const dollars = (cents: number) => (cents / 100).toFixed(2);

/** Exact prices and limits. Sophie quotes these word for word instead of searching passages. */
export function SophiePlanFactsPanel() {
  const [facts, setFacts] = useState<SophiePlanFact[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<SophiePlanFactInput>(emptyFact);
  const [price, setPrice] = useState('0.00');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    fetchSophiePlanFacts().then((rows) => { if (active) setFacts(rows); })
      .catch((err) => { if (active) setError(message(err, 'Could not load plan prices.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const choose = (fact: SophiePlanFact | null) => {
    setError(''); setNotice('');
    if (!fact) { setEditingId(null); setForm(emptyFact()); setPrice('0.00'); return; }
    const { id, updatedAt: _updatedAt, ...input } = fact;
    setEditingId(id); setForm(input); setPrice(dollars(fact.priceCents));
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const priceCents = Math.round(Number(price) * 100);
    if (!Number.isFinite(priceCents) || priceCents < 0) { setError('Enter a price of 0 or more.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      const row = await saveSophiePlanFact(editingId, { ...form, priceCents });
      setFacts((previous) => [...previous.filter((fact) => fact.id !== row.id), row].sort((a, b) => a.priceCents - b.priceCents));
      choose(row);
      setNotice(row.published ? 'Saved and published. Sophie quotes this price on calls.' : 'Saved as a draft. Sophie will not use it.');
    } catch (err) { setError(message(err, 'Could not save the plan.')); }
    finally { setSaving(false); }
  };

  const remove = async () => {
    if (!editingId || !window.confirm('Delete this plan price? Sophie will stop quoting it.')) return;
    setSaving(true); setError(''); setNotice('');
    try { await deleteSophiePlanFact(editingId); setFacts((previous) => previous.filter((fact) => fact.id !== editingId)); choose(null); setNotice('Deleted.'); }
    catch (err) { setError(message(err, 'Could not delete the plan.')); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Exact prices, trial lengths and limits for the sales agent. Only published plans that are in force today are used, and the price is read out exactly as saved. Prices are in AUD. A price is only said when it matches the Trade package with the same short code. Trade bills monthly packages every 28 days, so choose “Every 28 days” for those.</p>
      <Alert error={error} notice={notice} />
      <div className="grid overflow-hidden rounded-xl border bg-card md:grid-cols-[280px_1fr]">
        <aside className="border-b md:border-b-0 md:border-r">
          <div className="border-b p-3"><button type="button" disabled={saving} onClick={() => choose(null)} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"><Plus className="h-4 w-4" /> Add plan</button></div>
          {loading && <p className="p-4 text-sm text-muted-foreground">Loading…</p>}
          {!loading && !facts.length && <p className="p-4 text-sm text-muted-foreground">No plans yet.</p>}
          {facts.map((fact) => <button type="button" key={fact.id} disabled={saving} onClick={() => choose(fact)} className={`block w-full border-b p-4 text-left hover:bg-muted ${editingId === fact.id ? 'bg-muted' : ''}`}>
            <p className="text-sm font-semibold">{fact.name}</p>
            <p className="mt-1 text-xs text-muted-foreground">${dollars(fact.priceCents)} per {fact.billingPeriod}</p>
            <span className={`mt-2 inline-block rounded-full px-2 py-0.5 text-xs ${fact.published ? 'bg-emerald-100 text-emerald-800' : 'bg-neutral-100 text-neutral-600'}`}>{fact.published ? 'Published' : 'Draft'}</span>
          </button>)}
        </aside>
        <form onSubmit={(event) => void save(event)} className="space-y-4 p-5">
          <h2 className="text-lg font-semibold">{editingId ? 'Edit plan' : 'New plan'}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium">Plan name<input className={fieldClass} required maxLength={80} value={form.name} disabled={saving} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
            <label className="space-y-1 text-sm font-medium">Short code<input className={fieldClass} required maxLength={40} value={form.planKey} disabled={saving} placeholder="starter" onChange={(event) => setForm({ ...form, planKey: event.target.value })} /></label>
            <label className="space-y-1 text-sm font-medium">Price (AUD)<input className={fieldClass} required inputMode="decimal" value={price} disabled={saving} onChange={(event) => setPrice(event.target.value)} /></label>
            <label className="space-y-1 text-sm font-medium">Billed<select className={fieldClass} value={form.billingPeriod} disabled={saving} onChange={(event) => setForm({ ...form, billingPeriod: event.target.value as SophiePlanFactInput['billingPeriod'] })}><option value="week">Weekly</option><option value="4weeks">Every 28 days</option><option value="month">Monthly</option><option value="year">Yearly</option><option value="once">One-off</option></select></label>
            <label className="space-y-1 text-sm font-medium">Free trial (days)<input className={fieldClass} type="number" min={0} max={365} value={form.trialDays ?? ''} disabled={saving} placeholder="None" onChange={(event) => setForm({ ...form, trialDays: event.target.value === '' ? null : Number(event.target.value) })} /></label>
            <span />
            <label className="space-y-1 text-sm font-medium">In force from<input className={fieldClass} type="date" value={form.validFrom ?? ''} disabled={saving} onChange={(event) => setForm({ ...form, validFrom: event.target.value || null })} /></label>
            <label className="space-y-1 text-sm font-medium">In force until<input className={fieldClass} type="date" value={form.validTo ?? ''} disabled={saving} onChange={(event) => setForm({ ...form, validTo: event.target.value || null })} /></label>
          </div>
          <label className="block space-y-1 text-sm font-medium">What it includes<textarea className={fieldClass} rows={3} maxLength={1000} value={form.includes} disabled={saving} onChange={(event) => setForm({ ...form, includes: event.target.value })} /></label>
          <label className="block space-y-1 text-sm font-medium">Limits<textarea className={fieldClass} rows={2} maxLength={1000} value={form.limits} disabled={saving} onChange={(event) => setForm({ ...form, limits: event.target.value })} /></label>
          <label className="block space-y-1 text-sm font-medium">Notes<textarea className={fieldClass} rows={2} maxLength={1000} value={form.notes} disabled={saving} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={form.published} disabled={saving} onChange={(event) => setForm({ ...form, published: event.target.checked })} /><span>Publish for sales calls<p className="mt-1 text-xs text-muted-foreground">Clear this box to keep it as a draft or stop Sophie quoting it.</p></span></label>
          <div className="flex gap-2">
            <button type="submit" disabled={saving || loading} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"><Save className="h-4 w-4" />{saving ? 'Saving…' : 'Save plan'}</button>
            {editingId && <button type="button" disabled={saving} onClick={() => void remove()} className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm text-red-700"><Trash2 className="h-4 w-4" /> Delete</button>}
          </div>
        </form>
      </div>
    </div>
  );
}
