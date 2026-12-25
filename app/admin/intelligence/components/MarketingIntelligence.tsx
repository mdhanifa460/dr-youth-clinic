'use client';

import { SectionHeader, DonutChart, InsightCard, fmtINR } from './Charts';
import CampaignName from './CampaignName';
import type { ChannelReport, ChannelRow } from '@/app/lib/attribution/marketingChannel';

const TEMP_TILES = [
  { key: 'very_hot', label: 'Very Hot', icon: '⚡', color: 'text-red-600 bg-red-50' },
  { key: 'hot',      label: 'Hot',      icon: '🔥', color: 'text-orange-600 bg-orange-50' },
  { key: 'warm',     label: 'Warm',     icon: '🟠', color: 'text-amber-600 bg-amber-50' },
  { key: 'cold',     label: 'Cold',     icon: '❄️', color: 'text-blue-600 bg-blue-50' },
] as const;

export default function MarketingIntelligence({ data }: { data: any }) {
  const byLocation: any[] = data?.byLocation || [];
  const hotLeadSummary = data?.hotLeadSummary;
  const period: string = data?.selectedPeriod || '30 Days';
  const report: ChannelReport | undefined = data?.marketingReport?.[period] || data?.marketingReport?.['30 Days'];
  const periodLabel = period === 'Quarter' ? 'last 90 days' : period === 'Today' ? 'today' : `last ${period.toLowerCase()}`;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Marketing Intelligence"
        subtitle="Where your enquiries come from and which channels and campaigns turn into visits. All figures are from your own bookings and leads."
        badge="Marketing Analytics"
      />

      {/* Lead Qualification summary — real Booking.leadScore/leadTemperature
          data (extends the same cached intelligence pass, not a separate
          endpoint). "Unscored" is shown honestly rather than folded into
          Cold, since it means either the engine isn't enabled yet or these
          are pre-existing leads that were never retroactively scored. */}
      <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-50 flex items-center justify-between">
          <p className="text-sm font-bold text-[#0B2560]">Lead Qualification</p>
          <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Real Data</span>
        </div>
        {!hotLeadSummary || hotLeadSummary.scoredCount === 0 ? (
          <div className="px-5 py-6 text-sm text-gray-400">
            No scored leads yet. Enable the engine and configure rules under
            <a href="/admin/settings/lead-qualification" className="text-[#0B2560] font-semibold hover:underline"> Settings → Lead Qualification</a>.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 px-5 py-4">
              <div className="rounded-xl px-3 py-2.5 bg-gray-50">
                <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">Total Leads</p>
                <p className="text-xl font-bold text-gray-800 mt-0.5">{hotLeadSummary.totalLeads}</p>
              </div>
              {TEMP_TILES.map((t) => (
                <div key={t.key} className={`rounded-xl px-3 py-2.5 ${t.color}`}>
                  <p className="text-[11px] font-semibold uppercase tracking-wide opacity-80">{t.icon} {t.label}</p>
                  <p className="text-xl font-bold mt-0.5">{hotLeadSummary.counts?.[t.key] ?? 0}</p>
                </div>
              ))}
            </div>
            <div className="px-5 pb-4 flex items-center gap-4 text-xs text-gray-500">
              <span><strong className="text-gray-800">{hotLeadSummary.hotLeadPct}%</strong> of leads are Hot or Very Hot</span>
              <span>·</span>
              <span><strong className="text-gray-800">{hotLeadSummary.counts?.unclassified ?? 0}</strong> unscored</span>
            </div>
            <div className="overflow-x-auto border-t border-gray-50">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-gray-50">
                    {['Temperature', 'Leads', 'Completed', 'Conversion'].map((h) => (
                      <th key={h} className="text-left px-4 py-2.5 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {(hotLeadSummary.conversionByTemperature || []).map((row: any) => (
                    <tr key={row.temperature} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-2.5 font-medium text-gray-800 capitalize">{row.temperature.replace('_', ' ')}</td>
                      <td className="px-4 py-2.5 text-gray-700">{row.count}</td>
                      <td className="px-4 py-2.5 text-gray-700">{row.completed}</td>
                      <td className="px-4 py-2.5 font-semibold text-gray-700">{row.conversionRate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Location-wise Lead & Booking Performance — real Lead/Booking data,
          not a benchmark. Answers "which location gets the most leads/
          bookings and converts best" directly from the database. */}
      <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-50 flex items-center justify-between">
          <p className="text-sm font-bold text-[#0B2560]">Location-wise Lead &amp; Booking Performance</p>
          <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Real Data</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-50">
                {['Location', 'Leads', 'Bookings', 'Bookings/Lead', 'Top Service'].map(h => (
                  <th key={h} className="text-left px-4 py-2.5 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {byLocation.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-gray-400">No data available for the selected period.</td></tr>
              )}
              {byLocation.map((l, i) => (
                <tr key={i} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3 font-medium text-gray-800 capitalize">{l.location}</td>
                  <td className="px-4 py-3 text-gray-700">{l.leads}</td>
                  <td className="px-4 py-3 text-gray-700">{l.count}</td>
                  <td className="px-4 py-3">
                    {l.conversionRate == null ? (
                      <span className="text-gray-400">—</span>
                    ) : (
                      // Deliberately not color-coded good/bad — this can
                      // legitimately read over 100% (most bookings don't
                      // originate from a Lead record at all, see footnote),
                      // so a green/red judgment would misrepresent it.
                      <span className="font-semibold text-gray-700">{l.conversionRate}%</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-700">{l.topService || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3 bg-gray-50/50 text-[11px] text-gray-500">
          Leads counted from Clinical Intake / Plan My Journey submissions, by preferred clinic. &quot;Bookings/Lead&quot; is bookings ÷ leads per location — it can read over 100% since most bookings (main booking page, homepage bar, AI chat) don&apos;t originate from a Lead record at all. Treat it as directional, not an exact per-patient conversion funnel.
        </div>
      </div>

      <ChannelSection report={report} periodLabel={periodLabel} />
    </div>
  );
}

const RealBadge = () => (
  <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Real Data</span>
);

function insightsFor(report: ChannelReport) {
  const out: { icon: string; title: string; detail: string; pill: string; pillColor: string }[] = [];
  const tracked = report.channels.filter((c) => c.channel !== 'direct');
  const best = tracked
    .filter((c) => c.bookings >= 5 && c.confirmRate != null)
    .sort((a, b) => (b.confirmRate ?? 0) - (a.confirmRate ?? 0))[0];
  if (best) {
    out.push({
      icon: best.icon, title: `${best.label} converts best`,
      detail: `${best.confirmRate}% of ${best.label} bookings were confirmed (${best.confirmed} of ${best.bookings}). Consider putting more budget or effort here.`,
      pill: 'Best channel', pillColor: 'bg-emerald-50 text-emerald-700',
    });
  }
  const biggest = [...tracked].sort((a, b) => (b.bookings + b.quizLeads) - (a.bookings + a.quizLeads))[0];
  if (biggest && biggest !== best && biggest.bookings + biggest.quizLeads > 0) {
    out.push({
      icon: biggest.icon, title: `${biggest.label} brings the most enquiries`,
      detail: `${biggest.bookings + biggest.quizLeads} enquiries${biggest.confirmRate != null ? `, ${biggest.confirmRate}% of bookings confirmed` : ''}. If that rate is low, check how quickly these leads are called back.`,
      pill: 'Volume', pillColor: 'bg-blue-50 text-blue-700',
    });
  }
  if (report.untrackedPct != null && report.untrackedPct >= 30) {
    out.push({
      icon: '🏷️', title: `${report.untrackedPct}% of enquiries have no source`,
      detail: 'Ask the marketing team to add UTM tags (utm_source, utm_medium, utm_campaign) to every ad and post link, and pick a source when staff add a booking by hand.',
      pill: 'Fix tracking', pillColor: 'bg-amber-50 text-amber-700',
    });
  }
  return out;
}

function ChannelSection({ report, periodLabel }: { report?: ChannelReport; periodLabel: string }) {
  if (!report) {
    return (
      <div className="bg-white rounded-2xl p-6 shadow-sm ring-1 ring-gray-100 text-sm text-gray-400">
        Channel figures are not available. Refresh the data to load them.
      </div>
    );
  }
  const t = report.totals;
  const enquiries = t.bookings + t.quizLeads;
  const withEnquiries = report.channels.filter((c) => c.bookings + c.quizLeads > 0);
  const rated = withEnquiries.filter((c): c is ChannelRow & { confirmRate: number } => c.confirmRate != null)
    .sort((a, b) => b.confirmRate - a.confirmRate);
  const insights = insightsFor(report);

  return (
    <>
      <div className="flex items-center justify-between">
        <p className="text-sm font-bold text-[#0B2560]">Channels &amp; campaigns <span className="font-normal text-gray-400">· {periodLabel}</span></p>
        <RealBadge />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: 'Bookings', value: String(t.bookings) },
          { label: 'Quiz leads', value: String(t.quizLeads) },
          { label: 'Confirmed', value: String(t.confirmed) },
          { label: 'Visits', value: String(t.visited) },
          { label: 'Treatment value', value: fmtINR(t.value) },
        ].map((m) => (
          <div key={m.label} className="bg-white rounded-2xl px-4 py-3 shadow-sm ring-1 ring-gray-100">
            <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">{m.label}</p>
            <p className="text-xl font-bold text-gray-800 mt-0.5">{m.value}</p>
          </div>
        ))}
      </div>

      {enquiries === 0 ? (
        <div className="bg-white rounded-2xl p-6 shadow-sm ring-1 ring-gray-100 text-sm text-gray-400">
          No bookings or quiz leads {periodLabel}. Pick a longer period above.
        </div>
      ) : (
        <>
          <div className="grid md:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl p-5 shadow-sm ring-1 ring-gray-100">
              <p className="text-sm font-bold text-[#0B2560] mb-4">Lead Sources</p>
              <DonutChart
                segments={withEnquiries.map((c) => ({ value: c.bookings + c.quizLeads, color: c.color, label: c.label }))}
                size={110}
              />
            </div>

            <div className="bg-white rounded-2xl p-5 shadow-sm ring-1 ring-gray-100">
              <p className="text-sm font-bold text-[#0B2560] mb-1">Bookings confirmed, by channel</p>
              <p className="text-[11px] text-gray-400 mb-4">Share of each channel&apos;s booking enquiries that reached Confirmed, Arrived or Completed.</p>
              {rated.length === 0 ? (
                <p className="text-sm text-gray-400">No booking enquiries in this period.</p>
              ) : (
                <div className="space-y-3">
                  {rated.map((c) => (
                    <div key={c.channel} className="flex items-center gap-3">
                      <span className="text-base w-6 shrink-0 text-center">{c.icon}</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="text-[11px] font-medium text-gray-700">{c.label} <span className="text-gray-400">({c.confirmed}/{c.bookings})</span></span>
                          <span className="text-[11px] font-bold text-gray-900">{c.confirmRate}%</span>
                        </div>
                        <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${c.confirmRate}%`, backgroundColor: c.color }} />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-50">
              <p className="text-sm font-bold text-[#0B2560]">Channel Performance</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-gray-50">
                    {['Channel', 'Share', 'Bookings', 'Quiz leads', 'Confirmed', 'Visits', 'Confirm rate', 'Treatment value'].map((h) => (
                      <th key={h} className="text-left px-4 py-2.5 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {withEnquiries.map((c) => (
                    <tr key={c.channel} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                          <span className="font-medium text-gray-800">{c.label}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-bold text-[#0B2560]">{Math.round(((c.bookings + c.quizLeads) / enquiries) * 100)}%</td>
                      <td className="px-4 py-3 text-gray-700">{c.bookings}</td>
                      <td className="px-4 py-3 text-gray-700">{c.quizLeads}</td>
                      <td className="px-4 py-3 text-gray-700">{c.confirmed}</td>
                      <td className="px-4 py-3 text-gray-700">{c.visited}</td>
                      <td className="px-4 py-3 font-semibold text-gray-700">{c.confirmRate == null ? '—' : `${c.confirmRate}%`}</td>
                      <td className="px-4 py-3 text-gray-700">{c.value > 0 ? fmtINR(c.value) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-50 flex items-center justify-between">
              <p className="text-sm font-bold text-[#0B2560]">Campaign Performance</p>
              <span className="text-xs text-gray-400">Top {report.campaigns.length || 0} by confirmed bookings</span>
            </div>
            {report.campaigns.length === 0 ? (
              <div className="px-5 py-6 text-sm text-gray-400">
                No campaign names on enquiries in this period. Campaign names come from the utm_campaign tag on ad links, landing pages and hair fall check pages.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-gray-50">
                      {['Campaign', 'Channel', 'Bookings', 'Quiz leads', 'Confirmed', 'Visits', 'Treatment value'].map((h) => (
                        <th key={h} className="text-left px-4 py-2.5 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {report.campaigns.map((c) => (
                      <tr key={`${c.channel}-${c.name}`} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3 font-medium text-gray-800 max-w-[260px]"><CampaignName id={c.name} displayName={c.displayName} /></td>
                        <td className="px-4 py-3 text-gray-500">{c.channelLabel}</td>
                        <td className="px-4 py-3 text-gray-700">{c.bookings}</td>
                        <td className="px-4 py-3 text-gray-700">{c.quizLeads}</td>
                        <td className="px-4 py-3 text-gray-700">{c.confirmed}</td>
                        <td className="px-4 py-3 text-gray-700">{c.visited}</td>
                        <td className="px-4 py-3 text-gray-700">{c.value > 0 ? fmtINR(c.value) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {insights.length > 0 && (
            <div className="grid md:grid-cols-3 gap-4">
              {insights.map((i) => (
                <InsightCard key={i.title} icon={i.icon} title={i.title} detail={i.detail} pill={i.pill} pillColor={i.pillColor} />
              ))}
            </div>
          )}
        </>
      )}

      <div className="text-[11px] text-gray-500 px-1">
        {t.staffAppointments > 0 && (
          <>Bookings include {t.staffAppointments} appointment{t.staffAppointments === 1 ? '' : 's'} staff added directly in Appointments (channel from the Source they chose; appointments made from a booking are counted once, as that booking). Appointments saved before Source became required mostly say &quot;Phone&quot;, so Phone call may read high for older periods.{' '}</>
        )}
        Channel is worked out from each enquiry&apos;s lead form, ad click, UTM tags or the source staff picked. Treatment value counts only visits where staff entered a value in Booking Leads. Ad spend isn&apos;t connected, so cost per lead isn&apos;t shown; see Google Ads and Meta Ads Manager for spend.
      </div>
    </>
  );
}
