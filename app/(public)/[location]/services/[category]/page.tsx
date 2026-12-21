import { categorySlug } from '@/app/lib/serviceCategories';
import { toTelHref } from '@/app/lib/phone';
import type { Metadata } from 'next';
import { cleanCredentialWording } from '@/app/lib/patientClaims';
import FocalImage from '@/app/components/media/FocalImage';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, ArrowRight, CheckCircle, Clock, IndianRupee, Zap } from 'lucide-react';
import { connectDB } from '@/app/lib/mongodb';
import { Service } from '@/app/models/Service';
import { locations } from '@/app/data/locations';
import { getSiteConfig } from '@/app/lib/siteConfig';
import { getEffectiveSlug } from '@/app/lib/serviceSeo';
import { getCachedCategories } from '@/app/lib/getCachedCategories';
import { resolveBanner } from '@/app/lib/banners/resolveBanner';
import BannerCarousel from '@/app/components/banners/BannerCarousel';
import BannerRenderer from '@/app/components/banners/BannerRenderer';
import HomepageOfferSplash from '@/app/components/banners/HomepageOfferSplash';
import { unstable_cache } from 'next/cache';
import { cache } from 'react';
import { LocationContent } from '@/app/models/LocationContent';

export const revalidate = 300;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || '';

// The branch's real, admin-editable number — same source as the treatment
// page's getCachedClinicInfo. loc.phone (app/data/locations.ts) is a static
// placeholder that was being shown as the "Call" number here.
const getCachedBranchPhone = unstable_cache(
  async (location: string): Promise<string> => {
    try {
      await connectDB();
      const doc = await (LocationContent as any).findOne({ location }).select('clinicInfo.phone').lean();
      return doc?.clinicInfo?.phone || '';
    } catch { return ''; }
  },
  ['category-page-branch-phone'],
  { revalidate: 300, tags: ['location-content'] }
);

interface PageProps {
  params: Promise<{ location: string; category: string }>;
}

// null = the lookup failed (never treat as "no treatments": a database blip
// must not noindex the page); [] = this city really has none in the category.
// cache(): generateMetadata and the page share one query per request.
const getServicesForCategory = cache(async (location: string, category: string): Promise<any[] | null> => {
  try {
    await connectDB();
    const loc = location.toLowerCase();
    const services = await Service.find({
      status: 'active',
      category,
      $or: [
        { targetLocations: loc },
        { targetLocations: { $exists: false }, location: { $in: [loc, 'all'] } },
      ],
    } as any)
      .sort({ createdAt: -1 })
      .lean() as any[];
    // Normalize urlSlug to this city's effective slug here, at the data
    // boundary, so every card/link downstream can keep using `svc.urlSlug`
    // unchanged instead of every render site needing to know about overrides.
    return services.map((s) => ({ ...s, urlSlug: getEffectiveSlug(s, loc) }));
  } catch {
    return null;
  }
});

// Used to detect old-style service slugs that ended up at this route
async function findServiceBySlug(location: string, slug: string) {
  try {
    await connectDB();
    const loc = location.toLowerCase();
    const candidates = await Service.find({
      status: 'active',
      $or: [
        { targetLocations: loc },
        { targetLocations: { $exists: false }, location: { $in: [loc, 'all'] } },
      ],
    } as any).select('category urlSlug targetLocations location locationSeo').lean() as any[];
    const match = candidates.find((s) => getEffectiveSlug(s, loc) === slug);
    return match ? { ...match, urlSlug: getEffectiveSlug(match, loc) } : null;
  } catch {
    return null;
  }
}

export async function generateStaticParams() {
  const categories = await getCachedCategories();
  return categories.map((cat: any) => ({ category: cat.slug }));
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const params = await props.params;
  const loc = locations[params.location];
  if (!loc) return {};
  const catSlug = params.category.toLowerCase();
  const categories = await getCachedCategories();
  const meta = categories.find((c: any) => c.slug === catSlug);
  if (!meta) return {};
  const city = loc.name;
  // A city with no treatments in this category shows only an empty state —
  // a thin page Google reports as a soft 404. Kept out of the index (and out
  // of the sitemap, see siteUrlInventory.ts) until a treatment is added.
  const services = await getServicesForCategory(params.location, meta.dbKey);
  const isEmpty = Array.isArray(services) && services.length === 0;
  return {
    ...(isEmpty ? { robots: { index: false, follow: true } } : {}),
    title: `${meta.label} in ${city}`,
    description: `Explore ${meta.label.toLowerCase()} treatments at DR Youth Clinic ${city}. ${meta.description.slice(0, 100)}...`,
    alternates: { canonical: `${SITE_URL}/${params.location}/services/${catSlug}` },
    openGraph: {
      title: `${meta.label} in ${city} | DR Youth Clinic`,
      description: meta.description,
      url: `${SITE_URL}/${params.location}/services/${catSlug}`,
    },
  };
}

export default async function CategoryPage(props: PageProps) {
  const params = await props.params;
  const loc = locations[params.location];
  if (!loc) notFound();

  const catSlug = params.category.toLowerCase();
  const categories = await getCachedCategories();
  const meta: any = categories.find((c: any) => c.slug === catSlug);

  // If not a valid category slug, check if it's an old service URL and redirect
  if (!meta) {
    const svc = await findServiceBySlug(params.location, params.category);
    if (svc) {
      redirect(`/${params.location}/services/${categorySlug(svc.category)}/${svc.urlSlug}`);
    }
    notFound();
  }

  const accent = meta.accentColor || '#3b82f6';
  const [servicesOrNull, siteConfig, categoryBanners, dbBranchPhone] = await Promise.all([
    getServicesForCategory(params.location, meta.dbKey),
    getSiteConfig(),
    resolveBanner({ page: 'category', location: params.location, category: catSlug }),
    getCachedBranchPhone(params.location.toLowerCase()),
  ]);
  const services = servicesOrNull ?? [];
  const branchPhone = dbBranchPhone || siteConfig.publicPhone || loc.phone;
  const city = loc.name;
  // Flash Offer Popup — see app/(public)/page.tsx's splashBanner/
  // carouselBanners split.
  const splashBanner = categoryBanners.find((b: any) => b.splashEnabled) || null;
  const carouselBanners = splashBanner && splashBanner.splashAlsoInRotation === false
    ? categoryBanners.filter((b: any) => String(b._id) !== String(splashBanner._id))
    : categoryBanners;

  return (
    <div className="bg-white min-h-screen">
      <HomepageOfferSplash banner={splashBanner} page="category" />

      {/* ── HERO — active, targeted Banner(s) take over this slot when any
          exist, as a carousel when there's more than one; otherwise this
          category's existing gradient header renders exactly as before.
          Same override-else-fallback pattern used on the homepage/
          location/service pages. ── */}
      {carouselBanners.length > 0 ? (
        <BannerCarousel slides={carouselBanners.map((b: any) => <BannerRenderer key={String(b._id)} banner={b} />)} intervalMs={siteConfig.carouselIntervalMs} />
      ) : (
      <section className={`relative overflow-hidden bg-gradient-to-br ${meta.heroGrad} text-white`}>
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 right-0 w-[500px] h-[500px] rounded-full bg-white/[0.03] translate-x-1/2 -translate-y-1/2" />
          <div className="absolute bottom-0 left-0 w-[300px] h-[300px] rounded-full bg-white/[0.04] -translate-x-1/3 translate-y-1/3" />
          <span className="absolute bottom-0 right-8 text-[180px] leading-none opacity-[0.06] select-none">
            {meta.icon}
          </span>
        </div>

        <div className="max-w-7xl mx-auto px-6 md:px-10 py-8 md:py-10 relative">
          <Link
            href={`/${params.location}/services`}
            className="inline-flex items-center gap-2 text-white/60 hover:text-white transition text-sm font-medium mb-6"
          >
            <ArrowLeft size={15} />
            All Treatments
          </Link>
        </div>

        <div className="max-w-7xl mx-auto px-6 md:px-10 pb-20 md:pb-24 relative">
          <div className="max-w-2xl">
            <span
              className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.22em] opacity-70 mb-6"
              style={{ color: `color-mix(in srgb, ${accent} 55%, white)` }}
            >
              <span className="w-6 h-px bg-current opacity-50" />
              {city} · {meta.tagline}
            </span>

            <div className="flex items-center gap-5 mb-5">
              <span className="text-5xl md:text-6xl">{meta.icon}</span>
              <div>
                <h1 className="text-4xl md:text-5xl font-headline font-extrabold leading-tight tracking-tight">
                  {meta.label} in {city}
                </h1>
                {services.length > 0 && (
                  <span
                    className="inline-block mt-2 text-xs font-bold px-3 py-1 rounded-full"
                    style={{
                      background: `color-mix(in srgb, ${accent} 25%, transparent)`,
                      color: `color-mix(in srgb, ${accent} 45%, white)`,
                    }}
                  >
                    {services.length} treatment{services.length !== 1 ? 's' : ''} available
                  </span>
                )}
              </div>
            </div>

            <p className="text-white/65 text-[15px] md:text-base leading-relaxed max-w-xl mb-8">
              {meta.description}
            </p>

            <Link
              href="/book"
              className="inline-flex items-center gap-2 bg-champagne text-primary px-7 py-3.5 rounded-xl font-bold shadow-lg hover:-translate-y-0.5 transition text-sm"
            >
              {siteConfig.consultationCta}
              <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </section>
      )}

      {/* ── BREADCRUMB ── */}
      <nav className="bg-canvas border-b border-gray-100 py-3">
        <div className="max-w-7xl mx-auto px-6 md:px-10 flex items-center gap-1.5 text-sm text-gray-500">
          <Link href="/" className="hover:text-primary transition">Home</Link>
          <span>/</span>
          <Link href={`/${params.location}`} className="hover:text-primary transition capitalize">{city}</Link>
          <span>/</span>
          <Link href={`/${params.location}/services`} className="hover:text-primary transition">Services</Link>
          <span>/</span>
          <span className="text-primary font-semibold">{meta.label}</span>
        </div>
      </nav>

      {/* ── SERVICE GRID ── */}
      <section className="max-w-7xl mx-auto px-6 md:px-10 py-16">

        {services.length === 0 ? (
          <div className="text-center py-24 space-y-5">
            <span className="text-6xl">{meta.icon}</span>
            <h2 className="text-2xl font-headline font-extrabold text-primary">
              {meta.label} treatments coming soon
            </h2>
            <p className="text-gray-500 max-w-md mx-auto">
              We&apos;re preparing specialised treatments for this category in {city}. Book a
              consultation and our specialists will guide you.
            </p>
            <Link
              href="/book"
              className="inline-flex items-center gap-2 bg-primary text-white px-7 py-3.5 rounded-xl font-bold text-sm hover:-translate-y-0.5 transition mt-4"
            >
              Book a Consultation
              <ArrowRight size={15} />
            </Link>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between mb-10">
              <h2 className="text-2xl md:text-3xl font-headline font-extrabold text-primary">
                {services.length} {meta.label} Treatment{services.length !== 1 ? 's' : ''} in {city}
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {services.map((svc: any) => (
                <ServiceCard
                  key={String(svc._id)}
                  svc={svc}
                  location={params.location}
                  category={catSlug}
                  showPrice={siteConfig.showPriceOnCards}
                  showDuration={siteConfig.showDurationOnCards}
                />
              ))}
            </div>

            {/* Treatment Comparison Center */}
            {services.length >= 2 && (
              <div className="mt-16">
                <div className="text-center mb-6">
                  <p className="text-secondary text-xs font-bold uppercase tracking-widest mb-1">Treatment Comparison Center</p>
                  <h3 className="text-2xl font-headline font-extrabold text-primary">Compare {meta.label} Treatments</h3>
                  <p className="text-gray-500 text-sm mt-1">Side-by-side overview to help you find the right fit</p>
                </div>

                {/* Comparison table — horizontal scroll on mobile */}
                <div className="overflow-x-auto -mx-2 px-2">
                  <table className="w-full min-w-[540px] border-collapse rounded-2xl overflow-hidden shadow-sm border border-gray-100">
                    <thead>
                      <tr className="bg-primary text-white text-xs">
                        <th className="py-3 px-4 text-left font-semibold text-white/50 uppercase tracking-wider w-28">Attribute</th>
                        {services.slice(0, 4).map((s: any) => (
                          <th key={String(s._id)} className="py-3 px-4 text-left font-bold">{s.name}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50 text-sm">
                      {[
                        siteConfig.showPriceOnCards && { label: 'Price from', getValue: (s: any) => `₹${(s.price ?? 0).toLocaleString('en-IN')}` },
                        { label: 'Duration', getValue: (s: any) => `${s.duration} min` },
                        { label: 'Sessions', getValue: (s: any) => s.sessionsRequired || '—' },
                        { label: 'Recovery', getValue: (s: any) => s.recoveryTime || 'Minimal' },
                        { label: 'Ideal for', getValue: (s: any) => s.idealFor?.slice(0, 2).join(', ') || '—' },
                      ].filter(Boolean).map((row: any, ri) => (
                        <tr key={ri} className={ri % 2 === 0 ? 'bg-white' : 'bg-canvas'}>
                          <td className="py-3 px-4 text-xs font-bold text-gray-500 uppercase tracking-wider">{row.label}</td>
                          {services.slice(0, 4).map((s: any) => (
                            <td key={String(s._id)} className="py-3 px-4 text-gray-700 font-medium">{row.getValue(s)}</td>
                          ))}
                        </tr>
                      ))}
                      <tr className="bg-canvas">
                        <td className="py-3 px-4 text-xs font-bold text-gray-500 uppercase tracking-wider">Book</td>
                        {services.slice(0, 4).map((s: any) => (
                          <td key={String(s._id)} className="py-3 px-4">
                            <Link
                              href={`/${params.location}/services/${catSlug}/${s.urlSlug}`}
                              className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:text-secondary transition"
                            >
                              View <ArrowRight size={11} />
                            </Link>
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="text-center mt-6">
                  <Link href="/book" className="inline-flex items-center gap-2 bg-primary text-white px-6 py-3 rounded-2xl font-bold text-sm hover:-translate-y-0.5 transition shadow-lg">
                    Get a Personalised Recommendation <ArrowRight size={14} />
                  </Link>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* ── BOTTOM CTA ── */}
      <section className={`bg-gradient-to-br ${meta.heroGrad} py-16 text-white`}>
        <div className="max-w-3xl mx-auto text-center px-6 space-y-4">
          <span className="text-4xl">{meta.icon}</span>
          <h2 className="text-3xl font-headline font-extrabold tracking-tight">
            Ready to begin?
          </h2>
          <p className="text-white/60 max-w-md mx-auto">
            Book a {siteConfig.consultationFree ? 'free ' : ''}consultation with our {city} {meta.label.toLowerCase()} specialists today.
          </p>
          <div className="flex flex-wrap justify-center gap-4 pt-4">
            <Link
              href="/book"
              className="inline-flex items-center gap-2 bg-champagne text-primary px-8 py-4 rounded-xl font-bold shadow-lg hover:-translate-y-0.5 transition"
            >
              {siteConfig.consultationCta}
              <ArrowRight size={16} />
            </Link>
            <a
              href={toTelHref(branchPhone)}
              className="inline-flex items-center gap-2 border border-white/25 text-white px-8 py-4 rounded-xl font-semibold hover:bg-white/10 transition"
            >
              Call {branchPhone}
            </a>
          </div>
        </div>
      </section>

    </div>
  );
}

function ServiceCard({
  svc,
  location,
  category,
  showPrice,
  showDuration,
}: {
  svc: any;
  location: string;
  category: string;
  showPrice: boolean;
  showDuration: boolean;
}) {
  const hasIdealFor = svc.idealFor?.length > 0;

  return (
    <Link
      href={`/${location}/services/${category}/${svc.urlSlug}`}
      className="group flex flex-col bg-white rounded-2xl overflow-hidden border border-gray-100 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300"
    >
      {/* IMAGE — 4:5, matches the site's Service Card ratio standard */}
      <FocalImage
        image={svc.heroImage}
        aspectRatio="4/5"
        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
        alt={svc.name}
        className="bg-canvas"
        imgClassName="group-hover:scale-105 transition-transform duration-500"
        fallbackEmoji="✨"
      >
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />

        {/* price pill */}
        {showPrice && (
          <div className="absolute bottom-3 left-3 flex items-center gap-1 bg-white/95 backdrop-blur-sm text-primary px-3 py-1.5 rounded-full shadow-sm">
            <IndianRupee size={12} className="shrink-0" />
            <span className="text-xs font-extrabold">{(svc.price ?? 0).toLocaleString('en-IN')}</span>
          </div>
        )}
        {/* duration pill */}
        {showDuration && (
          <div className="absolute bottom-3 right-3 flex items-center gap-1 bg-white/95 backdrop-blur-sm text-gray-600 px-3 py-1.5 rounded-full shadow-sm">
            <Clock size={11} className="shrink-0" />
            <span className="text-xs font-semibold">{svc.duration} min</span>
          </div>
        )}
      </FocalImage>

      {/* CONTENT */}
      <div className="flex flex-col flex-1 p-5">
        <h3 className="font-headline font-extrabold text-primary text-lg leading-snug mb-1.5 group-hover:text-[#3b82f6] transition-colors">
          {svc.name}
        </h3>

        {/* Sessions + Recovery quick facts */}
        {(svc.sessionsRequired || svc.recoveryTime) && (
          <div className="flex flex-wrap gap-2 mb-3">
            {svc.sessionsRequired && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold bg-blue-50 text-primary px-2 py-1 rounded-full">
                <Zap size={9} className="text-secondary" /> {svc.sessionsRequired}
              </span>
            )}
            {svc.recoveryTime && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold bg-green-50 text-green-700 px-2 py-1 rounded-full">
                <CheckCircle size={9} /> {svc.recoveryTime}
              </span>
            )}
          </div>
        )}

        {(svc.heroDescription || svc.narrative) && (
          <p className="text-sm text-gray-500 leading-relaxed line-clamp-2 mb-3">
            {cleanCredentialWording(svc.heroDescription || svc.narrative?.slice(0, 200) || '')}
          </p>
        )}

        {/* idealFor tags */}
        {hasIdealFor && (
          <div className="flex flex-wrap gap-1.5 mb-3">
            {svc.idealFor.slice(0, 3).map((tag: string, i: number) => (
              <span key={i} className="text-xs bg-canvas border border-blue-50 text-gray-500 px-2 py-0.5 rounded-full">
                {tag}
              </span>
            ))}
          </div>
        )}

        {/* key benefits */}
        {svc.benefits?.length > 0 && (
          <ul className="space-y-1.5 mb-4">
            {svc.benefits.slice(0, 2).map((b: any, i: number) => (
              <li key={i} className="flex items-center gap-2 text-sm text-gray-600">
                <span className="text-base leading-none shrink-0">{b.icon}</span>
                <span className="truncate">{b.title}</span>
              </li>
            ))}
          </ul>
        )}

        {/* CTA row */}
        <div className="mt-auto pt-3 border-t border-gray-50 flex items-center justify-between">
          <span className="text-xs text-primary font-semibold group-hover:text-[#3b82f6] transition-colors">View Treatment</span>
          <ArrowRight
            size={15}
            className="text-primary group-hover:translate-x-1 group-hover:text-[#3b82f6] transition-all"
          />
        </div>
      </div>
    </Link>
  );
}
