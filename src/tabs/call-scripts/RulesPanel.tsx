import { useCallback, useEffect, useMemo, useState } from 'react';
import { RotateCcw, Save, ShieldAlert, Trash2, Undo2 } from 'lucide-react';
import {
  CallScriptsError, checkRule, discardRuleDraft, fetchRuleDiff, fetchRules, publishRule, rollbackRule, saveRuleDraft,
  type RuleCheck, type RuleDiff, type RuleItem, type RuleRoute, type RulesOverview,
} from '@/services/salesCallScriptsApi';

const fieldClass = 'w-full rounded-lg border bg-background px-3 py-2 text-sm';
const buttonClass = 'inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50';
const primaryClass = `${buttonClass} bg-primary font-semibold text-primary-foreground`;
const GROUPS: RuleItem['group'][] = ['Tools', 'Compliance', 'Safety', 'Demo'];

/** The rules that used to be fixed. Editable, but every change is checked, compared with the built-in text and confirmed before it goes live. */
export function RulesPanel() {
  const [overview, setOverview] = useState<RulesOverview | null>(null);
  const [selected, setSelected] = useState('booking');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try { setOverview(await fetchRules()); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load the rules.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (error) return (
    <div className="space-y-2">
      <p role="alert" className="text-sm text-destructive">{error}</p>
      <button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => { setOverview(null); void load(); }}>Try again</button>
    </div>
  );
  if (!overview) return <p className="text-sm text-muted-foreground">Loading rules…</p>;
  const item = overview.items.find((entry) => entry.key === selected) ?? overview.items[0];
  const badge = (entry: RuleItem) => entry.draft ? 'Draft' : entry.published && (entry.published.text !== null || (entry.published.data?.length ?? 0) > 0) ? `Customised v${entry.published.version}` : 'Built-in';

  return (
    <div className="space-y-4">
      <div role="note" className="flex gap-3 rounded-lg border border-amber-500/50 p-3 text-sm">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
        <p>
          These rules decide what Tinara promises and when she hands over to a person, for example booking a demo, sending a link, refunds and recording.
          A wrong edit changes what real customers hear. Each rule must still say what makes it work, you compare your change with the built-in text before it can go live,
          and you can always go back. Changes apply to calls dialled after you publish.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
        <nav aria-label="Rules" className="space-y-3">
          {GROUPS.map((group) => (
            <div key={group} className="space-y-1">
              <p className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group}</p>
              {overview.items.filter((entry) => entry.group === group).map((entry) => (
                <button key={entry.key} type="button" onClick={() => setSelected(entry.key)} aria-current={item?.key === entry.key}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm ${item?.key === entry.key ? 'border-primary bg-primary/5 font-semibold' : ''}`}>
                  <span>{entry.label}</span><span className="shrink-0 text-xs text-muted-foreground">{badge(entry)}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>
        {item && <RuleEditor key={item.key} item={item} overview={overview} onChanged={load} />}
      </div>
    </div>
  );
}

function RuleEditor({ item, overview, onChanged }: { item: RuleItem; overview: RulesOverview; onChanged: () => Promise<void> | void }) {
  const isRoutes = item.key === 'demo_routes';
  const saved = item.draft ?? item.published;
  const baseText = saved?.text ?? '';
  // Demo screens: only the ones that differ from the default are stored (switched off, or described).
  const stored = saved?.data ?? [];
  const baseRoutes = overview.allRoutes.map((id) => ({ id, enabled: stored.find((route) => route.id === id)?.enabled ?? true, label: stored.find((route) => route.id === id)?.label ?? '' }));
  // Compared by value, not by object: the page reloads after every action, and a reload that changed nothing must not undo the review or clear a message.
  const baseRoutesJson = JSON.stringify(baseRoutes);
  const savedVersion = `${saved?.version ?? 0}:${saved?.updatedAt ?? ''}`;

  const [text, setText] = useState(baseText);
  const [routes, setRoutes] = useState(baseRoutes);
  const [loadedFor, setLoadedFor] = useState(savedVersion);
  const [reason, setReason] = useState('');
  const [check, setCheck] = useState<RuleCheck | null>(null);
  const [diff, setDiff] = useState<RuleDiff | null>(null);
  const [reviewed, setReviewed] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [restoreTyped, setRestoreTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // A different saved version (a save, a publish, or someone else's change) means start again from it and review again. Nothing else resets the form.
  useEffect(() => {
    if (loadedFor === savedVersion) return;
    setLoadedFor(savedVersion);
    setText(baseText); setRoutes(JSON.parse(baseRoutesJson) as typeof baseRoutes); setReason(''); setReviewed(null); setTyped(''); setRestoreTyped(''); setDiff(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedVersion]);

  const input = useMemo(() => ({
    text: isRoutes ? null : text.trim() || null,
    data: isRoutes ? routes.filter((route) => !route.enabled || route.label.trim()).map<RuleRoute>((route) => ({ id: route.id, enabled: route.enabled, ...(route.label.trim() ? { label: route.label.trim() } : {}) })) : null,
  }), [isRoutes, text, routes]);
  const dirty = JSON.stringify(input) !== JSON.stringify({
    text: isRoutes ? null : baseText.trim() || null,
    data: isRoutes ? (JSON.parse(baseRoutesJson) as typeof baseRoutes).filter((route) => !route.enabled || route.label.trim()).map<RuleRoute>((route) => ({ id: route.id, enabled: route.enabled, ...(route.label.trim() ? { label: route.label.trim() } : {}) })) : null,
  });

  // The server says what is wrong and what the text still has to say; the page does not copy those rules.
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => { checkRule(item.key, input).then((result) => { if (active) setCheck(result); }).catch(() => { if (active) setCheck(null); }); }, 400);
    return () => { active = false; window.clearTimeout(timer); };
  }, [item.key, input]);

  const blocking = (check?.problems.length ?? 0) > 0;

  async function run(action: () => Promise<string | void>) {
    setBusy(true); setError(''); setNotice('');
    try { const message = await action(); if (message) setNotice(message); await onChanged(); }
    catch (err) {
      setError(err instanceof CallScriptsError && err.code === 'SCRIPT_VERSION_CONFLICT' ? 'Someone else changed this draft. Reload the page to see their changes first.' : err instanceof Error ? err.message : 'Something went wrong.');
    } finally { setBusy(false); }
  }

  const save = () => run(async () => { await saveRuleDraft(item.key, input, reason.trim(), item.draft?.updatedAt ?? null); setReason(''); return 'Draft saved. It is not used on calls until you review and publish it.'; });
  const discard = () => run(async () => { await discardRuleDraft(item.key); return 'Draft discarded.'; });
  // Comparing changes nothing on the server, so it does not reload the page (a reload would undo the review).
  const review = async () => {
    setBusy(true); setError(''); setNotice('');
    try { const result = await fetchRuleDiff(item.key); setDiff(result); setReviewed(result.draftUpdatedAt); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load the comparison.'); }
    finally { setBusy(false); }
  };
  const publish = () => run(async () => { await publishRule(item.key, reviewed ?? ''); setTyped(''); setReviewed(null); setDiff(null); return 'Published. Calls dialled from now on use it.'; });
  const restore = (version: number) => run(async () => { await rollbackRule(item.key, version); setRestoreTyped(''); return `Version ${version} is published again.`; });

  const canPublish = Boolean(item.draft) && !dirty && !blocking && reviewed === item.draft?.updatedAt && typed === 'PUBLISH' && !busy;

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-lg font-semibold">{item.label}</h3>
        <p className="text-sm text-muted-foreground">{item.description}</p>
        <p className="text-xs text-muted-foreground">Used when: {item.usedWhen}.</p>
      </div>

      {isRoutes ? (
        <section className="space-y-3 rounded-xl border p-4">
          <p className="text-sm">Tinara only offers screens the server has verified. You can switch one off or describe it in a few words. You can not add a screen.</p>
          <ul className="space-y-2">
            {routes.map((route, index) => {
              const verified = overview.availableRoutes.includes(route.id);
              return (
                <li key={route.id} className="grid items-center gap-2 sm:grid-cols-[14rem_1fr]">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={route.enabled} onChange={(event) => setRoutes((current) => current.map((entry, i) => i === index ? { ...entry, enabled: event.target.checked } : entry))} />
                    <span>{route.id}</span>{!verified && <span className="text-xs text-muted-foreground">(not verified on the server)</span>}
                  </label>
                  <input className={fieldClass} maxLength={80} value={route.label} placeholder="Short description (optional)" aria-label={`Description of ${route.id}`}
                    onChange={(event) => setRoutes((current) => current.map((entry, i) => i === index ? { ...entry, label: event.target.value } : entry))} />
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <section className="space-y-3 rounded-xl border p-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-medium">Your text</label>
              <span className="flex items-center gap-2 text-xs">
                <span className={`rounded-full border px-2 py-0.5 ${text.trim() ? 'font-semibold' : 'text-muted-foreground'}`}>{text.trim() ? 'Customised' : 'Using the built-in text'}</span>
                <button type="button" className="underline" onClick={() => setText(item.defaultText ?? '')}>Copy the built-in text to edit</button>
                {text.trim() && <button type="button" className="inline-flex items-center gap-1 underline" onClick={() => setText('')}><RotateCcw className="h-3 w-3" />Reset to built-in</button>}
              </span>
            </div>
            <textarea className={fieldClass} rows={7} maxLength={overview.maxChars} value={text} placeholder={item.defaultText ?? ''} onChange={(event) => setText(event.target.value)} />
            <p className="text-right text-xs text-muted-foreground">{text.length}/{overview.maxChars}</p>
          </div>
          <div className="rounded-lg border bg-muted/30 p-3 text-sm">
            <p className="font-medium">Your text must still:</p>
            <ul className="list-disc pl-5">{item.required.map((message) => {
              const missing = check?.problems.some((problem) => problem.message === message);
              return <li key={message} className={missing ? 'text-destructive' : ''}>{message}{missing ? ' (missing)' : ''}</li>;
            })}</ul>
          </div>
        </section>
      )}

      {check && (check.problems.some((problem) => problem.code !== 'RULE_MISSING_REQUIRED_CONTENT') || check.warnings.length > 0) && (
        <section className="space-y-1 text-sm">
          {check.problems.filter((problem) => problem.code !== 'RULE_MISSING_REQUIRED_CONTENT').map((problem) => <p key={`${problem.field}-${problem.code}-${problem.message}`} className="text-destructive">{problem.message}</p>)}
          {check.warnings.map((warning) => <p key={`${warning.code}-${warning.message}`} className="text-amber-600">{warning.message}</p>)}
        </section>
      )}

      <section className="space-y-2 rounded-xl border p-4">
        <label className="text-sm font-medium">Why are you changing this?</label>
        <input className={fieldClass} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Shown in the history" />
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass} disabled={busy || !dirty || blocking || !reason.trim()} onClick={save}><Save className="h-4 w-4" />Save draft</button>
          <button type="button" className={buttonClass} disabled={busy || !item.draft} onClick={discard}><Trash2 className="h-4 w-4" />Discard draft</button>
        </div>
        {dirty && <p className="text-xs text-muted-foreground">You have unsaved changes.</p>}
      </section>

      {item.draft && !dirty && (
        <section className="space-y-3 rounded-xl border border-amber-500/50 p-4">
          <h4 className="font-semibold">Review and publish</h4>
          <button type="button" className={buttonClass} disabled={busy} onClick={review}>Compare with the built-in text</button>
          {diff && (
            <div className="grid gap-3 md:grid-cols-2">
              <div><p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Built-in text</p><p className="whitespace-pre-wrap rounded-lg border bg-muted/30 p-3 text-sm">{diff.defaultText ?? 'The list of verified screens from the server settings.'}</p></div>
              <div><p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Your draft (v{diff.draft?.version})</p>
                <p className="whitespace-pre-wrap rounded-lg border p-3 text-sm">{diff.draft?.text ?? diff.draft?.data?.map((route) => `${route.id}: ${route.enabled ? 'on' : 'off'}${route.label ? ` (${route.label})` : ''}`).join('\n') ?? 'The built-in text'}</p></div>
            </div>
          )}
          <label className="block text-sm">Type <strong>PUBLISH</strong> to put this live
            <input className={`${fieldClass} mt-1`} value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" disabled={!reviewed} aria-label="Type PUBLISH to confirm" />
          </label>
          <button type="button" className={primaryClass} disabled={!canPublish} onClick={publish}>Publish</button>
          {!reviewed && <p className="text-xs text-muted-foreground">Compare with the built-in text first.</p>}
        </section>
      )}

      {notice && <p role="status" className="text-sm text-green-600">{notice}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {item.archived.length > 0 && (
        <section className="space-y-2 rounded-xl border p-4">
          <h4 className="font-semibold">Earlier versions</h4>
          <label className="block text-sm">To publish an earlier version again, type <strong>PUBLISH</strong>
            <input className={`${fieldClass} mt-1`} value={restoreTyped} onChange={(event) => setRestoreTyped(event.target.value)} autoComplete="off" aria-label="Type PUBLISH to publish an earlier version" />
          </label>
          <ul className="space-y-1 text-sm">
            {item.archived.map((version) => (
              <li key={version.version} className="flex flex-wrap items-center justify-between gap-2">
                <span>v{version.version}: {version.changeReason || 'no reason given'} <span className="text-xs text-muted-foreground">({new Date(version.updatedAt).toLocaleString()})</span></span>
                <button type="button" className={buttonClass} disabled={busy || restoreTyped !== 'PUBLISH'} onClick={() => restore(version.version)}><Undo2 className="h-4 w-4" />Publish this version again</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
