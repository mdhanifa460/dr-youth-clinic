import { NextRequest, NextResponse, after } from 'next/server';
import { sendMetaLead } from '@/app/lib/metaCapi';
import { connectDB } from '@/app/lib/mongodb';
import { LandingPage } from '@/app/models/LandingPage';
import Booking from '@/app/models/Booking';
import { checkRateLimit, getClientIp, tooManyRequestsResponse } from '@/app/lib/rateLimit';
import { normalizePhone, isValidIndianMobile, INVALID_MOBILE_MESSAGE } from '@/app/lib/phone';
import { getClinicNotifyNumber } from '@/app/lib/clinicNotify';
import { sendWhatsAppText } from '@/app/lib/whatsapp';
import { pushBookingToCrm } from '@/app/lib/crm/pushBooking';
import { buildAttributionFields } from '@/app/lib/utmAttribution';
import { qualifyAndPersist } from '@/app/lib/leadQualification/persist';
import { checkIpRisk } from '@/app/lib/ipIntelligence';
import { normalizeIdempotencyKey, extractIdentity, identitiesMatch, createBookingIdempotent } from '@/app/lib/bookingIdempotency';

export async function POST(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  // Same 5/hour/IP limit as the equivalent app/api/leads/route.ts — this was
  // the one public lead-capture endpoint with no throttling at all.
  const ip = getClientIp(req);
  const rl = await checkRateLimit(`lp-lead:${ip}`, 5, 60 * 60 * 1000);
  if (!rl.allowed) return tooManyRequestsResponse(rl.resetAt);

  try {
    await connectDB();

    const body = await req.json();
    const { name, phone, email, fields, variant } = body;

    if (!name || !phone) {
      return NextResponse.json(
        { success: false, message: 'Name and phone are required' },
        { status: 400 }
      );
    }

    if (!isValidIndianMobile(phone)) {
      return NextResponse.json({ success: false, message: INVALID_MOBILE_MESSAGE }, { status: 400 });
    }
    const formattedPhone = normalizePhone(phone);

    const lp = await (LandingPage as any).findOne({ slug: params.slug, status: 'published' }).lean() as any;

    if (!lp) {
      return NextResponse.json(
        { success: false, message: 'Landing page not found' },
        { status: 404 }
      );
    }

    // LP forms don't collect a dedicated service/location pair the way the
    // main /book flow does — infer sensible values so this lead lands in
    // the same Leads/Booking Leads pipeline as everything else instead of
    // a separate, admin-invisible collection.
    const locationSection = (lp.sections || []).find(
      (s: any) => s.type === 'location' && s.visible
    );
    const location = locationSection?.data?.city || '';

    // Any custom fields beyond the standard name/phone/email get preserved
    // as notes rather than silently dropped.
    const extraFields = Object.entries(fields || {}).filter(
      ([key]) => !['name', 'full-name', 'phone', 'mobile', 'tel', 'email'].includes(key)
    );
    const notes = extraFields.length
      ? extraFields.map(([k, v]) => `${k}: ${v}`).join('\n')
      : '';

    // Idempotency — same client-generated key contract as app/api/booking/
    // route.ts (see that file's own comment, and app/lib/bookingIdempotency.ts
    // for the shared mechanism). Landing pages are a real ad-destination —
    // exactly the surface most likely to get a slow-network double-tap.
    const idempotencyKey = normalizeIdempotencyKey(req.headers.get('idempotency-key'));
    const service = lp.title || 'Landing Page Enquiry';
    if (idempotencyKey) {
      const preExisting = await (Booking as any).findOne({ idempotencyKey }).lean();
      if (preExisting) {
        const incomingIdentity = extractIdentity({ name, phone: formattedPhone, service, location, date: '', time: '' });
        if (!identitiesMatch(extractIdentity(preExisting), incomingIdentity)) {
          return NextResponse.json(
            { success: false, code: 'IDEMPOTENCY_CONFLICT', message: 'This request has already been processed.' },
            { status: 409 }
          );
        }
        // Same alreadyProcessed/attribution contract as app/api/booking/
        // route.ts — read off the ORIGINAL booking's own persisted record,
        // never recomputed, so trackBookingConversion() on the client can
        // skip booking_completed for this replay.
        return NextResponse.json({
          success: true,
          message: lp.form?.successMessage || "Thank you! We'll call you within 2 hours.",
          bookingId: preExisting.bookingId,
          alreadyProcessed: true,
          location: preExisting.location || undefined,
          source: preExisting.source || undefined,
          medium: preExisting.utmMedium || undefined,
          campaign: preExisting.utmCampaign || undefined,
          sourceAccount: preExisting.sourceAccount || undefined,
        });
      }
    }

    const previousBookings = await (Booking as any).countDocuments({ phone: formattedPhone });

    // Same person, second landing-page submit within 24h (page reload, or the
    // hero form and then the bottom form): the booking is still saved, but
    // Meta is not told about a second Lead, browser or server. Checked before
    // this submit is saved, and partial (abandoned) records don't count.
    const repeatLead = (await (Booking as any).countDocuments({
      formattedPhone,
      lpSlug: { $exists: true, $ne: '' },
      isPartial: { $ne: true },
      createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    })) > 0;

    // Upgrade path for a partial-lead record (see
    // app/api/lp/[slug]/partial-lead/route.ts) — the same visitor who
    // abandoned this exact form earlier and got auto-saved is now
    // completing it for real. Update that existing document in place
    // (isPartial:false, same bookingId) instead of creating a second
    // record for one person. Same 24h window as the partial-save route so
    // the two stay consistent about what counts as "the same visit." Runs
    // regardless of whether an idempotencyKey was sent — that check above
    // only short-circuits a retry of THIS SAME submission attempt, an
    // orthogonal concern to "does an earlier partial exist for this phone."
    {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const existingPartial = await (Booking as any).findOne({
        formattedPhone, lpSlug: params.slug, isPartial: true, createdAt: { $gte: since },
      });
      if (existingPartial) {
        const attribution = buildAttributionFields((n) => req.cookies.get(n)?.value);
        const resolvedSource = attribution.utmSource || 'landing-page';
        Object.assign(existingPartial, {
          name, email: email || '', isPartial: false, notes,
          isReturnVisit: previousBookings > 1, source: resolvedSource, ...attribution,
          // Saved so a genuine network retry of this exact submission (not
          // to be confused with a return visit — same idempotencyKey) is
          // still caught by the idempotencyKey lookup at the top of this
          // function, same as the normal creation path below.
          ...(idempotencyKey ? { idempotencyKey } : {}),
        });
        await existingPartial.save();
        const booking = existingPartial.toObject();

        if (!repeatLead) queueMetaLead(req, lp, booking, ip);
        pushBookingToCrm(booking).catch(() => {});
        qualifyAndPersist(booking, { reason: 'auto:initial' }).catch(() => {});
        checkIpRisk(ip).then((r) => {
          if (r.checked) (Booking as any).updateOne({ _id: booking._id }, { $set: { ipRiskFlagged: r.isVpnOrProxy } }).catch(() => {});
        }).catch(() => {});
        await (LandingPage as any).findByIdAndUpdate(lp._id, { $inc: { 'analytics.leads': 1, ...(variant === 'B' ? { 'abTest.variantB.leads': 1 } : {}) } });
        if (lp.form?.whatsappNotify) {
          getClinicNotifyNumber(location).then((to) => {
            if (!to) return;
            sendWhatsAppText(to, `🆕 New Landing Page Lead\n\nCampaign: ${lp.title}\nName: ${name}\nPhone: ${formattedPhone}${email ? `\nEmail: ${email}` : ''}${location ? `\nLocation: ${location}` : ''}`).catch(() => {});
          }).catch(() => {});
        }

        return NextResponse.json({
          success: true,
          message: lp.form?.successMessage || "Thank you! We'll call you within 2 hours.",
          bookingId: booking.bookingId,
          alreadyProcessed: false,
          location: booking.location || undefined,
          source: booking.source || undefined,
          medium: booking.utmMedium || undefined,
          campaign: booking.utmCampaign || undefined,
          sourceAccount: booking.sourceAccount || undefined,
          repeatLead,
        });
      }
    }

    const bookingId = 'DR-' + Date.now();

    const attribution = buildAttributionFields((name) => req.cookies.get(name)?.value);
    // Same acquisition-source fix as app/api/booking/route.ts — 'landing-page'
    // stays the fallback here specifically (not 'direct'), since it's a real,
    // already-displayed SOURCE_META value and a landing page is itself
    // usually the intended campaign destination even on the rare visit with
    // no UTM/click-id signal at all.
    const resolvedSource = attribution.utmSource || 'landing-page';

    const fieldsToSet = {
      bookingId,
      name,
      phone: formattedPhone,
      formattedPhone,
      email: email || '',
      service,
      location,
      source: resolvedSource,
      conversionChannel: 'website',
      attributionId: req.cookies.get('visitor_id')?.value || '',
      lpSlug: params.slug,
      lpVariant: variant === 'B' ? 'B' : 'A',
      notes,
      isReturnVisit: previousBookings > 0,
      ...attribution,
    };

    const result = await createBookingIdempotent(Booking, idempotencyKey, fieldsToSet);
    if (result.status === 'conflict') {
      return NextResponse.json(
        { success: false, code: 'IDEMPOTENCY_CONFLICT', message: 'This request has already been processed.' },
        { status: 409 }
      );
    }
    const booking = result.booking;

    // Everything below (CRM push, qualification, VPN flag, analytics
    // counter, WhatsApp alert) only runs for a genuine new creation — a
    // replayed result (the narrow concurrent-same-key race) must never
    // re-trigger any of these, including the analytics.leads counter,
    // which would otherwise double-count a single real visitor.
    if (result.status === 'created') {
      if (!repeatLead) queueMetaLead(req, lp, booking, ip);

      // CRM Connector push — non-blocking, no-ops silently if no CRM
      // connector is configured yet. See app/api/booking/route.ts for the
      // same pattern.
      pushBookingToCrm(booking).catch(() => {});

      // Lead Qualification Engine — same fire-and-forget scoring as the main
      // booking flow (app/api/booking/route.ts); no-ops if not enabled.
      qualifyAndPersist(booking, { reason: 'auto:initial' }).catch(() => {});

      // VPN/proxy/datacenter risk flag — same fire-and-forget pattern as
      // app/api/booking/route.ts; see app/lib/ipIntelligence.ts.
      checkIpRisk(ip).then((r) => {
        if (r.checked) (Booking as any).updateOne({ _id: booking._id }, { $set: { ipRiskFlagged: r.isVpnOrProxy } }).catch(() => {});
      }).catch(() => {});

      // Increment analytics.leads
      const analyticsUpdate: any = { $inc: { 'analytics.leads': 1 } };

      // If A/B test variant B, also increment variantB.leads
      if (variant === 'B') {
        analyticsUpdate.$inc['abTest.variantB.leads'] = 1;
      }

      await (LandingPage as any).findByIdAndUpdate(lp._id, analyticsUpdate);

      // Staff WhatsApp alert — fire-and-forget, same pattern as
      // app/api/leads/route.ts, so a delivery failure never turns an
      // already-saved lead into a failure response for the visitor.
      if (lp.form?.whatsappNotify) {
        getClinicNotifyNumber(location).then((to) => {
          if (!to) return;
          sendWhatsAppText(
            to,
            `🆕 New Landing Page Lead\n\nCampaign: ${lp.title}\nName: ${name}\nPhone: ${formattedPhone}${email ? `\nEmail: ${email}` : ''}${location ? `\nLocation: ${location}` : ''}`
          ).catch(() => {});
        }).catch(() => {});
      }
    }

    // Same alreadyProcessed contract as app/api/booking/route.ts — see that
    // file's own comment. source/medium/campaign/sourceAccount/location are
    // read straight off the persisted booking, not recomputed.
    return NextResponse.json({
      success: true,
      message: lp.form?.successMessage || "Thank you! We'll call you within 2 hours.",
      // A real Booking row (with this exact bookingId) is created above —
      // previously discarded here, so the client had no way to send the
      // visitor to /book/success like every other booking-creating flow
      // does (see FormSection.tsx / app/lib/bookingSuccessRedirect.ts).
      bookingId: booking.bookingId,
      alreadyProcessed: result.status !== "created",
      location: booking.location || undefined,
      source: booking.source || undefined,
      medium: booking.utmMedium || undefined,
      campaign: booking.utmCampaign || undefined,
      sourceAccount: booking.sourceAccount || undefined,
      repeatLead,
    });
  } catch (error) {
    console.error('Lead submission error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to submit lead' },
      { status: 500 }
    );
  }
}

// Server-side copy of the Lead for the page's Meta dataset (Conversions API).
// Runs after the response is sent, so the visitor never waits on Meta, and
// only for a genuinely new lead. Does nothing without the page's pixel and
// its META_CAPI_TOKEN_<pixel id> in Vercel. See app/lib/metaCapi.ts.
function queueMetaLead(req: NextRequest, lp: any, booking: any, ip: string) {
  const pixelId = lp?.tracking?.metaPixelId;
  if (!pixelId) return;
  const site = (process.env.NEXT_PUBLIC_SITE_URL || 'https://dryouthclinics.com').replace(/\/$/, '');
  const referer = req.headers.get('referer') || '';
  const input = {
    bookingId: booking.bookingId,
    phone: booking.formattedPhone || booking.phone || '',
    email: booking.email || '',
    name: booking.name || '',
    city: booking.location || '',
    eventSourceUrl: referer.startsWith(site) ? referer : `${site}/lp/${lp.slug}`,
    clientIp: ip && ip !== 'unknown' ? ip : undefined,
    userAgent: req.headers.get('user-agent') || undefined,
    fbp: req.cookies.get('_fbp')?.value,
    fbc: req.cookies.get('_fbc')?.value,
    fbclid: booking.clickIdType === 'fbclid' ? booking.clickId : undefined,
  };
  after(async () => {
    const r = await sendMetaLead(pixelId, input);
    if ('reason' in r && r.reason !== 'no token') console.warn(`[meta-capi] ${booking.bookingId}: ${r.reason}`);
  });
}
