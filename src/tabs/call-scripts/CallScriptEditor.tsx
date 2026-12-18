import { useEffect, useState } from 'react';
import { RotateCcw, Save, Send, Trash2, Undo2 } from 'lucide-react';
import {
  CallScriptsError, discardScriptDraft, previewScript, publishScript, rollbackScript, saveScriptDraft,
  type ScriptDefaults, type ScriptFieldsInput, type ScriptKeyOverview, type ScriptPreview, type ScriptRecord,
} from '@/services/salesCallScriptsApi';

const fieldClass = 'w-full rounded-lg border bg-background px-3 py-2 text-sm';
const buttonClass = 'inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50';
const primaryClass = `${buttonClass} bg-primary font-semibold text-primary-foreground`;

/** What the form holds: text fields use '' for "use the default". */
type Form = {
  useCustom: boolean; opening: string; openingReturning: string; askForContact: boolean; offerDemo: 'default' | 'on' | 'off';
  behaviourText: string; behaviourNotes: string; styleDirectText: string; styleConsultativeText: string; demoOfferText: string; structureText: string; structureReturningText: string;
};

const emptyForm = (): Form => ({
  useCustom: true, opening: '', openingReturning: '', askForContact: true, offerDemo: 'default', behaviourText: '', behaviourNotes: '',
  styleDirectText: '', styleConsultativeText: '', demoOfferText: '', structureText: '', structureReturningText: '',
});

const toForm = (record: ScriptRecord | null): Form => !record ? emptyForm() : {
  useCustom: record.useCustom, opening: record.opening ?? '', openingReturning: record.openingReturning ?? '', askForContact: record.askForContact,
  offerDemo: record.offerDemo === null ? 'default' : record.offerDemo ? 'on' : 'off', behaviourText: record.behaviourText ?? '', behaviourNotes: record.behaviourNotes ?? '',
  styleDirectText: record.styleDirectText ?? '', styleConsultativeText: record.styleConsultativeText ?? '', demoOfferText: record.demoOfferText ?? '',
  structureText: record.structureText ?? '', structureReturningText: record.structureReturningText ?? '',
};

const toInput = (form: Form): ScriptFieldsInput => ({
  useCustom: form.useCustom, opening: form.opening.trim() || null, openingReturning: form.openingReturning.trim() || null, askForContact: form.askForContact,
  offerDemo: form.offerDemo === 'default' ? null : form.offerDemo === 'on', behaviourText: form.behaviourText.trim() || null, behaviourNotes: form.behaviourNotes.trim() || null,
  styleDirectText: form.styleDirectText.trim() || null, styleConsultativeText: form.styleConsultativeText.trim() || null, demoOfferText: form.demoOfferText.trim() || null,
  structureText: form.structureText.trim() || null, structureReturningText: form.structureReturningText.trim() || null,
});

type TextKey = 'opening' | 'openingReturning' | 'behaviourText' | 'behaviourNotes' | 'styleDirectText' | 'styleConsultativeText' | 'demoOfferText' | 'structureText' | 'structureReturningText';

/** One text setting: the built-in default is shown greyed out until it is customised, and can be reset. */
function TextSetting({ label, hint, value, fallback, rows, max, onChange, problem }: {
  label: string; hint?: string; value: string; fallback?: string; rows?: number; max: number; onChange: (value: string) => void; problem?: string;
}) {
  const customised = value.trim() !== '';
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-sm font-medium">{label}</label>
        <span className="flex items-center gap-2 text-xs">
          <span className={`rounded-full border px-2 py-0.5 ${customised ? 'font-semibold' : 'text-muted-foreground'}`}>{customised ? 'Customised' : 'Using default'}</span>
          {customised && <button type="button" className="inline-flex items-center gap-1 underline" onClick={() => onChange('')}><RotateCcw className="h-3 w-3" />Reset to default</button>}
        </span>
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <textarea className={fieldClass} rows={rows ?? 3} maxLength={max} value={value} placeholder={fallback ?? ''} onChange={(event) => onChange(event.target.value)} />
      <div className="flex justify-between text-xs text-muted-foreground"><span className="text-destructive">{problem ?? ''}</span><span>{value.length}/{max}</span></div>
    </div>
  );
}

export function CallScriptEditor({ item, defaults, onChanged }: { item: ScriptKeyOverview; defaults: ScriptDefaults; onChanged: () => Promise<void> | void }) {
  const isShared = item.key === '_shared';
  const saved = item.draft ?? item.published;
  const base = toForm(saved);
  // Compared by value: the page reloads after every action, and a reload that changed nothing must not reset the form or clear a message.
  const baseJson = JSON.stringify(base);
  const savedVersion = `${saved?.version ?? 0}:${saved?.state ?? ''}:${saved?.updatedAt ?? ''}`;
  const [loadedFor, setLoadedFor] = useState(savedVersion);
  const [form, setForm] = useState<Form>(base);
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<ScriptPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (loadedFor === savedVersion) return;
    setLoadedFor(savedVersion);
    setForm(JSON.parse(baseJson) as Form);
    setReason('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedVersion]);

  const dirty = JSON.stringify(form) !== baseJson;
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => ({ ...current, [key]: value }));

  // The preview shows exactly what Tinara would say and which parts are still the default. It also carries the validation messages.
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      previewScript(item.key, toInput(form)).then((result) => { if (active) setPreview(result); }).catch(() => { if (active) setPreview(null); });
    }, 400);
    return () => { active = false; window.clearTimeout(timer); };
  }, [form, item.key]);

  const problemFor = (field: TextKey | 'askForContact') => preview?.problems.find((problem) => problem.field === field)?.message;
  const blocking = (preview?.problems.length ?? 0) > 0;

  async function run(action: () => Promise<string | void>) {
    setBusy(true); setError(''); setNotice('');
    try {
      const message = await action();
      if (message) setNotice(message);
      await onChanged();
    } catch (err) {
      setError(err instanceof CallScriptsError && err.status === 409 && err.code === 'SCRIPT_VERSION_CONFLICT'
        ? 'Someone else changed this draft. Reload the page to see their changes before you save.'
        : err instanceof Error ? err.message : 'Something went wrong.');
    } finally { setBusy(false); }
  }

  const saveDraft = () => run(async () => {
    await saveScriptDraft(item.key, toInput(form), reason.trim(), item.draft?.updatedAt ?? null);
    setReason('');
    return 'Draft saved. It is not used on calls until you publish it.';
  });
  const publish = () => run(async () => { await publishScript(item.key); return 'Published. New calls use it from now on.'; });
  const discard = () => run(async () => { await discardScriptDraft(item.key); return 'Draft discarded.'; });
  const restore = (version: number) => run(async () => { await rollbackScript(item.key, version); return `Version ${version} is published again.`; });

  const status = item.draft ? `Draft v${item.draft.version}` : item.published ? `Published v${item.published.version}` : 'Using the built-in default';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold">{item.label}</h3>
          <p className="text-xs text-muted-foreground">
            {isShared ? 'Applies to every call type.' : item.stages.length ? `Used when the lead is at: ${item.stages.join(', ')}.` : ''} {item.retired ? ' This call type is no longer used.' : ''}
          </p>
        </div>
        <span className="rounded-full border px-3 py-1 text-xs font-semibold">{status}</span>
      </div>

      {!isShared && (
        <section className="space-y-4 rounded-xl border p-4">
          <h4 className="font-semibold">Opening</h4>
          <TextSetting label="Opening line" max={300} rows={2} value={form.opening} fallback={defaults.opening} problem={problemFor('opening')}
            hint="Must say Tinara is an AI assistant and name BMS Pro Trade. Use {ask} for 'May I speak with …?' and {callbackPhrase} for ', calling you back'. Or use {contactName}, but not both." onChange={(value) => set('opening', value)} />
          <TextSetting label="Opening for a contact Tinara has spoken to before" max={300} rows={2} value={form.openingReturning} fallback="Same as the opening above" problem={problemFor('openingReturning')}
            onChange={(value) => set('openingReturning', value)} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.askForContact} onChange={(event) => set('askForContact', event.target.checked)} />
            Ask for the contact by name ("May I speak with …?")
          </label>
          {!form.askForContact && <p className="rounded-lg border border-amber-500/50 p-2 text-xs">Whoever answers may not be the contact. Tinara must reveal nothing about the lead until the contact is confirmed.</p>}
        </section>
      )}

      {!isShared && (
        <section className="space-y-4 rounded-xl border p-4">
          <h4 className="font-semibold">Behaviour</h4>
          <TextSetting label="What Tinara does on this call" max={1500} rows={4} value={form.behaviourText} fallback={defaults.behaviour[item.key]} problem={problemFor('behaviourText')}
            onChange={(value) => set('behaviourText', value)} />
          <div className="space-y-1">
            <label className="text-sm font-medium">Offer the demo on this call type</label>
            <select className={fieldClass} value={form.offerDemo} onChange={(event) => set('offerDemo', event.target.value as Form['offerDemo'])}>
              <option value="default">Default ({item.key === 'demo_followup' ? 'off: they have already seen it' : 'on'})</option>
              <option value="on">Always offer</option>
              <option value="off">Never offer</option>
            </select>
          </div>
        </section>
      )}

      {isShared && (
        <section className="space-y-4 rounded-xl border p-4">
          <h4 className="font-semibold">Call flow (every call type)</h4>
          <TextSetting label="Style: direct" max={1500} value={form.styleDirectText} fallback={defaults.style.direct} problem={problemFor('styleDirectText')} onChange={(value) => set('styleDirectText', value)} />
          <TextSetting label="Style: consultative" max={1500} value={form.styleConsultativeText} fallback={defaults.style.consultative} problem={problemFor('styleConsultativeText')} onChange={(value) => set('styleConsultativeText', value)} />
          <TextSetting label="Offering the demo" max={1500} rows={4} value={form.demoOfferText} fallback={defaults.demoOffer} problem={problemFor('demoOfferText')} onChange={(value) => set('demoOfferText', value)} />
          <TextSetting label="Call order: a new contact" max={1500} rows={4} value={form.structureText} fallback={defaults.structure} problem={problemFor('structureText')} onChange={(value) => set('structureText', value)} />
          <TextSetting label="Call order: a contact Tinara has spoken to before" max={1500} rows={4} value={form.structureReturningText} fallback={defaults.structureReturning} problem={problemFor('structureReturningText')} onChange={(value) => set('structureReturningText', value)} />
        </section>
      )}

      <section className="space-y-2 rounded-xl border p-4">
        <TextSetting label={isShared ? 'Shared tone (team notes)' : 'Extra notes for this call type'} max={isShared ? 800 : 1500} rows={3} value={form.behaviourNotes} problem={problemFor('behaviourNotes')}
          hint="Added last and treated as lower priority than every rule. They can never override a rule." onChange={(value) => set('behaviourNotes', value)} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.useCustom} onChange={(event) => set('useCustom', event.target.checked)} />
          Use this customisation (untick to go back to the defaults without losing your text)
        </label>
      </section>

      {preview && (
        <section className="space-y-2 rounded-xl border bg-muted/30 p-4 text-sm">
          <h4 className="font-semibold">Preview</h4>
          {preview.openings && (
            <div className="space-y-1">
              <p><span className="text-muted-foreground">Tinara says: </span>“{preview.openings.newContact}”</p>
              {preview.openings.returningContact !== preview.openings.newContact && <p><span className="text-muted-foreground">To a returning contact: </span>“{preview.openings.returningContact}”</p>}
              {preview.openings.callbackExample && <p><span className="text-muted-foreground">On a call back: </span>“{preview.openings.callbackExample}”</p>}
            </div>
          )}
          {preview.behaviour && <p><span className="text-muted-foreground">Behaviour ({preview.behaviour.source === 'custom' ? 'customised' : 'default'}): </span>{preview.behaviour.text}</p>}
          {preview.problems.map((problem) => <p key={`${problem.field}-${problem.code}`} className="text-destructive">{problem.message}</p>)}
          {preview.warnings.map((warning) => <p key={`${warning.field}-${warning.code}`} className="text-amber-600">{warning.message}</p>)}
        </section>
      )}

      <section className="space-y-2 rounded-xl border p-4">
        <label className="text-sm font-medium">Why are you changing this?</label>
        <input className={fieldClass} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Shown in the history, for example: friendlier opening" />
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass} disabled={busy || !dirty || blocking || !reason.trim()} onClick={saveDraft}><Save className="h-4 w-4" />Save draft</button>
          <button type="button" className={primaryClass} disabled={busy || dirty || !item.draft || blocking} onClick={publish}><Send className="h-4 w-4" />Publish</button>
          <button type="button" className={buttonClass} disabled={busy || !item.draft} onClick={discard}><Trash2 className="h-4 w-4" />Discard draft</button>
        </div>
        <p className="text-xs text-muted-foreground">Save a draft first, then publish it. Published scripts apply to calls dialled from then on, and a call keeps the version it started with.{' '}
          {dirty ? 'You have unsaved changes.' : ''}</p>
        {notice && <p role="status" className="text-sm text-green-600">{notice}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </section>

      {item.archived.length > 0 && (
        <section className="space-y-2 rounded-xl border p-4">
          <h4 className="font-semibold">Earlier versions</h4>
          <ul className="space-y-1 text-sm">
            {item.archived.map((version) => (
              <li key={version.version} className="flex flex-wrap items-center justify-between gap-2">
                <span>v{version.version}: {version.changeReason || 'no reason given'} <span className="text-xs text-muted-foreground">({new Date(version.updatedAt).toLocaleString()})</span></span>
                <button type="button" className={buttonClass} disabled={busy} onClick={() => restore(version.version)}><Undo2 className="h-4 w-4" />Publish this version again</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
