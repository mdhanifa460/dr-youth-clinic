'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { FieldInput } from '@/app/admin/components/FormControls';
import { COMPETITOR_BRANCHES, OFFER_PLATFORMS, parseCompetitor, todayInIndia, type Competitor } from '@/app/lib/competitors';

const labelClass = 'text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1 block';
const inputClass = 'w-full border border-gray-200 bg-white rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B2560]/20';

function SelectInput({ label, value, onChange, options, placeholder }: {
  label: string; value: string; onChange: (v: string) => void; options: readonly string[]; placeholder: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={labelClass}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
        <option value="">{placeholder}</option>
        {options.map((o) => <option key={o} value={o}>{o.charAt(0).toUpperCase() + o.slice(1)}</option>)}
      </select>
    </div>
  );
}

// Suggests existing treatment names, because prices only compare when names match.
function TreatmentInput({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[] }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={labelClass}>Treatment *</label>
      <input id={id} list={`${id}-list`} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Pick ours to compare prices" className={inputClass} />
      <datalist id={`${id}-list`}>{options.map((o) => <option key={o} value={o} />)}</datalist>
    </div>
  );
}

function RowList({ title, noun, rows, onAdd, onRemove, children }: {
  title: string; noun: string; rows: any[]; onAdd: () => void; onRemove: (i: number) => void; children: (row: any, i: number) => React.ReactNode;
}) {
  return (
    <fieldset className="border-t border-gray-100 pt-5 min-w-0">
      <legend className="sr-only">{title}</legend>
      <div className="flex items-center justify-between mb-3">
        <h4 className="text-sm font-bold text-gray-800">{title}</h4>
        <button type="button" onClick={onAdd} className="inline-flex items-center gap-1 text-xs font-bold text-[#2A6BA8] hover:underline">
          <Plus size={13} aria-hidden="true" /> Add {noun}
        </button>
      </div>
      <div className="space-y-4">
        {rows.map((row, i) => (
          <div key={i} className="bg-gray-50 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold text-gray-600 capitalize">{noun} {i + 1}</p>
              <button type="button" onClick={() => onRemove(i)} aria-label={`Remove ${noun} ${i + 1}`} className="p-1 text-gray-400 hover:text-red-600"><Trash2 size={14} /></button>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">{children(row, i)}</div>
          </div>
        ))}
      </div>
    </fieldset>
  );
}

function initialForm(c: Competitor | null, defaultBranch: string): any {
  return {
    name: c?.name ?? '', branch: c?.branch ?? defaultBranch, area: c?.area ?? '', website: c?.website ?? '',
    googleRating: c?.googleRating ?? '', reviewCount: c?.reviewCount ?? '', notes: c?.notes ?? '',
    prices: c?.prices ?? [], offers: c?.offers ?? [],
  };
}

export default function CompetitorForm({ competitor, defaultBranch, treatments, onClose, onSaved, onConflict }: {
  competitor: Competitor | null; defaultBranch: string; treatments: string[]; onClose: () => void; onSaved: () => void; onConflict: () => void;
}) {
  const [initial] = useState(() => initialForm(competitor, defaultBranch));
  const [form, setFormState] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const titleId = useId();
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    return () => opener?.focus?.();
  }, []);

  const setForm = (change: (f: any) => any) => { setFormState(change); setError(''); };
  const set = (key: string) => (value: any) => setForm((f: any) => ({ ...f, [key]: value }));
  const setRow = (list: 'prices' | 'offers', i: number, key: string) => (value: any) =>
    setForm((f: any) => ({ ...f, [list]: f[list].map((r: any, n: number) => (n === i ? { ...r, [key]: value } : r)) }));
  const addRow = (list: 'prices' | 'offers', row: any) => setForm((f: any) => ({ ...f, [list]: [...f[list], row] }));
  const removeRow = (list: 'prices' | 'offers') => (i: number) =>
    setForm((f: any) => ({ ...f, [list]: f[list].filter((_: any, n: number) => n !== i) }));

  const close = () => {
    if (saving) return;
    if (JSON.stringify(form) !== JSON.stringify(initial) && !confirm('Discard your changes?')) return;
    onClose();
  };

  // Keeps Tab inside the dialog instead of moving to the page behind it.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { close(); return; }
    if (e.key !== 'Tab' || !dialog.current) return;
    const items = Array.from(dialog.current.querySelectorAll<HTMLElement>('*')).filter((el) => el.matches('button:not(:disabled), input, select, textarea'));
    const first = items[0];
    const last = items[items.length - 1];
    const at = document.activeElement;
    if (e.shiftKey && (at === first || at === dialog.current)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseCompetitor(form);
    if (parsed.error) { setError(parsed.error); return; }
    setSaving(true);
    setError('');
    try {
      const res = await fetch(competitor ? `/api/admin/competitors/${competitor._id}` : '/api/admin/competitors', {
        method: competitor ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(competitor ? { ...parsed.data, __v: competitor.__v } : parsed.data),
      });
      const json = await res.json();
      if (res.status === 409) onConflict(); // the list behind gets the newer version
      if (!json.success) throw new Error(json.message);
      onSaved();
    } catch (err: any) {
      setError(err.message || 'Could not save the competitor. Try again.');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 !m-0 flex items-end sm:items-center justify-center sm:p-4 bg-black/50">
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col focus:outline-none">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0">
          <h3 id={titleId} className="font-bold text-gray-800">{competitor ? `Edit ${competitor.name}` : 'Add competitor'}</h3>
          <button type="button" onClick={close} aria-label="Close" className="p-1 text-gray-400 hover:text-gray-600"><X size={18} /></button>
        </div>

        <form onSubmit={save} noValidate className="flex flex-col min-h-0">
          <div className="overflow-y-auto px-5 py-5 space-y-5">
            <p className="text-xs text-gray-500">Leave a box empty if you don&apos;t know the value. It will show as &ldquo;Not available&rdquo;.</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <FieldInput label="Name *" value={form.name} onChange={set('name')} />
              <SelectInput label="Branch *" value={form.branch} onChange={set('branch')} options={COMPETITOR_BRANCHES} placeholder="Select a branch" />
              <FieldInput label="Area" value={form.area} onChange={set('area')} />
              <FieldInput label="Website" type="url" value={form.website} onChange={set('website')} placeholder="https://" />
              <FieldInput label="Google rating" type="number" value={form.googleRating} onChange={set('googleRating')} placeholder="1 to 5" />
              <FieldInput label="Review count" type="number" value={form.reviewCount} onChange={set('reviewCount')} />
              <div className="sm:col-span-2"><FieldInput label="Notes" type="textarea" value={form.notes} onChange={set('notes')} /></div>
            </div>

            <RowList title="Prices" noun="price" rows={form.prices} onRemove={removeRow('prices')}
              onAdd={() => addRow('prices', { treatment: '', sessions: '', priceFrom: '', priceTo: '', sourceUrl: '', dateChecked: todayInIndia() })}>
              {(p, i) => (
                <>
                  <TreatmentInput value={p.treatment} onChange={setRow('prices', i, 'treatment')} options={treatments} />
                  <FieldInput label="Sessions" type="number" value={p.sessions} onChange={setRow('prices', i, 'sessions')} placeholder="Needed to compare prices" />
                  <FieldInput label="Price from (₹) *" type="number" value={p.priceFrom} onChange={setRow('prices', i, 'priceFrom')} />
                  <FieldInput label="Price to (₹)" type="number" value={p.priceTo} onChange={setRow('prices', i, 'priceTo')} placeholder="Same as from, if it's a fixed price" />
                  <FieldInput label="Source link" type="url" value={p.sourceUrl} onChange={setRow('prices', i, 'sourceUrl')} placeholder="https://" />
                  <FieldInput label="Date checked *" type="date" value={p.dateChecked} onChange={setRow('prices', i, 'dateChecked')} />
                </>
              )}
            </RowList>

            <RowList title="Offers and ads" noun="offer" rows={form.offers} onRemove={removeRow('offers')}
              onAdd={() => addRow('offers', { platform: '', offer: '', message: '', callToAction: '', adUrl: '', dateSeen: todayInIndia() })}>
              {(o, i) => (
                <>
                  <SelectInput label="Platform *" value={o.platform} onChange={setRow('offers', i, 'platform')} options={OFFER_PLATFORMS} placeholder="Select a platform" />
                  <FieldInput label="Offer" value={o.offer} onChange={setRow('offers', i, 'offer')} />
                  <div className="sm:col-span-2"><FieldInput label="Main message" type="textarea" value={o.message} onChange={setRow('offers', i, 'message')} /></div>
                  <FieldInput label="Call to action" value={o.callToAction} onChange={setRow('offers', i, 'callToAction')} />
                  <FieldInput label="Ad link" type="url" value={o.adUrl} onChange={setRow('offers', i, 'adUrl')} placeholder="https://" />
                  <FieldInput label="Date seen *" type="date" value={o.dateSeen} onChange={setRow('offers', i, 'dateSeen')} />
                </>
              )}
            </RowList>
          </div>

          <div className="px-5 py-4 border-t border-gray-100 shrink-0 space-y-3">
            {error && <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={close} className="px-4 py-2.5 text-xs font-semibold text-gray-600 rounded-xl hover:bg-gray-100">Cancel</button>
              <button type="submit" disabled={saving} className="px-5 py-2.5 text-xs font-bold text-white bg-[#0B2560] rounded-xl disabled:opacity-50">
                {saving ? 'Saving…' : 'Save competitor'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
