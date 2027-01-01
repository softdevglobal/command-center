import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, History, Plus, Save, Trash2 } from 'lucide-react';
import {
  deleteSophieBusinessKnowledge, fetchSophieBusinessKnowledge, fetchSophieKnowledgeVersions, restoreSophieKnowledgeVersion, saveSophieBusinessKnowledge,
  type SophieBusinessKnowledge, type SophieBusinessKnowledgeInput, type SophieKnowledgeVersion, type SophieSaveResult,
} from '@/services/sophieMailApi';
import { SophieGapsPanel, SophiePlanFactsPanel, SophieTestSearchPanel } from '@/tabs/SophieKnowledgeTools';
import { CallScriptsPanel } from '@/tabs/call-scripts/CallScriptsPanel';

type Section = 'information' | 'test' | 'gaps' | 'prices' | 'scripts';
const sections: { id: Section; label: string }[] = [
  { id: 'information', label: 'Information' }, { id: 'test', label: 'Test search' }, { id: 'gaps', label: 'Unanswered questions' }, { id: 'prices', label: 'Plan prices' }, { id: 'scripts', label: 'Call scripts' },
];

export function SophieBusinessKnowledgePanel() {
  const [section, setSection] = useState<Section>('information');
  return (
    <div className="space-y-4">
      <div role="tablist" className="flex flex-wrap gap-2">
        {sections.map((item) => <button key={item.id} type="button" role="tab" aria-selected={section === item.id} onClick={() => setSection(item.id)}
          className={`rounded-lg border px-3 py-2 text-sm ${section === item.id ? 'bg-primary font-semibold text-primary-foreground' : ''}`}>{item.label}</button>)}
      </div>
      {section === 'information' && <SophieInformationEditor />}
      {section === 'test' && <SophieTestSearchPanel />}
      {section === 'gaps' && <SophieGapsPanel />}
      {section === 'prices' && <SophiePlanFactsPanel />}
      {section === 'scripts' && <CallScriptsPanel />}
    </div>
  );
}

type Draft = Partial<Pick<SophieBusinessKnowledgeInput, 'scope' | 'product'>>;
const isBmsPros = (row: SophieBusinessKnowledge) => row.scope === 'bms_pros';
// What each part of the list holds. "Common" is guidance that applies to every product.
const groups: { id: string; label: string; hint: string; draft: Draft; match: (row: SophieBusinessKnowledge) => boolean }[] = [
  { id: 'all', label: 'Common instructions', hint: 'Applies to every product', draft: { scope: 'bms_pros', product: 'all' }, match: (row) => isBmsPros(row) && row.product === 'all' },
  { id: 'trade', label: 'Trade information', hint: 'BMS Pro Trade only', draft: { scope: 'bms_pros', product: 'trade' }, match: (row) => isBmsPros(row) && row.product === 'trade' },
  { id: 'black', label: 'Black information', hint: 'BMS Pro Black only', draft: { scope: 'bms_pros', product: 'black' }, match: (row) => isBmsPros(row) && row.product === 'black' },
  { id: 'pink', label: 'Pink information', hint: 'BMS Pro Pink only', draft: { scope: 'bms_pros', product: 'pink' }, match: (row) => isBmsPros(row) && row.product === 'pink' },
  { id: 'business', label: 'Individual businesses', hint: 'Answers for one named business', draft: { scope: 'business', product: 'all' }, match: (row) => !isBmsPros(row) },
];
const emptyEntry = (): SophieBusinessKnowledgeInput => ({ scope: 'bms_pros', product: 'all', businessName: '', title: '', content: '', source: '', owner: '', expiresAt: null, published: false });
const fieldClass = 'w-full rounded-lg border bg-background px-3 py-2 text-sm';

function SophieInformationEditor() {
  const [versions, setVersions] = useState<SophieKnowledgeVersion[] | null>(null);
  const [entries, setEntries] = useState<SophieBusinessKnowledge[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<SophieBusinessKnowledgeInput>(emptyEntry);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    fetchSophieBusinessKnowledge().then((rows) => { if (active) setEntries(rows); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : 'Could not load business information.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const [groupId, setGroupId] = useState('trade');
  const [editorOpen, setEditorOpen] = useState(false);
  const group = groups.find((item) => item.id === groupId) ?? groups[0];
  const groupRows = entries.filter(group.match);
  const groupOf = (row: SophieBusinessKnowledge) => (groups.find((item) => item.match(row)) ?? groups[0]).id;

  const startNew = (draft: Draft) => {
    setEditorOpen(true);
    setEditingId(null); setForm({ ...emptyEntry(), ...draft }); setVersions(null); setError(''); setNotice('');
  };

  const edit = (row: SophieBusinessKnowledge) => {
    setEditorOpen(true); setGroupId(groupOf(row));
    setEditingId(row.id);
    setForm({ scope: row.scope, product: row.product, businessName: row.business_name, title: row.title, content: row.content, source: row.fact_source, owner: row.fact_owner, expiresAt: row.fact_expires_at, published: row.published });
    setError(''); setNotice(''); setVersions(null);
  };

  const afterSave = (result: SophieSaveResult, base: string) => {
    const row = result.data;
    setEntries((previous) => [row, ...previous.filter((entry) => entry.id !== row.id)]);
    setEditingId(row.id);
    setVersions(null);
    const extras = [result.warning, result.historyWarning,
      result.similar?.length ? `This looks very similar to: ${result.similar.map((item) => item.title).join(', ')}. Consider merging them so Sophie has one answer.` : ''].filter(Boolean);
    setNotice([base, ...extras].join(' '));
  };

  const remove = async (row: SophieBusinessKnowledge) => {
    const warning = row.published ? ' It will no longer be used for customer answers or sales calls.' : '';
    if (!window.confirm(`Permanently delete "${row.title}" and its history?${warning}`)) return;
    setSaving(true); setError(''); setNotice('');
    try {
      await deleteSophieBusinessKnowledge(row.id);
      setEntries((previous) => previous.filter((entry) => entry.id !== row.id));
      setEditorOpen(false); setEditingId(null);
      setNotice(`Deleted "${row.title}".`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not delete business information.'); }
    finally { setSaving(false); }
  };
  const editingRow = entries.find((entry) => entry.id === editingId);

  const showVersions = async () => {
    if (!editingId) return;
    setError('');
    try { setVersions(await fetchSophieKnowledgeVersions(editingId)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load the history.'); }
  };

  const restore = async (version: SophieKnowledgeVersion) => {
    if (!editingId || !window.confirm('Restore this earlier version? The current text is kept in the history.')) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await restoreSophieKnowledgeVersion(editingId, version.id);
      afterSave(result, 'Restored the earlier version.');
      setForm((previous) => ({ ...previous, title: result.data.title, content: result.data.content, source: result.data.fact_source, owner: result.data.fact_owner, expiresAt: result.data.fact_expires_at, published: result.data.published }));
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not restore that version.'); }
    finally { setSaving(false); }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await saveSophieBusinessKnowledge(editingId, form);
      afterSave(result, result.data.published ? 'Saved and published. Current knowledge searches and Sales Agent calls can use this entry.' : 'Saved as a draft. It will not be used for customer answers.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save business information.'); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Manage the information used for approved customer answers. Add a source and owner to published BMS Pro Trade information, then choose an expiry date or keep it forever. Expired entries are removed automatically.</p>
      {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
      {!editorOpen && <div className="space-y-4">
        <div role="tablist" aria-label="Information type" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {groups.map((item) => {
            const count = entries.filter(item.match).length;
            return <button key={item.id} type="button" role="tab" aria-selected={item.id === group.id} onClick={() => setGroupId(item.id)}
              className={`rounded-xl border p-3 text-left transition ${item.id === group.id ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'bg-card hover:bg-muted'}`}>
              <span className="flex items-center justify-between gap-2"><span className="text-sm font-semibold">{item.label}</span><span className="rounded-full bg-muted px-2 py-0.5 text-xs">{count}</span></span>
              <span className="mt-1 block text-xs text-muted-foreground">{item.hint}</span>
            </button>;
          })}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{group.label}</h2>
          <button type="button" disabled={saving} onClick={() => startNew(group.draft)} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"><Plus className="h-4 w-4" /> Add to {group.label.toLowerCase()}</button>
        </div>
        {loading && <p className="text-sm text-muted-foreground">Loading information…</p>}
        {!loading && !groupRows.length && <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nothing in {group.label.toLowerCase()} yet. Use the button above to add the first entry.</div>}
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {groupRows.map((row) => <div key={row.id} className="flex flex-col rounded-xl border bg-card hover:border-primary">
          <button type="button" disabled={saving} onClick={() => edit(row)} className="flex flex-1 flex-col p-4 pb-2 text-left">
            <span className="flex items-start justify-between gap-2"><span className="break-words text-sm font-semibold">{row.title}</span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${row.published ? 'bg-emerald-100 text-emerald-800' : 'bg-neutral-100 text-neutral-600'}`}>{row.published ? 'Published' : 'Draft'}</span></span>
            {row.scope === 'business' && <span className="mt-1 text-xs font-medium text-muted-foreground">{row.business_name}</span>}
            <span className="mt-2 line-clamp-3 break-words text-xs text-muted-foreground">{row.content}</span>
            {(row.scope === 'bms_pros' && (row.product === 'all' || row.product === 'trade')) && <span className="mt-3 text-xs text-muted-foreground">Source: {row.fact_source || 'Needs review'} · Owner: {row.fact_owner || 'Needs review'} · {row.fact_expires_at ? `Expires ${row.fact_expires_at}` : 'Keep forever'}</span>}
            {(row.scope !== 'bms_pros' || !['all', 'trade'].includes(row.product)) && row.fact_expires_at && <span className="mt-3 text-xs text-muted-foreground">Expires {row.fact_expires_at}</span>}
            <span className="mt-3 text-xs text-muted-foreground">Updated {new Date(row.updated_at).toLocaleDateString()}</span>
          </button>
          <button type="button" disabled={saving} onClick={() => void remove(row)} aria-label={`Delete ${row.title}`} className="mb-2 mr-2 inline-flex items-center gap-1 self-end rounded-lg px-2 py-1 text-xs text-red-700 hover:bg-red-50 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" /> Delete</button>
          </div>)}
        </div>
      </div>}
      {editorOpen && <div className="rounded-xl border bg-card">
        <div className="border-b p-3"><button type="button" disabled={saving} onClick={() => setEditorOpen(false)} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"><ArrowLeft className="h-4 w-4" /> Back to {group.label.toLowerCase()}</button></div>
        <form onSubmit={(event) => void save(event)} className="space-y-4 p-5">
          <h2 className="text-lg font-semibold">{editingId ? 'Edit business information' : 'New business information'}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium">About<select className={fieldClass} value={form.scope} disabled={saving} onChange={(event) => setForm({ ...form, scope: event.target.value as SophieBusinessKnowledgeInput['scope'], businessName: '' })}><option value="bms_pros">BMS Pros company / products</option><option value="business">An individual business</option></select></label>
            <label className="space-y-1 text-sm font-medium">Product<select className={fieldClass} value={form.product} disabled={saving} onChange={(event) => setForm({ ...form, product: event.target.value as SophieBusinessKnowledgeInput['product'] })}><option value="all">Common (all products)</option><option value="trade">Trade</option><option value="black">Black</option><option value="pink">Pink</option></select></label>
          </div>
          {form.scope === 'business' && <label className="block space-y-1 text-sm font-medium">Full business name<input className={fieldClass} required minLength={3} maxLength={180} value={form.businessName} disabled={saving} onChange={(event) => setForm({ ...form, businessName: event.target.value })} /></label>}
          <label className="block space-y-1 text-sm font-medium">Title<input className={fieldClass} required minLength={3} maxLength={200} value={form.title} disabled={saving} placeholder="For example: Black subscription plans" onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
          <label className="block space-y-1 text-sm font-medium">Approved information<textarea className={fieldClass} required minLength={3} maxLength={12000} rows={12} value={form.content} disabled={saving} placeholder="Enter the accurate details Sophie may share with customers. Include relevant conditions, currency and billing periods for prices." onChange={(event) => setForm({ ...form, content: event.target.value })} /></label>
          {form.scope === 'bms_pros' && (form.product === 'all' || form.product === 'trade') && <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium">Source<input className={fieldClass} required={form.published} maxLength={500} value={form.source} disabled={saving} placeholder="Approved product document or reference" onChange={(event) => setForm({ ...form, source: event.target.value })} /></label>
            <label className="space-y-1 text-sm font-medium">Owner<input className={fieldClass} required={form.published} maxLength={180} value={form.owner} disabled={saving} placeholder="Person or team responsible for keeping it current" onChange={(event) => setForm({ ...form, owner: event.target.value })} /></label>
          </div>}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium">Expiry<select className={fieldClass} value={form.expiresAt ? 'date' : 'forever'} disabled={saving} onChange={(event) => setForm({ ...form, expiresAt: event.target.value === 'date' ? (form.expiresAt || new Date().toISOString().slice(0, 10)) : null })}><option value="forever">Keep forever</option><option value="date">Delete after a date</option></select></label>
            {form.expiresAt && <label className="space-y-1 text-sm font-medium">Delete after<input className={fieldClass} type="date" min={new Date().toISOString().slice(0, 10)} required value={form.expiresAt} disabled={saving} onChange={(event) => setForm({ ...form, expiresAt: event.target.value || null })} /></label>}
          </div>
          {form.expiresAt && <p className="text-xs text-muted-foreground">This entry stays available through {form.expiresAt}; it is then removed from customer-answer searches and automatically deleted.</p>}
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={form.published} disabled={saving} onChange={(event) => setForm({ ...form, published: event.target.checked })} /><span>Publish for customer answers<p className="mt-1 text-xs text-muted-foreground">Published information can be used for answers. Clear this box to keep the entry as a draft or withdraw it.</p></span></label>
          <div className="flex gap-2">
            <button type="submit" disabled={saving || loading} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"><Save className="h-4 w-4" />{saving ? 'Saving…' : 'Save information'}</button>
            {editingId && <button type="button" disabled={saving} onClick={() => void showVersions()} className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm"><History className="h-4 w-4" /> History</button>}
            {editingRow && <button type="button" disabled={saving} onClick={() => void remove(editingRow)} className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm text-red-700"><Trash2 className="h-4 w-4" /> Delete</button>}
          </div>
          {versions && <div className="space-y-2 rounded-lg border p-3">
            <p className="text-sm font-semibold">Earlier versions</p>
            {!versions.length && <p className="text-sm text-muted-foreground">No earlier versions yet. One is kept each time you edit.</p>}
            {versions.map((version) => <div key={version.id} className="flex items-start justify-between gap-3 border-t pt-2 text-sm">
              <div className="min-w-0"><p className="font-medium">{new Date(version.versionUpdatedAt).toLocaleString()} · {version.published ? 'Published' : 'Draft'}</p><p className="line-clamp-2 break-words text-muted-foreground">{version.content}</p></div>
              <button type="button" disabled={saving} onClick={() => void restore(version)} className="shrink-0 rounded-lg border px-3 py-1 text-xs">Restore</button>
            </div>)}
          </div>}
        </form>
      </div>}
    </div>
  );
}
