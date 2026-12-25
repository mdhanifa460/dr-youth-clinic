'use client';

import { useEffect, useState } from 'react';
import { MAX_CAMPAIGN_NAME } from '@/app/lib/attribution/campaignNames';

// A campaign in the report, with a way to give its ad platform ID a readable name.
export default function CampaignName({ id, displayName }: { id: string; displayName?: string }) {
  const [saved, setSaved] = useState(displayName || '');
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => setSaved(displayName || ''), [displayName]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/admin/campaign-names', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, name: draft.trim() }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message);
      setSaved(json.name);
      setEditing(false);
    } catch (err: any) {
      setError(err.message || 'Could not save the campaign name. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (editing) {
    return (
      <form onSubmit={save} className="flex flex-wrap items-center gap-2">
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={MAX_CAMPAIGN_NAME}
          aria-label={`Name for campaign ${id}`}
          placeholder="e.g. Chennai Hair PRP Search"
          className="border border-gray-200 rounded-lg px-2 py-1 text-xs w-44"
        />
        <button type="submit" disabled={busy} className="text-xs font-semibold text-[#0B2560] disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" onClick={() => { setEditing(false); setError(''); }} className="text-xs text-gray-500">Cancel</button>
        {error && <span role="alert" className="w-full text-[11px] text-red-600">{error}</span>}
      </form>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0">
        <p className="truncate" title={saved || id}>{saved || id}</p>
        {saved && <p className="truncate text-[11px] font-normal text-gray-400" title={id}>{id}</p>}
      </div>
      <button
        type="button"
        onClick={() => { setDraft(saved); setEditing(true); }}
        aria-label={`${saved ? 'Rename' : 'Name'} campaign ${saved || id}`}
        className="shrink-0 text-[11px] font-semibold text-blue-600 hover:underline"
      >
        {saved ? 'Rename' : 'Add name'}
      </button>
    </div>
  );
}
