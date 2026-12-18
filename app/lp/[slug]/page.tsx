import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Script from 'next/script';
import { connectDB } from '@/app/lib/mongodb';
import { LandingPage } from '@/app/models/LandingPage';
import { pageTitle } from '@/app/lib/seoText';
import { getSiteConfig } from '@/app/lib/siteConfig';
import ContactClickTracker from '@/app/components/ContactClickTracker';
import { consultationWording } from '@/app/lib/consultationWording';
import { getAnalyticsConfig } from '@/app/lib/analyticsConfig';
import LpRenderer from '@/app/components/lp/LpRenderer';
import { scrubClaims } from '@/app/lib/patientClaims';
import LpHeader from '@/app/components/lp/LpHeader';
import LpFooter from '@/app/components/lp/LpFooter';
import StickyCta from '@/app/components/lp/StickyCta';
import { renderZoneSections } from '@/app/components/layoutEngine/renderZoneSections';
import { resolveBanner } from '@/app/lib/banners/resolveBanner';
import HomepageOfferSplash from '@/app/components/banners/HomepageOfferSplash';
import GtmScript from '@/app/components/analytics/GtmScript';
import { buildLpMetaPixelScript } from '@/app/lib/lpMetaPixel';
import { getVisitorBranch, getBranchNumbers } from '@/app/lib/visitorBranchServer';

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? '').replace(/\/$/, '');

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
}

async function getLP(slug: string, previewMode = false) {
  await connectDB();
  const query = previewMode
    ? { slug }
    : { slug, status: 'published' };
  const lp = await (LandingPage as any).findOne(query).lean() as any;
  return lp ? JSON.parse(JSON.stringify(lp)) : null;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const isPreview = searchParams?.preview === '1';
  try {
    const lp = await getLP(params.slug, isPreview);
    if (!lp) return { title: 'Not Found' };

    const { seo, title } = consultationWording({ seo: lp.seo ?? {}, title: lp.title }, (await getSiteConfig()).consultationFree);
    return {
      title: pageTitle(seo.title || title),
      description: seo.description || 'Expert skin, hair, and laser treatments at DR Youth Clinic.',
      keywords: seo.keywords || undefined,
      openGraph: seo.ogImage
        ? {
            title: seo.title || title,
            description: seo.description,
            images: [{ url: seo.ogImage, width: 1200, height: 630, alt: seo.title || title }],
          }
        : undefined,
      alternates: { canonical: `${SITE_URL}/lp/${params.slug}` },
      robots: { index: false, follow: false },
    };
  } catch {
    return { title: 'DR Youth Clinic' };
  }
}

export const dynamic = 'force-dynamic';

export default async function LandingPagePublic(props: Props) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const isPreview = searchParams?.preview === '1';

  let lp: any = null;
  try {
    lp = await getLP(params.slug, isPreview);
  } catch (err) {
    console.error('[LP page] DB error for slug:', params.slug, err);
    notFound();
  }

  if (!lp) notFound();

  // Increment visitor count (published only — don't count preview visits)
  if (!isPreview && lp.status === 'published') {
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
    fetch(`${baseUrl}/api/lp/${params.slug}/visit`, { method: 'POST' }).catch(() => {});
  }

  const siteConfig = await getSiteConfig();
  // The site's global GTM lives in app/(public)/layout.tsx, which does NOT
  // wrap /lp/* (this route sits outside the (public) group) — so it's
  // rendered explicitly below via the same shared <GtmScript>. Without that,
  // LPs shipped with no Google tag at all (Tag Assistant: "No Google tags
  // found") while every LP-specific trigger in the container sat dead.
  // When global GTM is active, an LP's own tracking.gtmId/metaPixelId/
  // googleAdsId fields are suppressed so nothing double-fires (GTM routes
  // GA4/Ads/Pixel itself); a clinic running without global GTM still gets
  // the LP-level fields firing directly, exactly as before.
  const analytics = await getAnalyticsConfig();
  const tracking = analytics.gtmActive ? {} : (lp.tracking ?? {});
  // Exception: the page's own Meta Pixel. GTM's container doesn't know about
  // a per-campaign pixel, so it must load here or its dataset gets nothing.
  const lpPixelScript = buildLpMetaPixelScript(lp.tracking?.metaPixelId, { gtmActive: analytics.gtmActive });
  const heroSection = consultationWording(lp.sections, siteConfig.consultationFree)?.find((s: any) => s.type === 'hero');
  const heroData = heroSection?.data ?? {};
  const locationSection = lp.sections?.find((s: any) => s.type === 'location');
  const locationData = locationSection?.data ?? {};
  const pagePhone = heroData.phone || siteConfig.publicPhone;
  const pageWhatsapp = heroData.whatsapp || siteConfig.publicWhatsApp;
  let phone = pagePhone;
  let whatsapp = pageWhatsapp;
  let sections: any[] = consultationWording(lp.sections ?? [], siteConfig.consultationFree);

  // "Use visitor's branch numbers" (admin toggle): generic pages with no
  // campaign tracking number show the visitor's branch Call/WhatsApp instead,
  // matching the main site. Rendered on the server (this page is dynamic), so
  // the right number is in the first paint. Any section number equal to the
  // page's own number is swapped too (hero, CTA); a different number in a
  // section, such as a toll-free line, is left alone.
  if (lp.followVisitorBranch) {
    const branch = await getVisitorBranch();
    const branchNumbers = branch ? await getBranchNumbers(branch) : null;
    if (branchNumbers) {
      const digits = (s: unknown) => String(s ?? '').replace(/\D/g, '').slice(-10);
      const swap = (value: unknown, own: string, replacement: string) =>
        replacement && typeof value === 'string' && value.trim() && digits(value) === digits(own) ? replacement : value;
      phone = branchNumbers.phone || pagePhone;
      whatsapp = branchNumbers.whatsapp || branchNumbers.phone || pageWhatsapp;
      sections = sections.map((s: any) =>
        s?.data && ('phone' in s.data || 'whatsapp' in s.data)
          ? {
              ...s,
              data: {
                ...s.data,
                ...('phone' in s.data ? { phone: swap(s.data.phone, pagePhone, phone) } : {}),
                ...('whatsapp' in s.data ? { whatsapp: swap(s.data.whatsapp, pageWhatsapp, whatsapp) } : {}),
              },
            }
          : s,
      );
    }
  }

  // Content Layout Engine — additive main-zone sections, opt-in via
  // `layoutEngineEnabled`. `lp.sections` keeps rendering through LpRenderer
  // exactly as before; this only adds extra registry sections after it,
  // before the footer. `formAnchorId` is bound to the existing hardcoded
  // 'lp-form' id so any Treatment CTA / Doctor / Offer Banner section added
  // here still scrolls to the real form section already in `lp.sections`.
  const layoutEngineMain = lp.layoutEngineEnabled
    ? await renderZoneSections({
        pageType: 'landing',
        pageId: String(lp._id),
        context: { page: { slug: params.slug, formAnchorId: 'lp-form' } },
        zone: 'main',
      })
    : null;

  // Flash Offer Popup — landing pages have no existing Banner
  // carousel/hero-takeover mechanism (an LP is its own fully custom
  // lp.sections build), so this is purely an additional overlay, not a
  // replacement for anything already there. Skipped in preview mode, same
  // "not a real visitor" reasoning as the tracking scripts and visit-count
  // increment just above.
  const lpBanners = isPreview ? [] : await resolveBanner({ page: 'landing', slug: params.slug });
  const splashBanner = lpBanners.find((b: any) => b.splashEnabled) || null;

  return (
    <>
      {/* Draft preview banner */}
      {isPreview && lp.status !== 'published' && (
        <div className="fixed top-0 left-0 right-0 z-[100] bg-amber-500 text-amber-950 text-xs font-bold text-center py-2 px-4">
          ⚠️ PREVIEW — This page is in <span className="uppercase">{lp.status}</span> mode and not publicly visible
        </div>
      )}

      <HomepageOfferSplash banner={splashBanner} page="landing" />
      {!isPreview && <ContactClickTracker branch={locationData.city} />}

      {/* Site-wide GTM (skip in preview — admin previews aren't real visits) */}
      {!isPreview && <GtmScript analytics={analytics} />}

      {/* LP-specific tracking scripts (skip in preview) */}
      {!isPreview && tracking.gtmId && (
        <Script id={`lp-gtm-${lp._id}`} strategy="afterInteractive">{`
          (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});
          var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';
          j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;
          f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${tracking.gtmId}');
        `}</Script>
      )}

      {/* This page's own Meta Pixel loads even with GTM on (see lpMetaPixel.ts). */}
      {!isPreview && lpPixelScript && (
        <Script id={`lp-pixel-${lp._id}`} strategy="afterInteractive">{lpPixelScript}</Script>
      )}

      {!isPreview && tracking.googleAdsId && (
        <>
          <Script
            async
            src={`https://www.googletagmanager.com/gtag/js?id=${tracking.googleAdsId}`}
            strategy="afterInteractive"
          />
          <Script id={`lp-gads-${lp._id}`} strategy="afterInteractive">{`
            window.dataLayer=window.dataLayer||[];
            function gtag(){dataLayer.push(arguments);}
            gtag('js',new Date());
            gtag('config','${tracking.googleAdsId}');
          `}</Script>
        </>
      )}

      {/* pb-20 reserves space for StickyCta's fixed mobile bottom bar
          (~64-70px tall) — without it, the last bit of real content (the
          form's submit button/trust badge, or the footer's own last row)
          sits directly under the fixed bar with zero clearance and gets
          visually covered whenever the bar is showing. lg:pb-0 because the
          bar is mobile-only (StickyCta's own `lg:hidden`) — desktop uses a
          different, non-overlapping right-side strip. */}
      <div className={`min-h-screen bg-white pb-20 lg:pb-0 ${isPreview && lp.status !== 'published' ? 'pt-8' : ''}`}>
        <LpHeader
          phone={phone}
          whatsapp={whatsapp}
          ctaText={heroData.ctaPrimary?.text || (siteConfig.consultationFree ? 'Book Free Slot' : 'Book a Slot')}
          logoUrl={siteConfig.logoUrl}
        />

        <LpRenderer
          sections={scrubClaims(sections)}
          form={consultationWording(lp.form, siteConfig.consultationFree) ?? {
            fields: [],
            submitText: siteConfig.consultationCta,
            successMessage: "Thank you! We'll call you within 2 hours.",
          }}
          slug={params.slug}
          variant="A"
          consultationFree={siteConfig.consultationFree}
          carouselIntervalMs={siteConfig.carouselIntervalMs}
        />

        {layoutEngineMain && layoutEngineMain.length > 0 && (
          <div className="space-y-0">{layoutEngineMain}</div>
        )}

        <LpFooter phone={phone} whatsapp={whatsapp} city={locationData.city} branches={locationData.branches} logoUrl={siteConfig.logoUrl} />

        <StickyCta
          phone={phone}
          whatsapp={whatsapp}
          ctaText={heroData.ctaPrimary?.text || siteConfig.consultationCta}
        />

        <div className="h-16 lg:hidden" />
      </div>
    </>
  );
}
