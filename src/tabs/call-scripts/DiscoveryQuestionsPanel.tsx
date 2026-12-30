import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RotateCcw, Save, Send, Trash2, Undo2 } from 'lucide-react';
import {
  DiscoveryConfigError, discardDiscoveryDraft, fetchDiscoveryConfigs, previewDiscoveryConfig, publishDiscoveryConfig,
  rollbackDiscoveryConfig, saveDiscoveryDraft,
  type DiscoveryConfig, type DiscoveryConfigInput, type DiscoveryPreview,
} from '@/services/salesDiscoveryApi';

const fieldClass = 'w-full rounded-lg border bg-background px-3 py-2 text-sm';
const buttonClass = 'inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50';
const primaryClass = `${buttonClass} bg-primary font-semibold text-primary-foreground`;

const emptyConfig = (campaign = ''): DiscoveryConfigInput => ({
  profile_id: '', fact_set_id: '', policy_version: 'DISCOVERY-V1', campaign,
  policy: {
    permission_prompt: '', max_questions: 3, answer_customer_question_first: true,
    stop_if_busy: true, stop_if_driving: true, stop_if_declined: true,
  },
  questions: [],
});

const sampleConfig = (): DiscoveryConfigInput => ({
  profile_id: 'sample_trade_profile', fact_set_id: 'sample_trade_facts', policy_version: 'DISCOVERY-V1', campaign: 'sample_trade_pilot',
  policy: {
    permission_prompt: 'Would you be open to answering a few quick questions about how you handle customer calls?',
    max_questions: 3, answer_customer_question_first: true,
    stop_if_busy: true, stop_if_driving: true, stop_if_declined: true,
  },
  questions: [{ need_id: 'need_missed_calls', prompt: 'How do missed customer calls affect your workday?', approved_demo_id: 'missed_calls' }],
});

const toInput = (row: DiscoveryConfig): DiscoveryConfigInput => ({
  profile_id: row.profile_id, fact_set_id: row.fact_set_id, policy_version: row.policy_version,
  campaign: row.campaign, policy: row.policy, questions: row.questions,
});

function localProblems(value: DiscoveryConfigInput, availableDemoIds: string[]): string[] {
  const problems: string[] = [];
  if (!/^[A-Za-z0-9_-]{2,80}$/.test(value.profile_id)) problems.push('Add a profile ID using letters, numbers, hyphens or underscores.');
  if (!/^[A-Za-z0-9_-]{2,80}$/.test(value.fact_set_id)) problems.push('Add a fact set ID using letters, numbers, hyphens or underscores.');
  if (!/^DISCOVERY-V[1-9][0-9]*$/.test(value.policy_version)) problems.push('Use a policy version such as DISCOVERY-V1.');
  if (!/^[A-Za-z0-9_-]{2,80}$/.test(value.campaign)) problems.push('Add a campaign ID using letters, numbers, hyphens or underscores.');
  if (value.policy.permission_prompt.trim().length < 8 || value.policy.permission_prompt.length > 300) problems.push('The permission prompt must be 8–300 characters.');
  if (value.questions.length < 1 || value.questions.length > 10) problems.push('Add between 1 and 10 questions.');
  const ids = new Set<string>();
  for (const [index, question] of value.questions.entries()) {
    if (!/^need_[a-z0-9_-]{1,75}$/.test(question.need_id)) problems.push(`Question ${index + 1}: use the lead evidence format, such as need_missed_calls.`);
    if (ids.has(question.need_id)) problems.push(`Question ${index + 1}: each need ID must be unique.`);
    ids.add(question.need_id);
    if (question.prompt.trim().length < 5 || question.prompt.length > 300) problems.push(`Question ${index + 1}: the prompt must be 5–300 characters.`);
    if (!question.approved_demo_id) problems.push(`Question ${index + 1}: choose one approved demo route.`);
    else if (!availableDemoIds.includes(question.approved_demo_id)) problems.push(`Question ${index + 1}: ${question.approved_demo_id} is not in the server’s verified demo routes.`);
  }
  if (!availableDemoIds.length) problems.push('No verified demo routes are configured on the server yet.');
  return problems;
}

export function DiscoveryQuestionsPanel() {
  const [overview, setOverview] = useState<{ campaigns: string[]; configs: DiscoveryConfig[]; available_demo_ids: string[] } | null>(null);
  const [form, setForm] = useState<DiscoveryConfigInput>(emptyConfig());
  const [changeReason, setChangeReason] = useState('');
  const [preview, setPreview] = useState<DiscoveryPreview | null>(null);
  const [previewError, setPreviewError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const data = await fetchDiscoveryConfigs();
    setOverview(data);
    return data;
  }, []);

  useEffect(() => {
    let active = true;
    fetchDiscoveryConfigs().then((data) => {
      if (!active) return;
      setOverview(data);
      const first = data.configs.find((row) => row.state === 'draft') ?? data.configs.find((row) => row.state === 'published');
      setForm(first ? toInput(first) : emptyConfig());
    }).catch((err) => {
      if (active) setError(err instanceof Error ? err.message : 'Could not load discovery settings.');
    });
    return () => { active = false; };
  }, []);

  const campaignRows = useMemo(() => overview?.configs.filter((row) => row.campaign === form.campaign) ?? [], [form.campaign, overview]);
  const draft = campaignRows.find((row) => row.state === 'draft') ?? null;
  const published = campaignRows.find((row) => row.state === 'published') ?? null;
  const archived = campaignRows.filter((row) => row.state === 'archived').sort((a, b) => b.version - a.version);
  const base = draft ?? published;
  const dirty = JSON.stringify(form) !== JSON.stringify(base ? toInput(base) : emptyConfig(form.campaign));
  const problems = useMemo(() => localProblems(form, overview?.available_demo_ids ?? []), [form, overview?.available_demo_ids]);
  const setPolicy = <K extends keyof DiscoveryConfigInput['policy']>(key: K, value: DiscoveryConfigInput['policy'][K]) =>
    setForm((current) => ({ ...current, policy: { ...current.policy, [key]: value } }));
  const setQuestion = (index: number, field: 'need_id' | 'prompt' | 'approved_demo_id', value: string) =>
    setForm((current) => ({ ...current, questions: current.questions.map((question, i) => i === index ? { ...question, [field]: field === 'approved_demo_id' ? value || null : value } : question) }));

  useEffect(() => {
    let active = true;
    if (problems.length) { setPreview(null); setPreviewError(''); return; }
    const timer = window.setTimeout(() => {
      previewDiscoveryConfig(form).then((result) => { if (active) { setPreview(result); setPreviewError(''); } })
        .catch((err) => { if (active) { setPreview(null); setPreviewError(err instanceof Error ? err.message : 'Could not preview this configuration.'); } });
    }, 350);
    return () => { active = false; window.clearTimeout(timer); };
  }, [form, problems]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError(''); setNotice('');
    try { await action(); }
    catch (err) {
      setError(err instanceof DiscoveryConfigError && err.code === 'DISCOVERY_VERSION_CONFLICT'
        ? 'Someone else changed this draft. Reload the page before saving.'
        : err instanceof Error ? err.message : 'Something went wrong.');
    } finally { setBusy(false); }
  };

  const save = () => run(async () => {
    const result = await saveDiscoveryDraft(form, changeReason.trim(), draft && draft.campaign === form.campaign ? draft.updated_at : null);
    setForm(toInput(result.draft)); setChangeReason('');
    await load();
    setNotice(`Draft v${result.draft.version} saved. It is not used on calls.`);
  });
  const publish = () => run(async () => {
    const result = await publishDiscoveryConfig(form.campaign);
    setForm(toInput(result.published));
    await load();
    setNotice(`Discovery configuration v${result.published.version} published and versioned. It is not connected to live calls yet.`);
  });
  const discard = () => run(async () => {
    await discardDiscoveryDraft(form.campaign);
    const data = await load();
    const current = data.configs.find((row) => row.campaign === form.campaign && row.state === 'published');
    setForm(current ? toInput(current) : emptyConfig(form.campaign));
    setNotice('Draft discarded.');
  });
  const restore = (version: number) => run(async () => {
    const result = await rollbackDiscoveryConfig(form.campaign, version);
    setForm(toInput(result.published));
    await load();
    setNotice(`Published discovery version ${version} again.`);
  });

  if (error && !overview) return <div className="space-y-2"><p role="alert" className="text-sm text-destructive">{error}</p><button type="button" className={buttonClass} onClick={() => { setError(''); void load().catch((err) => setError(err instanceof Error ? err.message : 'Could not load discovery settings.')); }}>Try again</button></div>;
  if (!overview) return <p className="text-sm text-muted-foreground">Loading discovery settings…</p>;

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-amber-500/50 p-3 text-sm">
        <p className="font-semibold">Versioned discovery settings</p>
        <p className="mt-1 text-muted-foreground">This editor saves and publishes a discovery configuration. Live calls will not use it until G03-A connects the approved policy to the voice agent. Use sample information while preparing the editor.</p>
      </div>

      {overview.campaigns.length > 0 && <label className="block max-w-md space-y-1 text-sm font-medium">Open a saved campaign
        <select className={fieldClass} value={overview.campaigns.includes(form.campaign) ? form.campaign : ''} disabled={busy} onChange={(event) => {
          const campaign = event.target.value;
          const row = overview.configs.find((item) => item.campaign === campaign && item.state === 'draft') ?? overview.configs.find((item) => item.campaign === campaign && item.state === 'published');
          setForm(row ? toInput(row) : emptyConfig(campaign)); setChangeReason(''); setError(''); setNotice('');
        }}><option value="" disabled>Select a campaign</option>{overview.campaigns.map((campaign) => <option key={campaign} value={campaign}>{campaign}</option>)}</select>
      </label>}

      {!base && <div className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm">
        <span className="text-muted-foreground">No saved discovery config for this campaign.</span>
        <button type="button" className={buttonClass} disabled={busy} onClick={() => { setForm(sampleConfig()); setChangeReason('Sample setup — replace before publishing'); setNotice('Loaded an unsaved sample configuration. It contains no customer data.'); }}>Load sample configuration</button>
      </div>}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-medium">Profile ID<input className={fieldClass} maxLength={80} value={form.profile_id} disabled={busy} placeholder="Example: trade_sales_v1" onChange={(event) => setForm({ ...form, profile_id: event.target.value })} /></label>
        <label className="space-y-1 text-sm font-medium">Fact set ID<input className={fieldClass} maxLength={80} value={form.fact_set_id} disabled={busy} placeholder="Example: trade_core_facts" onChange={(event) => setForm({ ...form, fact_set_id: event.target.value })} /></label>
        <label className="space-y-1 text-sm font-medium">Policy version<input className={fieldClass} maxLength={30} value={form.policy_version} disabled={busy} onChange={(event) => setForm({ ...form, policy_version: event.target.value })} /></label>
        <label className="space-y-1 text-sm font-medium">Campaign ID<input className={fieldClass} maxLength={80} value={form.campaign} disabled={busy} placeholder="Example: trade_pilot" onChange={(event) => setForm({ ...form, campaign: event.target.value })} /></label>
      </div>

      <section className="space-y-4 rounded-xl border p-4">
        <div><h4 className="font-semibold">Discovery policy</h4><p className="mt-1 text-xs text-muted-foreground">The editor keeps the question cap at three or fewer. The voice agent must enforce this policy when G03-A is connected.</p></div>
        <label className="block space-y-1 text-sm font-medium">Permission question<textarea className={fieldClass} rows={2} maxLength={300} value={form.policy.permission_prompt} disabled={busy} placeholder="Would you be open to answering a few quick questions?" onChange={(event) => setPolicy('permission_prompt', event.target.value)} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-medium">Maximum questions<select className={fieldClass} value={form.policy.max_questions} disabled={busy} onChange={(event) => setPolicy('max_questions', Number(event.target.value))}><option value={1}>1 question</option><option value={2}>2 questions</option><option value={3}>3 questions</option></select></label>
        </div>
        <div className="rounded-lg border bg-muted/30 p-3 text-sm"><p className="font-medium">Fixed safety behavior</p><ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground"><li>Answer the prospect’s question before asking discovery questions.</li><li>Stop if the prospect is busy, driving, or declines.</li></ul><p className="mt-2 text-xs text-muted-foreground">These protections cannot be disabled in this editor.</p></div>
      </section>

      <section className="space-y-4 rounded-xl border p-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="font-semibold">Question bank</h4><p className="mt-1 text-xs text-muted-foreground">Each need ID is a stable key for the confirmed need saved by the voice agent. Add only questions staff have approved.</p></div>
          <button type="button" className={buttonClass} disabled={busy || form.questions.length >= 10} onClick={() => setForm({ ...form, questions: [...form.questions, { need_id: '', prompt: '', approved_demo_id: null }] })}><Plus className="h-4 w-4" />Add question</button>
        </div>
        {form.questions.map((question, index) => <article key={index} className="space-y-3 rounded-lg border p-3">
          <div className="flex items-center justify-between gap-2"><h5 className="text-sm font-semibold">Question {index + 1}</h5><button type="button" className={buttonClass} aria-label={`Remove question ${index + 1}`} disabled={busy || form.questions.length <= 1} onClick={() => setForm({ ...form, questions: form.questions.filter((_, i) => i !== index) })}><Trash2 className="h-4 w-4" />Remove</button></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium">Need ID<input className={fieldClass} maxLength={80} value={question.need_id} disabled={busy} placeholder="need_missed_calls" onChange={(event) => setQuestion(index, 'need_id', event.target.value)} /><span className="block text-xs font-normal text-muted-foreground">Use the same stable ID as confirmed lead evidence, for example need_missed_calls.</span></label>
            <label className="space-y-1 text-sm font-medium">Approved demo route<select className={fieldClass} value={question.approved_demo_id ?? ''} disabled={busy || overview.available_demo_ids.length === 0} onChange={(event) => setQuestion(index, 'approved_demo_id', event.target.value)}><option value="">Choose an approved route</option>{overview.available_demo_ids.map((route) => <option key={route} value={route}>{route}</option>)}</select><span className="block text-xs font-normal text-muted-foreground">Only routes verified by the server can be selected.</span></label>
          </div>
          <label className="block space-y-1 text-sm font-medium">Question<textarea className={fieldClass} rows={2} maxLength={300} value={question.prompt} disabled={busy} placeholder="What is the main challenge with customer calls?" onChange={(event) => setQuestion(index, 'prompt', event.target.value)} /></label>
        </article>)}
      </section>

      <section className="space-y-2 rounded-xl border bg-muted/30 p-4 text-sm">
        <h4 className="font-semibold">Preview</h4>
        {problems.length > 0 ? <ul className="list-disc space-y-1 pl-5 text-destructive">{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>
          : preview ? <>
            <p>Permission prompt: “{preview.preview.permission_prompt}”</p>
            <p>{preview.preview.answer_customer_question_first ? 'Answer the prospect’s question first. ' : ''}Ask at most {preview.preview.maximum_questions} question(s). Stop when: {preview.preview.stop_when.join(', ') || 'no stop conditions selected'}.</p>
            <ol className="list-decimal space-y-1 pl-5">{preview.preview.question_bank.map((question) => <li key={question.need_id}><strong>{question.need_id}</strong>: “{question.prompt}”{question.approved_demo_id ? ` → demo ${question.approved_demo_id}` : ''}</li>)}</ol>
            <p className="break-all font-mono text-xs text-muted-foreground">Publish metadata: profile_id={preview.publishedConfig.profile_id || 'not set'} · fact_set_id={preview.publishedConfig.fact_set_id || 'not set'} · policy_version={preview.publishedConfig.policy_version} · campaign={preview.publishedConfig.campaign || 'not set'}. The numeric version is assigned when the draft is saved.</p>
          </> : <p className="text-destructive">{previewError || 'Complete the fields to preview this configuration.'}</p>}
      </section>

      {published && <section className="space-y-2 rounded-xl border p-4"><h4 className="font-semibold">Published config v{published.version}</h4><p className="font-mono text-xs break-all">{JSON.stringify({ profile_id: published.profile_id, fact_set_id: published.fact_set_id, policy_version: published.policy_version, campaign: published.campaign, version: published.version })}</p></section>}

      <section className="space-y-3 rounded-xl border p-4">
        <label className="block space-y-1 text-sm font-medium">Why are you changing this?<input className={fieldClass} maxLength={300} value={changeReason} disabled={busy} onChange={(event) => setChangeReason(event.target.value)} placeholder="For example: pilot question wording reviewed" /></label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass} disabled={busy || !dirty || problems.length > 0 || changeReason.trim().length < 3} onClick={() => void save()}><Save className="h-4 w-4" />Save draft</button>
          <button type="button" className={primaryClass} disabled={busy || dirty || !draft || problems.length > 0} onClick={() => void publish()}><Send className="h-4 w-4" />Publish version</button>
          <button type="button" className={buttonClass} disabled={busy || !draft} onClick={() => void discard()}><Trash2 className="h-4 w-4" />Discard draft</button>
        </div>
        <p className="text-xs text-muted-foreground">A draft does not affect calls. Publishing assigns an exact version and archives the earlier published version for rollback. Live voice behavior remains on its current rules until the G03-A integration and approval are complete.</p>
        {notice && <p role="status" className="text-sm text-green-600">{notice}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </section>

      {archived.length > 0 && <section className="space-y-2 rounded-xl border p-4"><h4 className="font-semibold">Earlier published versions</h4><ul className="space-y-2 text-sm">{archived.map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2"><span>v{row.version}: {row.change_reason} <span className="text-xs text-muted-foreground">({new Date(row.updated_at).toLocaleString()})</span></span><button type="button" className={buttonClass} disabled={busy} onClick={() => void restore(row.version)}><Undo2 className="h-4 w-4" />Publish this version again</button></li>)}</ul></section>}
      {base && <p className="text-xs text-muted-foreground">Current campaign status: {draft ? `Draft v${draft.version}` : published ? `Published v${published.version}` : 'No saved version'}{base.updated_at ? ` · Updated ${new Date(base.updated_at).toLocaleString()}` : ''}</p>}
    </div>
  );
}
