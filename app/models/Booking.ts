import mongoose from "mongoose";
import { CONVERSION_CHANNELS } from "@/app/lib/attribution/conversionChannel";

// 8-stage lead pipeline — tracks inquiry through to treatment
export type BookingStatus =
  | "new"          // just submitted the form
  | "contacted"    // team reached out (called/WhatsApp'd)
  | "follow_up"    // interested but needs more info / follow-up later
  | "confirmed"    // slot locked in, attending
  | "arrived"      // patient physically walked in
  | "completed"    // treatment done
  | "no_show"      // confirmed but didn't show
  | "cancelled";   // explicitly cancelled

// Admin-configurable (Settings.booking.sources) — not a fixed union.
export type BookingSource = string;

// Lead Temperature — deliberately a DIFFERENT axis from BookingStatus above.
// Status is lifecycle ("where is this lead in our process"); temperature is
// current intent ("how promising does this lead look right now"), computed
// by app/lib/leadQualification/computeQualification.ts from admin-configured
// rules (Settings.leadQualification). Kept as a small FIXED enum on purpose —
// admin-facing customization (labels, colors, thresholds) lives entirely in
// Settings.leadQualification.thresholds[].label, never written in here, so a
// label edit in the admin UI can never trip this schema's validation (see
// the templateType enum-sync bug this project already shipped once).
// "unclassified" is a real, distinct resting state — not a stand-in for
// "cold". It means "never scored" (pre-existing bookings, or the engine is
// disabled), same reasoning as originDomain's missing default below: don't
// fake a value for data the engine never actually evaluated.
export type LeadTemperature = "unclassified" | "cold" | "warm" | "hot" | "very_hot";

const BookingSchema = new mongoose.Schema(
  {
    bookingId:    { type: String },
    // Duplicate-submission protection for the human-facing booking-creation
    // routes (website /api/booking, landing-page /api/lp/[slug]/lead) — a
    // client-generated key naming ONE logical submission attempt, reused
    // across a manual retry of that same attempt so a network timeout can
    // be safely retried without creating a second Booking. Unique + sparse:
    // sparse so every OTHER creation path (webhook-driven lead sources,
    // CRM-inbound, admin, AI chat lead capture — none of which send this
    // header) never collides on a shared "no key" value; unique so two
    // requests that DO carry the same key can never both succeed in
    // creating separate documents, even racing concurrently — see
    // app/lib/bookingIdempotency.ts for the enforcement logic. Deliberately
    // separate from the webhook-driven sources' own existing
    // {conversionChannel, sourceAccount, externalId} dedup (buildDedupQuery)
    // — a different identity shape (client-generated vs. a provider's own
    // event ID) for a different kind of request, not merged into one
    // mechanism.
    idempotencyKey: { type: String, index: true, unique: true, sparse: true },
    name:         { type: String, required: true },
    phone:        { type: String, required: true },
    formattedPhone: { type: String },
    email:        { type: String, default: "" },
    service:      { type: String, default: "" },
    location:     { type: String, default: "" },
    date:         { type: String, default: "" },
    time:         { type: String, default: "" },
    // Additive — Booking (the lead-capture model) never had a doctor field,
    // which is the actual reason the admin Intelligence dashboard's Doctor
    // Performance panel had to *estimate* per-doctor numbers by splitting
    // branch totals evenly instead of measuring them. Optional, since
    // existing/legacy bookings won't have it and a doctor isn't always
    // chosen at the lead-capture stage.
    doctorId:     { type: mongoose.Schema.Types.ObjectId, ref: "Doctor", default: null },
    consultationMode: { type: String, enum: ["in_clinic", "video", "phone"], default: "in_clinic" },
    language:     { type: String, default: "" },
    appointmentType: { type: String, default: "" },
    notes:        { type: String, default: "" },
    concern:      { type: String, default: "" },
    promoCode:    { type: String, default: "" },
    promoDiscount:{ type: Number, default: 0 },

    // Lead pipeline status
    status: {
      type: String,
      enum: ["new","contacted","follow_up","confirmed","arrived","completed","no_show","cancelled"],
      default: "new",
    },
    // Abandoned-form recovery — set true when a visitor typed their own
    // phone number (and usually name) into an LP form but left before
    // hitting Submit (see app/api/lp/[slug]/partial-lead/route.ts). Still
    // lands in the normal "New Lead" pipeline (status stays "new") so
    // nothing else about the CRM changes — this flag exists purely so
    // staff know to use honest "we noticed you were checking out our
    // site..." outreach rather than treating it as a completed booking.
    // Set back to false the moment the same visitor actually completes
    // the real form (see that same route's own comment on the upgrade
    // path) — a partial record never stays partial once it becomes real.
    isPartial:     { type: Boolean, default: false },
    partialSavedAt: { type: Date, default: null },

    // Where did this lead come from? Not an enum — the list of valid
    // sources is admin-configurable (Settings.booking.sources), not fixed
    // in code.
    source: {
      type: String,
      default: "website",
    },

    // Additive — set when source === "landing-page", so a lead captured
    // through an LP's Hero/Form section can still be traced back to which
    // campaign page and A/B variant it came from, without needing a
    // separate lead-capture collection (see app/api/lp/[slug]/lead/route.ts).
    lpSlug:    { type: String, default: "" },
    lpVariant: { type: String, default: "" },

    // Third-party lead-source attribution — set on leads ingested through
    // a "lead_source" Connector (JustDial, IndiaMART, WhatsApp, ...; see
    // app/lib/leadSource/webhookProcessing.ts). Deliberately kept SEPARATE
    // from `location` (branch attribution, below) — a multi-branch clinic
    // has one JustDial listing per branch, so "source = JustDial" alone
    // never tells you which branch a lead belongs to; sourceAccount/
    // sourcePhone are the provider's own identifiers (listing/account/
    // campaign ID and phone number) that a LeadSourceMapping row resolves
    // into a branch — see app/lib/leadSourceMapping/resolveBranch.ts.
    sourceAccount: { type: String, default: "" },
    sourcePhone:   { type: String, default: "" },
    // A provider-supplied STANDARD demographic field — same tier as name/
    // phone/email, not a custom form question. Meta's Lead Ads native field
    // library includes "gender" alongside full_name/email as a first-class
    // standard field type, so it's mapped through the exact same
    // ConnectorFieldMapping mechanism as email/service (see PLATFORM_FIELDS
    // in app/admin/lead-sources/page.tsx and webhookProcessing.ts), not
    // treated as a dynamic custom answer. Free text, not an enum — the
    // clinic's intake form doesn't constrain this either.
    gender: { type: String, default: "" },
    // Meta Lead Ads (and any future dynamic-question provider) — form
    // questions vary per form and are unbounded (a new form is an admin
    // action on Meta's side, never a code change here), so this is
    // deliberately NOT one column per question. Mirrors the existing
    // precedent of app/models/Lead.ts's `answers: Mixed` field, but keeps
    // question TEXT and ANSWER TYPE alongside each answer (Lead.ts's field
    // doesn't), since a staff member reading these later needs to know
    // WHAT was asked, not just what was answered — different forms can ask
    // completely different questions. `answer` is Mixed (not String) so a
    // multiple_choice answer stays a real array, never collapses to
    // "[object Object]" or a stringified blob; any answer shape Meta sends
    // that doesn't match a known type is still preserved here as-is via
    // answerType:"unknown", never silently dropped. Never populated by the
    // website's own booking flow (app/api/booking/route.ts) — only by
    // lead-source webhook providers whose payload genuinely carries
    // dynamic, per-form questions.
    customAnswers: {
      type: [
        {
          questionId:  { type: String, default: "" },
          question:    { type: String, default: "" },
          answer:      { type: mongoose.Schema.Types.Mixed },
          answerType:  { type: String, default: "unknown" }, // "text" | "single_choice" | "multiple_choice" | "boolean" | "number" | "date" | "unknown"
        },
      ],
      default: [],
    },
    // Meta-specific (but generically named/reusable by a future provider
    // with the same shape) identifiers that don't already have a home on
    // this schema. Deliberately NOT the connector ID and NOT a new
    // Connector-per-form — formId is metadata belonging to the INDIVIDUAL
    // LEAD, exactly as required: one Meta Connector can and does receive
    // leads carrying many different formIds here. pageId reuses the
    // EXISTING sourceAccount field above (it plays the identical role
    // JustDial's listing ID already plays — the account-level identifier
    // LeadSourceMapping resolves into a branch); campaign NAME reuses the
    // EXISTING utmCampaign field below; leadgen_id reuses the EXISTING
    // externalCrmId field (the exact dedup key buildDedupQuery() already
    // uses) — none of those are duplicated here.
    providerMeta: {
      formId:     { type: String, default: "" },
      formName:   { type: String, default: "" },
      adId:       { type: String, default: "" },
      adSetId:    { type: String, default: "" },
      campaignId: { type: String, default: "" },
    },
    // True only for a third-party-sourced lead where resolveBranchForLead()
    // found no matching LeadSourceMapping — `location` is left blank
    // rather than guessed, and this flag is what a staff member sees to
    // manually assign the right branch. Never true for a website-sourced
    // booking (the visitor always picks their own location directly).
    branchUnresolved: { type: Boolean, default: false },

    // Standard UTM campaign attribution, captured the same way as on Lead
    // (see app/lib/utmAttribution.ts / Lead.ts) — populated from the
    // utm_last/utm_first middleware cookies at booking-submission time.
    utmSource:   { type: String, default: "" },
    utmMedium:   { type: String, default: "" },
    utmCampaign: { type: String, default: "" },
    utmTerm:     { type: String, default: "" },
    utmContent:  { type: String, default: "" },
    landingPage: { type: String, default: "" },
    // The path of the visit that set utm_first — this visitor's actual
    // first entry point, vs. `landingPage` above (most recent campaign
    // visit). See app/lib/utmAttribution.ts's AttributionFields comment.
    originalLandingPage: { type: String, default: "" },
    firstTouchSource: { type: String, default: "" },
    lastTouchSource:  { type: String, default: "" },

    // ── Marketing Attribution (Phase 2) ────────────────────────────────
    // Generic advertising click identifier — see app/lib/utmAttribution.ts's
    // UtmTouch.clickId comment. ONE pair of fields, never a per-provider
    // column (gclid/fbclid/... as separate keys): a new ad platform's click
    // ID is a new clickIdType value, not a schema change.
    clickId:     { type: String, default: "" },
    clickIdType: { type: String, default: "" }, // "gclid" | "gbraid" | "wbraid" | "fbclid" | "ctwa_clid" (Meta click-to-WhatsApp ad)

    // HOW this Booking converted — deliberately separate from `source`
    // above, which stays "WHERE it came from" (google/direct/justdial/...).
    // A Google Ads visitor who books through the website has
    // source="google", medium(via utmMedium)="cpc", conversionChannel=
    // "website"; the same campaign converting via WhatsApp instead has the
    // identical source/medium/campaign but conversionChannel="whatsapp".
    // Schema-enforced (unlike `source`, which stays free-text/admin-
    // configurable) per explicit requirement that this one be a controlled
    // vocabulary. "" is the deliberate default/historical bucket — a
    // Booking created before this field existed reads back as `undefined`
    // (Mongoose never backfills a new field's default onto an existing
    // document), and the admin UI treats undefined/"" as "unknown — assume
    // website" for DISPLAY only, never by rewriting the stored value. Every
    // creation path going forward sets this explicitly.
    conversionChannel: { type: String, enum: CONVERSION_CHANNELS, default: "" },

    // Stable attribution identity — reuses the EXISTING visitor_id cookie
    // (middleware.ts's ensureVisitorId(), already 1-year-lived, already
    // used by the Personalization Engine) rather than a second identity
    // system. Lets a conversion be traced back to the same visitor across
    // channels (website → WhatsApp) without inventing new infrastructure.
    attributionId: { type: String, default: "" },

    // Domain Migration dashboard — same rules as Lead.originDomain above:
    // 'old' only when this booking's very first recorded touch carried
    // the old domain's redirect marker (app/lib/migrationAttribution.ts),
    // 'new' otherwise, and deliberately no schema `default` so a Booking
    // created before this field existed reads back undefined
    // ("historical — unavailable"), never silently 'new'.
    originDomain: { type: String, enum: ["old", "new"] },

    // VPN/proxy/datacenter risk signal (app/lib/ipIntelligence.ts) — a flag
    // for staff visibility, never a submission gate (see that file's
    // comment for why). Written asynchronously right after creation, not
    // in the create() call itself, so a slow/failed IP-lookup can never
    // delay or break a real visitor's booking confirmation. No schema
    // `default`, same convention as originDomain above: a Booking created
    // before this field existed, or one whose lookup never completed,
    // reads back undefined ("never checked"), never silently "clean."
    ipRiskFlagged: { type: Boolean },

    // CRM fields
    internalNote:   { type: String, default: "" },
    assignedTo:     { type: String, default: "" },  // staff member handling this lead
    treatmentValue: { type: Number, default: null }, // estimated treatment value (INR)
    isReturnVisit:  { type: Boolean, default: false },

    // Timestamps for SLA tracking
    contactedAt: { type: Date, default: null },
    // First time the booking reached confirmed / arrived (never overwritten).
    // The conversion times sent to Google Ads — app/lib/googleAdsConversions.ts.
    confirmedAt: { type: Date, default: null },
    arrivedAt:   { type: Date, default: null },

    // Bridge to the full Appointment system
    convertedToAppointmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Appointment",
      default: null,
    },

    // Set by the patient-facing /my-appointments portal (phone + bookingId
    // lookup, no separate auth system) — a request, not a direct edit, so a
    // patient can't unilaterally move their own slot. null once there's no
    // pending request (either never requested, or an admin has actioned it).
    rescheduleRequest: {
      type: {
        requestedDate: String,
        requestedTime: String,
        note: { type: String, default: "" },
        requestedAt: Date,
      },
      default: null,
    },

    // Uploaded from the Booking Success page's "Prepare for Your
    // Consultation" checklist — lets the doctor review prior reports before
    // the patient even walks in. Same Cloudinary upload pattern as
    // assessment-photos (app/api/assessment-photo-upload), separate field
    // since these are documents/PDFs, not skin/hair photos.
    preVisitReports: {
      type: [{ url: String, publicId: String, name: String, uploadedAt: Date }],
      default: [],
    },

    // Additive — CRM Connector push tracking (Enterprise Connector
    // Framework, Phase 2). A booking is always saved locally first;
    // pushWebsiteBooking() to the CRM happens after, non-blocking.
    // pendingSync stays true until the push succeeds, so a failed/retrying
    // push is visible and retryable without ever affecting the booking
    // itself.
    externalCrmId: { type: String, default: "" },
    // Later WhatsApp messages added to this lead's notes (the first message's
    // id is externalCrmId), so a message Meta re-sends isn't added twice. See
    // app/lib/whatsapp/inboundProcessing.ts.
    waMessageIds: { type: [String], default: undefined },
    crmPushedAt:   { type: Date, default: null },
    pendingSync:   { type: Boolean, default: true },
    // Capped at Connector.config.retryCount by the sync cron — once
    // exceeded, the row stops being retried automatically (still
    // pendingSync: true, still visible/retryable from Sync Manager Logs)
    // rather than being hammered forever against a CRM that keeps
    // rejecting it.
    syncAttempts:  { type: Number, default: 0 },

    // Lead Qualification Engine — see app/lib/leadQualification/. Computed
    // (never hand-entered) on create and on every status-affecting PATCH by
    // computeQualification(), against Settings.leadQualification's admin
    // rules/thresholds. Deliberately separate from `status` above.
    leadScore: { type: Number, default: null }, // 0-100, null = never scored
    leadTemperature: {
      type: String,
      enum: ["unclassified", "cold", "warm", "hot", "very_hot"],
      default: "unclassified",
    },
    leadTemperatureUpdatedAt: { type: Date, default: null },
    // Snapshot of Settings.leadQualification.version at scoring time, so a
    // later rule/threshold edit is visibly distinguishable from "this lead's
    // score reflects the current rules" without needing a recompute to tell.
    qualificationVersion: { type: String, default: "" },
    // Which rules actually matched and why — the "why is this lead Hot?"
    // breakdown shown in admin. A live snapshot of the CURRENT score, not a
    // growing log (see LeadQualificationHistory for the audit trail).
    qualificationBreakdown: {
      type: [
        {
          ruleId: String,
          label: String,
          points: Number,
          matchedAt: Date,
        },
      ],
      default: [],
    },
    // Staff can override the auto-computed temperature (Phase 2 UI) without
    // losing the original computed score — both are preserved so an override
    // is always visibly distinguishable from a system-computed value.
    temperatureOverride: {
      type: {
        active: Boolean,
        temperature: { type: String, enum: ["cold", "warm", "hot", "very_hot"] },
        reason: String,
        setBy: { type: mongoose.Schema.Types.ObjectId, ref: "AdminUser", default: null },
        setAt: Date,
      },
      default: null,
    },
  },
  { timestamps: true }
);

// Index for fast patient history lookups by phone
BookingSchema.index({ phone: 1 });
BookingSchema.index({ status: 1, createdAt: -1 });
BookingSchema.index({ location: 1, createdAt: -1 });
BookingSchema.index({ doctorId: 1, createdAt: -1 });
BookingSchema.index({ pendingSync: 1, createdAt: -1 });
BookingSchema.index({ leadTemperature: 1, createdAt: -1 });
BookingSchema.index({ conversionChannel: 1, createdAt: -1 });

export default mongoose.models.Booking || mongoose.model("Booking", BookingSchema);
