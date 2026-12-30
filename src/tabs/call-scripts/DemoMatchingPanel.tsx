import { useCallback, useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { fetchDiscoveryConfigs, type DiscoveryConfig } from '@/services/salesDiscoveryApi';

const fieldClass = 'w-full max-w-md rounded-lg border bg-background px-3 py-2 text-sm';
const buttonClass = 'rounded-lg border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50';
const DEMO_LABELS: Record<string, string> = {
  missed_calls: 'Catch a missed enquiry', inbox_overload: 'Polish a rough reply', quote_writing: 'Turn site notes into a quote',
  stale_quotes: 'Follow up a quiet quote', overdue_payments: 'Chase an overdue invoice', rescheduling: 'Move a job without a clash',
  existing_receptionist: 'Catch the second call', existing_software: 'Catch a missed enquiry', cost: 'Cost discussion', busy_send_info: 'Send information later',
};

const SAMPLE_NEEDS = [
  { key: 'confirmed', label: 'Sample confirmed need', need_id: 'need_missed_calls', status: 'CONFIRMED' as const, pain: 'I miss customer calls while I am working on jobs.' },
  { key: 'inferred', label: 'Same sample need marked inferred', need_id: 'need_missed_calls', status: 'INFERRED' as const, pain: 'The prospect might miss customer calls while working.' },
];

type SampleEvents = { chosen: boolean; visited: boolean; completed: boolean; booked: boolean };
const emptyEvents = (): SampleEvents => ({ chosen: false, visited: false, completed: false, booked: false });

function matchedDemo(need: typeof SAMPLE_NEEDS[number], config: DiscoveryConfig | null, available: string[]): string | null {
  if (!config || need.status !== 'CONFIRMED') return null;
  const matches = config.questions.filter((question) => question.need_id === need.need_id && available.includes(question.approved_demo_id ?? ''));
  return matches.length === 1 ? matches[0].approved_demo_id : null;
}

export function DemoMatchingPanel() {
  const [configs, setConfigs] = useState<DiscoveryConfig[]>([]);
  const [available, setAvailable] = useState<string[]>([]);
  const [campaign, setCampaign] = useState('');
  const [sampleKey, setSampleKey] = useState('confirmed');
  const [events, setEvents] = useState<SampleEvents>(emptyEvents);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const result = await fetchDiscoveryConfigs();
      setConfigs(result.configs); setAvailable(result.available_demo_ids);
      const published = result.configs.find((row) => row.state === 'published');
      setCampaign((current) => current || published?.campaign || '');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load the published discovery config.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const published = useMemo(() => configs.find((row) => row.campaign === campaign && row.state === 'published') ?? null, [campaign, configs]);
  const sampleNeed = SAMPLE_NEEDS.find((need) => need.key === sampleKey) ?? SAMPLE_NEEDS[0];
  const demoId = matchedDemo(sampleNeed, published, available);

  const update = (key: keyof SampleEvents) => setEvents((current) => ({ ...current, [key]: true }));
  const states: { key: keyof SampleEvents; label: string; detail: string }[] = [
    { key: 'chosen', label: 'Chosen', detail: 'The confirmed need matched exactly one approved demo.' },
    { key: 'visited', label: 'Visited', detail: 'The sample prospect opened the demo link.' },
    { key: 'completed', label: 'Completed', detail: 'The sample prospect finished the demo task.' },
    { key: 'booked', label: 'Booked', detail: 'A live demo time was confirmed separately.' },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-amber-500/50 p-3 text-sm"><p className="font-semibold">Sample preview only</p><p className="mt-1 text-muted-foreground">This screen uses invented need details and changes nothing in a lead, calendar, or demo event record.</p></div>
      {error ? <div className="space-y-2"><p role="alert" className="text-sm text-destructive">{error}</p><button type="button" className={buttonClass} onClick={() => void load()}>Try again</button></div> : null}
      {loading ? <p role="status" className="text-sm text-muted-foreground">Loading published discovery configuration…</p> : null}
      {!loading && !error && <>
        {configs.filter((row) => row.state === 'published').length > 0 && <label className="block space-y-1 text-sm font-medium">Published campaign<select className={fieldClass} value={campaign} onChange={(event) => { setCampaign(event.target.value); setEvents(emptyEvents()); }}>{[...new Set(configs.filter((row) => row.state === 'published').map((row) => row.campaign))].map((name) => <option key={name} value={name}>{name}</option>)}</select></label>}
        <label className="block space-y-1 text-sm font-medium">Test need<select className={fieldClass} value={sampleKey} onChange={(event) => { setSampleKey(event.target.value); setEvents(emptyEvents()); }}>{SAMPLE_NEEDS.map((need) => <option key={need.key} value={need.key}>{need.label}</option>)}</select></label>
        <div className="rounded-lg border p-3 text-sm"><p><span className="font-semibold">{sampleNeed.status}</span> · {sampleNeed.need_id}</p><p className="mt-1 text-muted-foreground">{sampleNeed.pain}</p></div>
        {!published ? <p className="rounded-lg border p-3 text-sm text-muted-foreground">There is no published discovery config for this campaign. Publish a sample config in Discovery questions first.</p>
          : demoId ? <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3 text-sm"><p className="font-semibold">Matched one approved demo</p><p className="mt-1">{DEMO_LABELS[demoId] ?? demoId} <span className="font-mono text-xs text-muted-foreground">({demoId})</span></p><p className="mt-1 text-xs text-muted-foreground">The match requires CONFIRMED evidence, the same stable need ID, and a server-verified demo route.</p></div>
            : <p className="rounded-lg border border-amber-500/40 p-3 text-sm">No demo selected. The need must be confirmed and have exactly one matching approved route.</p>}

        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass} disabled={!demoId || events.chosen} onClick={() => update('chosen')}>Simulate chosen</button>
          <button type="button" className={buttonClass} disabled={!events.chosen || events.visited} onClick={() => update('visited')}>Simulate link opened</button>
          <button type="button" className={buttonClass} disabled={!events.visited || events.completed} onClick={() => update('completed')}>Simulate completed</button>
          <button type="button" className={buttonClass} disabled={!events.chosen || events.booked} onClick={() => update('booked')}>Simulate booked</button>
          <button type="button" className={buttonClass} onClick={() => setEvents(emptyEvents())}><RotateCcw className="mr-1 inline h-3.5 w-3.5" />Reset sample</button>
        </div>

        <ol className="grid gap-2 sm:grid-cols-2" aria-label="Separate sample demo outcomes">
          {states.map((item) => <li key={item.key} className={`rounded-lg border p-3 ${events[item.key] ? 'border-emerald-500/40 bg-emerald-500/5' : ''}`}><p className="text-sm font-semibold">{item.label}: {events[item.key] ? 'Recorded in this sample' : 'Not recorded'}</p><p className="mt-1 text-xs text-muted-foreground">{item.detail}</p></li>)}
        </ol>
        <p className="text-xs text-muted-foreground">The controls above are an in-memory sample walkthrough. Existing production flows report link opens, session starts, completed tasks, and confirmed bookings separately.</p>
      </>}
    </div>
  );
}
