import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { unstable_cache } from 'next/cache';
import { CACHE_SAFETY_NET_SECONDS } from '@/app/lib/cacheConfig';
import FocalImage from '@/app/components/media/FocalImage';
import Link from 'next/link';
import { Calendar, MapPin, Award, ArrowLeft, GraduationCap, Languages, Stethoscope } from 'lucide-react';
import { connectDB } from '@/app/lib/mongodb';
import { Doctor } from '@/app/models/Doctor';
import { doctorPath, doctorSlug, findDoctorBySlug, withDoctorName } from '@/app/lib/doctorUrl';
import { HomepageSection } from '@/app/models/HomepageSection';
import { Result, PUBLISHED_RESULT } from '@/app/models/Result';
import { getSiteConfig } from '@/app/lib/siteConfig';
import SliderCard from '@/app/components/SliderCard';
import { PhysicianSchema } from '@/app/components/SchemaMarkup';
import { cleanCredentialWording } from '@/app/lib/patientClaims';
import { consultationWording } from '@/app/lib/consultationWording';
import { renderZoneSections } from '@/app/components/layoutEngine/renderZoneSections';
import InterestTracker from '@/app/components/InterestTracker';
import { resolveInterestCategory } from '@/app/lib/personalization';
import { pageTitle, metaDescription } from '@/app/lib/seoText';

export const revalidate = 3600; // every data read here is tag-revalidated on admin save — see app/lib/cacheConfig.ts

const LOCATION_LABELS: Record<string, string> = {
  chennai: 'Chennai', bangalore: 'Bangalore', coimbatore: 'Coimbatore', kochi: 'Kochi', all: 'All Clinics',
};

const getCachedPageContent = unstable_cache(
  async () => {
    try {
      await connectDB();
      const s = await HomepageSection.findOne({ sectionKey: 'doctors_page' } as any).lean() as any;
      return (s?.data as Record<string, string>) || {};
    } catch { return {}; }
  },
  ['doctors-page-content'],
  { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['doctors-page'] }
);

const getDoctorResults = unstable_cache(async (doctorId: string) => {
  try {
    await connectDB();
    const docs = await (Result as any)
      .find({ doctor: doctorId, ...PUBLISHED_RESULT })
      .sort({ order: 1, createdAt: -1 })
      .limit(3)
      .lean();
    return JSON.parse(JSON.stringify(docs));
  } catch { return []; }
}, ['doctor-results'], { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['doctors', 'results'] });

// `param` is the readable slug, a retired slug, or a database id (the old URL
// format, still in Google and shared links). `redirectTo` is set for the last two.
const getDoctor = cache(unstable_cache(async (param: string): Promise<{ doctor: any; redirectTo: string | null } | null> => {
  try {
    await connectDB();
    const all = (await (Doctor as any).find({ active: { $ne: false } }).sort({ order: 1, createdAt: 1 }).lean()) as any[];
    const isId = /^[a-f0-9]{24}$/i.test(param);
    const doc = isId ? all.find((d) => String(d._id) === param.toLowerCase()) : findDoctorBySlug(all, param);
    if (!doc) return null;
    const slug = doctorSlug(doc);
    // Never redirect to a URL that shows somebody else (two unsaved doctors
    // with the same name): keep serving the old URL instead.
    const reachable = findDoctorBySlug(all, slug) === doc;
    return {
      doctor: JSON.parse(JSON.stringify(doc)),
      redirectTo: param !== slug && reachable ? doctorPath(doc) : null,
    };
  } catch {
    return null;
  }
}, ['doctor-by-slug'], { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['doctors'] }));

// See getBlogStaticParams (blog/blogDetailShared.tsx): without this the page
// is rendered fresh on every request instead of being ISR-cached.
export async function generateStaticParams() {
  try {
    await connectDB();
    const docs = (await Doctor.find({ active: true } as any).select('name slug').lean()) as any[];
    return docs.map((d) => ({ id: doctorSlug(d) }));
  } catch { return []; }
}

export async function generateMetadata(props: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const params = await props.params;
  const found = await getDoctor(params.id);
  if (!found) return { title: 'Doctor Not Found' };
  const { doctor } = found;
  return {
    title: pageTitle(`${doctor.name} – ${doctor.title}`),
    // Without this, the page inherits the root layout's canonical (the
    // homepage), so Google treats every doctor page as a duplicate of "/".
    alternates: { canonical: `${(process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '')}${doctorPath(doctor)}` },
    description: metaDescription(
      doctor.bio ? cleanCredentialWording(doctor.bio) : '',
      [`Meet ${doctor.name}, ${doctor.title} at DR Youth Clinic.`, doctor.qualifications ? cleanCredentialWording(String(doctor.qualifications)) : ''].filter(Boolean).join(' '),
    ),
  };
}

export default async function DoctorDetailPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const found = await getDoctor(params.id);
  if (!found) notFound();
  if (found.redirectTo) permanentRedirect(found.redirectTo);
  const { doctor } = found;
  const [savedText, siteConfig, doctorResults] = await Promise.all([
    getCachedPageContent(), getSiteConfig(), getDoctorResults(String(doctor._id)),
  ]);

  const locationLabel = doctor.locations?.includes('all')
    ? 'All Clinics'
    : doctor.locations?.map((l: string) => LOCATION_LABELS[l] || l).join(', ') || '';

  // Admin-editable copy for this page, with the current hardcoded text as fallback defaults
  const pc = consultationWording(savedText, siteConfig.consultationFree);
  const freeWord = siteConfig.consultationFree ? 'free ' : '';
  const sidebarHeading  = pc.detailSidebarHeading || 'Book a Consultation';
  const sidebarBodyTpl  = pc.detailSidebarBody    || `Schedule ${freeWord ? 'a free' : 'an'} initial consultation with {firstName} — zero commitment, just an honest expert assessment.`;
  const ctaHeadingTpl   = pc.detailCtaHeading      || 'Consult {firstName} Today';
  const ctaBody         = pc.detailCtaBody         || `Book ${freeWord ? 'a free' : 'an'} initial consultation — get an expert opinion on your skin, hair or aesthetic concerns.`;

  const sidebarBody = withDoctorName(sidebarBodyTpl, doctor.name);
  const ctaHeading  = withDoctorName(ctaHeadingTpl, doctor.name);

  // Content Layout Engine — additive main/sidebar zones, opt-in per doctor
  // via `layoutEngineEnabled`. Bio, qualifications, results, and the booking
  // card are untouched; these zones only add registry sections around them.
  const [layoutEngineMain, layoutEngineSidebar] = doctor.layoutEngineEnabled
    ? await Promise.all([
        renderZoneSections({ pageType: 'doctor', pageId: String(doctor._id), context: { page: {} }, zone: 'main' }),
        renderZoneSections({ pageType: 'doctor', pageId: String(doctor._id), context: { page: {} }, zone: 'sidebar' }),
      ])
    : [null, null];

  return (
    <div className="bg-white">
      <PhysicianSchema
        name={doctor.name}
        jobTitle={doctor.title}
        slug={doctorSlug(doctor)}
        image={doctor.photo?.url}
        qualifications={doctor.qualifications}
        specializations={doctor.specializations}
        bio={cleanCredentialWording(doctor.bio || '')}
        locations={doctor.locations}
      />
      <InterestTracker
        eventType="doctor_view"
        category={(doctor.specializations ?? []).map(resolveInterestCategory).find(Boolean) ?? null}
      />

      {/* ── HERO ── */}
      <section className="bg-primary relative overflow-hidden">
        <div className="absolute -top-20 -right-20 w-80 h-80 rounded-full bg-white/[0.03] pointer-events-none" />
        <div className="max-w-5xl mx-auto px-6 py-10 md:py-16">
          <Link href="/doctors" className="inline-flex items-center gap-1.5 text-white/50 hover:text-white text-xs font-semibold mb-8 transition">
            <ArrowLeft size={13} /> All Doctors
          </Link>

          <div className="flex flex-col sm:flex-row items-start gap-6 md:gap-8">
            {/* Photo */}
            <div className="w-28 sm:w-32 md:w-44 lg:w-48 shrink-0">
              <FocalImage
                image={doctor.photo}
                aspectRatio="4/5"
                sizes="(min-width: 1024px) 192px, (min-width: 768px) 176px, (min-width: 640px) 128px, 112px"
                alt={doctor.name}
                className="rounded-3xl bg-white/10 ring-2 ring-white/10"
              />
            </div>

            {/* Name block */}
            <div className="flex-1 min-w-0">
              <h1 className="text-2xl md:text-4xl font-headline font-extrabold text-white leading-tight">{doctor.name}</h1>
              <p className="text-bronze font-bold text-sm md:text-base mt-1">{doctor.title}</p>

              {/* Qualifications under designation */}
              {doctor.qualifications && (
                <p className="text-white/85 text-sm mt-1">{doctor.qualifications}</p>
              )}

              {/* Badges */}
              <div className="flex flex-wrap items-center gap-2 mt-4">
                {doctor.experience > 0 && (
                  <span className="flex items-center gap-1.5 text-xs bg-white/10 text-white px-3 py-1.5 rounded-full font-medium">
                    <Award size={11} className="text-bronze" /> {doctor.experience}+ yrs experience
                  </span>
                )}
                {locationLabel && (
                  <span className="flex items-center gap-1.5 text-xs bg-white/10 text-white px-3 py-1.5 rounded-full font-medium capitalize">
                    <MapPin size={11} className="text-bronze" /> {locationLabel}
                  </span>
                )}
                {doctor.languages?.length > 0 && (
                  <span className="flex items-center gap-1.5 text-xs bg-white/10 text-white px-3 py-1.5 rounded-full font-medium">
                    <Languages size={11} className="text-bronze" /> {doctor.languages.join(', ')}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── BODY ── */}
      <section className="max-w-5xl mx-auto px-6 py-12 md:py-16 grid md:grid-cols-3 gap-10 md:gap-12">

        {/* LEFT — main content */}
        <div className="md:col-span-2 space-y-10">

          {/* About / Bio */}
          {doctor.bio && (
            <div>
              <div className="flex items-center gap-2 mb-4">
                <span className="w-5 h-5 rounded-full bg-sand flex items-center justify-center shrink-0">
                  <Stethoscope size={11} className="text-primary" />
                </span>
                <h2 className="eyebrow">About</h2>
              </div>
              <p className="text-gray-600 text-sm md:text-base leading-relaxed whitespace-pre-line">{cleanCredentialWording(doctor.bio)}</p>
            </div>
          )}

          {/* Qualifications */}
          {doctor.qualifications && (
            <div>
              <div className="flex items-center gap-2 mb-4">
                <span className="w-5 h-5 rounded-full bg-sand flex items-center justify-center shrink-0">
                  <GraduationCap size={11} className="text-primary" />
                </span>
                <h2 className="eyebrow">Qualifications</h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {doctor.qualifications.split(',').map((q: string, i: number) => (
                  <span key={i} className="text-sm bg-canvas border border-blue-50 text-primary px-3 py-1.5 rounded-full font-medium">
                    {q.trim()}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Specializations */}
          {doctor.specializations?.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-4">
                <span className="w-5 h-5 rounded-full bg-sand flex items-center justify-center shrink-0">
                  <Award size={11} className="text-primary" />
                </span>
                <h2 className="eyebrow">Specializations</h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {doctor.specializations.map((s: string, i: number) => (
                  <span key={i} className="text-sm bg-primary text-white px-3 py-1.5 rounded-full font-medium">
                    {s}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Languages */}
          {doctor.languages?.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-4">
                <span className="w-5 h-5 rounded-full bg-sand flex items-center justify-center shrink-0">
                  <Languages size={11} className="text-primary" />
                </span>
                <h2 className="eyebrow">Languages</h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {doctor.languages.map((l: string, i: number) => (
                  <span key={i} className="text-sm bg-gray-50 border border-gray-100 text-gray-600 px-3 py-1.5 rounded-full font-medium">
                    {l}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Patient Results by this doctor */}
          {siteConfig.showBeforeAfterOnPublic && doctorResults.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="eyebrow">Patient Results by {doctor.name}</h2>
                <Link href="/results" className="text-xs font-semibold text-secondary hover:underline">View all patient results</Link>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                {doctorResults.map((r: any) => (
                  r.slug ? (
                    <Link key={String(r._id)} href={`/results/${r.slug}`} className="block">
                      <SliderCard pair={r} />
                    </Link>
                  ) : <SliderCard key={String(r._id)} pair={r} />
                ))}
              </div>
            </div>
          )}

          {layoutEngineMain && layoutEngineMain.length > 0 && (
            <div className="space-y-8">{layoutEngineMain}</div>
          )}
        </div>

        {/* RIGHT — sticky CTA */}
        <div className="space-y-4">
          <div className="bg-canvas border border-blue-50 rounded-3xl p-6 space-y-4 md:sticky md:top-6">
            <p className="text-xs font-extrabold text-gray-500 uppercase tracking-widest">{sidebarHeading}</p>
            <p className="text-sm text-gray-500 leading-relaxed">
              {sidebarBody}
            </p>
            <Link href="/book"
              className="flex items-center justify-center gap-2 bg-primary text-white py-3 rounded-2xl font-bold text-sm hover:bg-primary-hover hover:-translate-y-0.5 transition-all shadow-md shadow-primary/20">
              <Calendar size={14} /> {siteConfig.consultationCta}
            </Link>
            <p className="text-xs text-gray-500 text-center">No fees · No obligation</p>
          </div>

          {/* Quick stats card */}
          {(doctor.experience > 0 || locationLabel) && (
            <div className="rounded-3xl border border-gray-100 divide-y divide-gray-50 overflow-hidden">
              {doctor.experience > 0 && (
                <div className="flex items-center gap-3 px-4 py-3">
                  <Award size={14} className="text-bronze shrink-0" />
                  <div>
                    <p className="text-xs text-gray-500">Experience</p>
                    <p className="text-sm font-bold text-primary">{doctor.experience}+ Years</p>
                  </div>
                </div>
              )}
              {locationLabel && (
                <div className="flex items-center gap-3 px-4 py-3">
                  <MapPin size={14} className="text-bronze shrink-0" />
                  <div>
                    <p className="text-xs text-gray-500">Available At</p>
                    <p className="text-sm font-bold text-primary capitalize">{locationLabel}</p>
                  </div>
                </div>
              )}
              {doctor.languages?.length > 0 && (
                <div className="flex items-center gap-3 px-4 py-3">
                  <Languages size={14} className="text-bronze shrink-0" />
                  <div>
                    <p className="text-xs text-gray-500">Languages</p>
                    <p className="text-sm font-bold text-primary">{doctor.languages.join(' · ')}</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {layoutEngineSidebar && layoutEngineSidebar.length > 0 && (
            <div className="space-y-4">{layoutEngineSidebar}</div>
          )}
        </div>
      </section>

      {/* ── BOTTOM CTA ── */}
      <section className="bg-primary py-14">
        <div className="max-w-3xl mx-auto px-6 text-center">
          <p className="text-xs font-extrabold uppercase tracking-[0.25em] text-champagne mb-3">Ready to Begin?</p>
          <h2 className="text-2xl md:text-3xl font-headline font-extrabold text-white mb-3">
            {ctaHeading}
          </h2>
          <p className="text-white/60 text-sm mb-8 max-w-md mx-auto">
            {ctaBody}
          </p>
          <Link href="/book"
            className="inline-flex items-center gap-2 bg-champagne text-primary px-8 py-3.5 rounded-2xl font-extrabold text-sm hover:-translate-y-0.5 transition shadow-lg">
            <Calendar size={15} /> {siteConfig.consultationCta}
          </Link>
        </div>
      </section>

    </div>
  );
}
