'use client';

// Competitor Intel. Every competitor figure here was typed in by staff and
// every one of ours comes from our database (see /api/admin/competitors).
// A missing value is shown as "Not available", never as a stand-in number.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, ExternalLink, Pencil, Plus, RotateCcw } from 'lucide-react';
import { InsightCard, SectionHeader } from './Charts';
import CompetitorForm from './CompetitorForm';
import {
  CHECK_AGAIN_AFTER_DAYS, COMPETITOR_BRANCHES, buildInsights, comparePrices, formatDate, formatRange, isHttpUrl,
  needsCheckAgain, ourPrice, perSession, pricesFor, treatmentKey, treatmentOptions,
  type Competitor, type CompetitorPrice, type OurBranch, type PriceRange,
} from '@/app/lib/competitors';

const card = 'bg-white rounded-2xl shadow-sm ring-1 ring-gray-100';
const primaryButton = 'inline-flex items-center justify-center gap-1.5 bg-[#0B2560] text-white text-xs font-bold px-4 py-2.5 rounded-xl hover:opacity-90 transition';
const branchName = (b: string) => b.charAt(0).toUpperCase() + b.slice(1);
const INSIGHT_ICON = { rating: '⭐', reviews: '💬', price: '🏷️' };

const NotAvailable = () => <span className="text-gray-500 whitespace-nowrap">Not available</span>;

function DateNote({ date, prefix = 'Checked on' }: { date: string; prefix?: string }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-gray-500">
      {prefix} {formatDate(date)}
      {needsCheckAgain(date) && (
        <span className="font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-full">Check again</span>
      )}
    </span>
  );
}

function SafeLink({ href, children }: { href: string; children: React.ReactNode }) {
  if (!isHttpUrl(href)) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow"
      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2A6BA8] hover:underline">
      {children} <ExternalLink size={11} aria-hidden="true" />
    </a>
  );
}

function PriceText({ price }: { price: CompetitorPrice }) {
  const each = perSession(price);
  return (
    <>
      <span className="font-semibold text-gray-800">
        {price.priceTo === null && 'From '}{formatRange({ from: price.priceFrom, to: price.priceTo })}
      </span>
      <span className="text-gray-500">
        {price.sessions ? ` for ${price.sessions} session${price.sessions === 1 ? '' : 's'}` : ' (sessions: Not available)'}
        {each && price.sessions! > 1 && ` · ${formatRange(each)} per session`}
      </span>
    </>
  );
}

const POSITION = {
  lower:   { text: 'We are lower',  cls: 'bg-emerald-50 text-emerald-700' },
  higher:  { text: 'We are higher', cls: 'bg-red-50 text-red-700' },
  similar: { text: 'Similar price', cls: 'bg-gray-100 text-gray-600' },
};

function CompetitorPrices({ competitor, treatment, ours }: { competitor: Competitor; treatment: string; ours: PriceRange | null }) {
  const prices = pricesFor(competitor, treatment);
  if (!prices.length) return <NotAvailable />;
  return (
    <ul className="space-y-2">
      {prices.map((p, i) => {
        // An old price may have changed, so it gets "Check again" and no label.
        const position = needsCheckAgain(p.dateChecked) ? null : comparePrices(ours, perSession(p));
        return (
          <li key={i} className="space-y-0.5">
            <p><PriceText price={p} /></p>
            {position && <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${POSITION[position].cls}`}>{POSITION[position].text}</span>}
            <DateNote date={p.dateChecked} />
          </li>
        );
      })}
    </ul>
  );
}

interface Row { key: string; name: string; place: string; isUs: boolean; rating: number | null; reviews: number | null; price: React.ReactNode }

function ComparisonTable({ rows, treatment }: { rows: Row[]; treatment: string }) {
  const rating = (r: Row) => (r.rating === null ? <NotAvailable /> : `★ ${r.rating.toFixed(1)}`);
  const reviews = (r: Row) => (r.reviews === null ? <NotAvailable /> : r.reviews.toLocaleString('en-IN'));
  const ourTag = <span className="ml-1.5 text-[10px] font-bold text-[#0B2560] bg-blue-100 px-1.5 py-0.5 rounded-full">Us</span>;

  return (
    <section className={`${card} overflow-hidden`} aria-label="Comparison">
      <div className="px-5 py-4 border-b border-gray-100">
        <h3 className="text-sm font-bold text-gray-800">Comparison</h3>
        <p className="text-xs text-gray-500 mt-0.5">
          {treatment ? `Prices for ${treatment}. Our price is for one session.` : 'Choose a treatment above to compare prices.'}
        </p>
      </div>

      <table className="hidden md:table w-full text-xs">
        <thead>
          <tr className="bg-gray-50 text-left text-[11px] font-semibold text-gray-500 uppercase">
            <th scope="col" className="px-5 py-3">Clinic</th>
            <th scope="col" className="px-4 py-3">Branch</th>
            <th scope="col" className="px-4 py-3">Google rating</th>
            <th scope="col" className="px-4 py-3">Reviews</th>
            {treatment && <th scope="col" className="px-4 py-3">Price</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((r) => (
            <tr key={r.key} className={`align-top ${r.isUs ? 'bg-gray-50 shadow-[inset_4px_0_0_#F5A623]' : ''}`}>
              <th scope="row" className="px-5 py-3 text-left font-semibold text-gray-800">{r.name}{r.isUs && ourTag}</th>
              <td className="px-4 py-3 text-gray-600">{r.place}</td>
              <td className="px-4 py-3 text-gray-800">{rating(r)}</td>
              <td className="px-4 py-3 text-gray-800">{reviews(r)}</td>
              {treatment && <td className="px-4 py-3">{r.price}</td>}
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="md:hidden divide-y divide-gray-100">
        {rows.map((r) => (
          <li key={r.key} className={`px-5 py-4 text-xs ${r.isUs ? 'bg-gray-50 shadow-[inset_4px_0_0_#F5A623]' : ''}`}>
            <p className="text-sm font-semibold text-gray-800 break-words">{r.name}{r.isUs && ourTag}</p>
            <p className="text-gray-500">{r.place}</p>
            <dl className="mt-2 grid grid-cols-2 gap-3">
              <div><dt className="text-[11px] text-gray-500">Google rating</dt><dd className="text-gray-800">{rating(r)}</dd></div>
              <div><dt className="text-[11px] text-gray-500">Reviews</dt><dd className="text-gray-800">{reviews(r)}</dd></div>
              {treatment && <div className="col-span-2"><dt className="text-[11px] text-gray-500">Price</dt><dd>{r.price}</dd></div>}
            </dl>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CompetitorCard({ competitor: c, treatment, actions }: { competitor: Competitor; treatment: string; actions: React.ReactNode }) {
  const prices = treatment ? pricesFor(c, treatment) : c.prices;
  return (
    <article className={`${card} p-5 text-xs min-w-0`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-sm font-bold text-gray-800 break-words">{c.name}</h4>
          <p className="text-gray-500">{[branchName(c.branch), c.area].filter(Boolean).join(' · ')}</p>
          <SafeLink href={c.website}>Website</SafeLink>
        </div>
        <div className="flex gap-1 shrink-0">{actions}</div>
      </div>

      <h5 className="mt-4 mb-2 text-[11px] font-bold text-gray-500 uppercase">Prices</h5>
      {prices.length ? (
        <ul className="space-y-3">
          {prices.map((p, i) => (
            <li key={i} className="space-y-0.5">
              <p className="font-semibold text-gray-800 break-words">{p.treatment}</p>
              <p><PriceText price={p} /></p>
              <DateNote date={p.dateChecked} />
              <SafeLink href={p.sourceUrl}>Source</SafeLink>
            </li>
          ))}
        </ul>
      ) : <NotAvailable />}

      <h5 className="mt-4 mb-2 text-[11px] font-bold text-gray-500 uppercase">Offers and ads</h5>
      {c.offers.length ? (
        <ul className="space-y-3">
          {c.offers.map((o, i) => (
            <li key={i} className="space-y-0.5 break-words">
              <p className="font-semibold text-gray-800">{o.platform}{o.offer && `: ${o.offer}`}</p>
              {o.message && <p className="text-gray-600">{o.message}</p>}
              {o.callToAction && <p className="text-gray-500">Call to action: {o.callToAction}</p>}
              <DateNote date={o.dateSeen} prefix="Seen on" />
              <SafeLink href={o.adUrl}>View ad</SafeLink>
            </li>
          ))}
        </ul>
      ) : <NotAvailable />}

      {c.notes && (
        <>
          <h5 className="mt-4 mb-1 text-[11px] font-bold text-gray-500 uppercase">Notes</h5>
          <p className="text-gray-600 whitespace-pre-wrap break-words">{c.notes}</p>
        </>
      )}
    </article>
  );
}

export default function CompetitorIntelligence({ data }: { data: any }) {
  const branch: string = data?.selectedBranch || 'all';
  const [competitors, setCompetitors] = useState<Competitor[] | null>(null);
  const [ours, setOurs] = useState<OurBranch[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [error, setError] = useState('');
  const [treatment, setTreatment] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<Competitor | 'new' | null>(null);
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/competitors');
      const json = await res.json();
      if (!json.success) throw new Error(json.message);
      setCompetitors(json.competitors);
      setOurs(json.ours);
      setCanEdit(json.canEdit);
      setError('');
    } catch (err: any) {
      setError(err.message || 'Could not load competitors. Try again.');
    }
  }, []);

  // `overview` is a new object after each page refresh, so "Refresh data" reloads this too.
  useEffect(() => { load(); }, [load, data?.overview]);

  const setActive = async (c: Competitor, active: boolean) => {
    if (!active && !confirm(`Archive ${c.name}?\n\nIt will leave the comparison and insights. You can restore it later.`)) return;
    setBusyId(c._id);
    try {
      const res = await fetch(`/api/admin/competitors/${c._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message);
      await load();
    } catch (err: any) {
      setError(err.message || 'Could not save the change. Try again.');
    } finally {
      setBusyId('');
    }
  };

  const view = useMemo(() => {
    const inBranch = (competitors ?? []).filter((c) => branch === 'all' || c.branch === branch);
    const active = inBranch.filter((c) => c.active);
    const ourBranches = ours.filter((o) => branch === 'all' || o.branch === branch);
    const treatments = treatmentOptions(ourBranches, active);
    // A treatment chosen for one branch may not exist at the next one.
    const chosen = treatments.find((t) => treatmentKey(t) === treatmentKey(treatment)) ?? '';
    return {
      active, ourBranches, treatments, chosen,
      archived: inBranch.filter((c) => !c.active),
      insights: buildInsights(ourBranches, active, chosen),
    };
  }, [competitors, ours, branch, treatment]);

  const rows: Row[] = COMPETITOR_BRANCHES.flatMap((b) => {
    const us = view.ourBranches.find((o) => o.branch === b);
    if (!us) return [];
    const mine = view.chosen ? ourPrice(us, view.chosen) : null;
    return [
      {
        key: `us-${b}`, name: 'DR Youth Clinic', place: branchName(b), isUs: true, rating: us.googleRating, reviews: us.reviewCount,
        price: mine ? <><span className="font-semibold text-gray-800">{formatRange(mine)}</span><span className="text-gray-500"> per session</span></> : <NotAvailable />,
      },
      ...view.active.filter((c) => c.branch === b).map((c) => ({
        key: c._id, name: c.name, place: [branchName(b), c.area].filter(Boolean).join(' · '), isUs: false, rating: c.googleRating, reviews: c.reviewCount,
        price: view.chosen ? <CompetitorPrices competitor={c} treatment={view.chosen} ours={mine} /> : null,
      })),
    ];
  });

  const addButton = canEdit && (
    <button type="button" onClick={() => setEditing('new')} className={primaryButton}><Plus size={14} aria-hidden="true" /> Add competitor</button>
  );
  const iconButton = 'p-2 rounded-lg text-gray-500 hover:bg-gray-100 disabled:opacity-40';

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Competitor Intelligence"
        subtitle="Competitor details entered by your team, compared with our own saved figures."
        badge="Market Intelligence"
      />

      {error && (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs text-red-700 flex flex-wrap items-center gap-3">
          <span>{error}</span>
          <button type="button" onClick={load} className="font-bold underline">Try again</button>
        </div>
      )}

      {competitors === null ? (
        !error && <p role="status" className="text-sm text-gray-500">Loading competitors…</p>
      ) : (
        <>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <label className="text-xs font-semibold text-gray-600">
              Treatment
              <select value={view.chosen} onChange={(e) => setTreatment(e.target.value)}
                className="mt-1 block w-full sm:w-72 border border-gray-200 bg-white rounded-xl px-3 py-2.5 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-[#0B2560]/20">
                <option value="">All treatments</option>
                {view.treatments.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            {view.active.length > 0 && addButton}
          </div>

          {view.active.length === 0 ? (
            <div className={`${card} px-6 py-12 text-center`}>
              <span className="text-3xl" aria-hidden="true">🏆</span>
              <p className="mt-3 text-sm font-bold text-gray-800">
                {branch === 'all' ? 'No competitors added yet' : `No competitors added for ${branchName(branch)} yet`}
              </p>
              <p className="mt-1 mb-5 text-xs text-gray-500 max-w-sm mx-auto">
                {canEdit
                  ? 'Add a nearby clinic with its Google rating, prices and offers. The comparison with our clinic will appear here.'
                  : 'A comparison will appear here once a team member with edit access adds a competitor.'}
              </p>
              {addButton}
            </div>
          ) : (
            <>
              <ComparisonTable rows={rows} treatment={view.chosen} />

              {view.insights.length > 0 && (
                <section aria-label="Insights">
                  <h3 className="text-sm font-bold text-gray-800">Insights</h3>
                  <p className="text-xs text-gray-500 mt-0.5 mb-3">Worked out from the saved figures above. Prices checked more than {CHECK_AGAIN_AFTER_DAYS} days ago are left out.</p>
                  <div className="grid md:grid-cols-2 gap-3">
                    {view.insights.map((i) => <InsightCard key={i.id} icon={INSIGHT_ICON[i.kind]} title={i.title} detail={i.detail} />)}
                  </div>
                </section>
              )}

              <section aria-label="Competitor details">
                <h3 className="text-sm font-bold text-gray-800 mb-3">Competitor details</h3>
                <div className="grid md:grid-cols-2 gap-4">
                  {view.active.map((c) => (
                    <CompetitorCard key={c._id} competitor={c} treatment={view.chosen} actions={canEdit && (
                      <>
                        <button type="button" onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`} title="Edit" className={iconButton}><Pencil size={15} /></button>
                        <button type="button" onClick={() => setActive(c, false)} disabled={busyId === c._id} aria-label={`Archive ${c.name}`} title="Archive" className={iconButton}><Archive size={15} /></button>
                      </>
                    )} />
                  ))}
                </div>
              </section>
            </>
          )}

          {view.archived.length > 0 && (
            <section>
              <button type="button" onClick={() => setShowArchived((v) => !v)} aria-expanded={showArchived} className="text-xs font-semibold text-[#2A6BA8] hover:underline">
                {showArchived ? 'Hide' : 'Show'} archived ({view.archived.length})
              </button>
              {showArchived && (
                <ul className={`${card} mt-3 divide-y divide-gray-100`}>
                  {view.archived.map((c) => (
                    <li key={c._id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                      <span className="text-gray-700 min-w-0 break-words">{c.name} · {branchName(c.branch)}</span>
                      {canEdit && (
                        <button type="button" onClick={() => setActive(c, true)} disabled={busyId === c._id} aria-label={`Restore ${c.name}`}
                          className="inline-flex items-center gap-1 font-semibold text-[#2A6BA8] hover:underline disabled:opacity-40 shrink-0">
                          <RotateCcw size={12} aria-hidden="true" /> Restore
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}

      {editing && (
        <CompetitorForm
          competitor={editing === 'new' ? null : editing}
          defaultBranch={branch === 'all' ? '' : branch}
          treatments={treatmentOptions(ours, competitors ?? [])}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
          onConflict={load}
        />
      )}
    </div>
  );
}
