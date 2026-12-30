import { useCallback, useEffect, useState } from 'react';
import { fetchScriptOverview, fetchScriptUses, type ScriptOverview, type ScriptUse } from '@/services/salesCallScriptsApi';
import { CallScriptEditor } from '@/tabs/call-scripts/CallScriptEditor';
import { DemoMatchingPanel } from '@/tabs/call-scripts/DemoMatchingPanel';
import { DiscoveryQuestionsPanel } from '@/tabs/call-scripts/DiscoveryQuestionsPanel';
import { RulesPanel } from '@/tabs/call-scripts/RulesPanel';

/** Business information > Call scripts: how Tinara opens and behaves on each kind of call. Everything starts as the built-in default. */
export function CallScriptsPanel() {
  const [overview, setOverview] = useState<ScriptOverview | null>(null);
  const [uses, setUses] = useState<ScriptUse[]>([]);
  const [selected, setSelected] = useState('intro');
  const [view, setView] = useState<'types' | 'rules' | 'discovery' | 'demo-matching'>('types');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [next, recent] = await Promise.all([fetchScriptOverview(), fetchScriptUses().catch(() => ({ uses: [] }))]);
      setOverview(next);
      setUses(recent.uses);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load call scripts.');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (error) return (
    <div className="space-y-2">
      <p role="alert" className="text-sm text-destructive">{error}</p>
      <button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => { setOverview(null); void load(); }}>Try again</button>
    </div>
  );
  if (!overview) return <p className="text-sm text-muted-foreground">Loading call scripts…</p>;

  const item = overview.keys.find((key) => key.key === selected) ?? overview.keys[0];
  const badge = (key: (typeof overview.keys)[number]) => key.draft ? 'Draft' : key.published ? `Customised v${key.published.version}` : 'Default';
  const used = uses.filter((use) => use.applied === true).length;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Choose how Tinara opens and behaves on each kind of call. Anything you leave empty keeps her built-in wording, and every field can be reset to it.
        Her booking, link, handoff and recording rules are under Rules (advanced). The checks before a call is dialled are not edited here.
      </p>
      {!overview.enabled && (
        <p role="status" className="rounded-lg border border-amber-500/50 p-3 text-sm">
          Scripts are saved here, but calls do not use them yet: SALES_CALL_SCRIPTS_ENABLED is off on the server and on the voice bridge. Until then Tinara uses her built-in wording.
        </p>
      )}
      <div role="tablist" aria-label="Call scripts view" className="flex flex-wrap gap-2">
        <button type="button" role="tab" aria-selected={view === 'types'} onClick={() => setView('types')} className={`rounded-lg border px-3 py-2 text-sm ${view === 'types' ? 'bg-primary font-semibold text-primary-foreground' : ''}`}>Call types</button>
        <button type="button" role="tab" aria-selected={view === 'discovery'} onClick={() => setView('discovery')} className={`rounded-lg border px-3 py-2 text-sm ${view === 'discovery' ? 'bg-primary font-semibold text-primary-foreground' : ''}`}>Discovery questions</button>
        <button type="button" role="tab" aria-selected={view === 'demo-matching'} onClick={() => setView('demo-matching')} className={`rounded-lg border px-3 py-2 text-sm ${view === 'demo-matching' ? 'bg-primary font-semibold text-primary-foreground' : ''}`}>Demo matching</button>
        <button type="button" role="tab" aria-selected={view === 'rules'} onClick={() => setView('rules')} className={`rounded-lg border px-3 py-2 text-sm ${view === 'rules' ? 'bg-primary font-semibold text-primary-foreground' : ''}`}>Rules (advanced)</button>
      </div>
      {view === 'discovery' ? <DiscoveryQuestionsPanel /> : view === 'demo-matching' ? <DemoMatchingPanel /> : view === 'rules' ? <RulesPanel /> : (
      <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
        <nav aria-label="Call types" className="space-y-1">
          {overview.keys.filter((key) => !key.retired || key.published || key.draft).map((key) => (
            <button key={key.key} type="button" onClick={() => setSelected(key.key)} aria-current={item?.key === key.key}
              className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm ${item?.key === key.key ? 'border-primary bg-primary/5 font-semibold' : ''}`}>
              <span>{key.label}</span>
              <span className="text-xs text-muted-foreground">{badge(key)}</span>
            </button>
          ))}
          <p className="pt-2 text-xs text-muted-foreground">
            {uses.length ? `The voice bridge confirmed a custom opening on ${used} of the last ${uses.length} calls that used a script or rule. Calls that only use edited rules are not confirmed this way.` : 'No call has used a script or rule yet.'}
          </p>
        </nav>
        {item && <CallScriptEditor key={item.key} item={item} defaults={overview.defaults} onChanged={load} />}
      </div>
      )}
    </div>
  );
}
