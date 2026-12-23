import Image from "next/image";
import Link from "next/link";
import { HOMEPAGE_DEFAULTS } from "@/app/lib/homepageDefaults";
import FooterLinks from "@/app/components/FooterLinks";
import ContactInfo from "@/app/components/ContactInfo";
import FooterCityPicker from "@/app/components/FooterCityPicker";
import type { SiteConfig } from "@/app/lib/siteConfig";

const DEFAULT_LOGO_URL = `https://res.cloudinary.com/${process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME}/image/upload/f_webp,q_auto,w_300/logo_l7n0ai.png`;

// Every column, the bottom-bar links, and the copyright line all come
// from `data` (a HomepageSection document, edited at Admin → Homepage →
// Footer) — nothing here is hardcoded content, only structure/styling.
// Social icons are deliberately NOT shown here — they're already in
// TopBar, and repeating them in the footer was redundant.
export default async function Footer({ data, siteConfig }: { data?: any; siteConfig?: SiteConfig }) {
  const resolvedData = data ?? HOMEPAGE_DEFAULTS.footer.data;
  const logoUrl = siteConfig?.logoUrl || DEFAULT_LOGO_URL;

  const {
    tagline = "",
    quickLinksHeading = "Quick Links",
    quickLinks = [],
    proceduresHeading = "Our Procedures",
    procedures = [],
    patientCareHeading = "Patient Care",
    patientCare = [],
    contactHeading = "Contact Us",
    contact = {},
    copyright = `© ${new Date().getFullYear()} DR Youth Clinic. All Rights Reserved.`,
    bottomLinks = HOMEPAGE_DEFAULTS.footer.data.bottomLinks,
  } = resolvedData;

  return (
    <footer className="bg-primary text-white">
      {/* pb-10 on its own only clears the fixed MobileStickyBar because
          the layout's `mobile-sticky-offset` wrapper (app/(public)/layout.tsx)
          only wraps {children}, not Footer — Footer renders after it, so
          without its own reserve the copyright/legal-links row below sat
          with zero clearance and was covered by the bar whenever a visitor
          scrolled to the actual bottom of any public page. Same class of
          bug reported and fixed on the LP page's own footer/sticky-bar
          overlap. lg:pb-10 restores the original desktop-only padding. */}
      <div className="max-w-7xl mx-auto px-6 md:px-10 pt-16 pb-[calc(72px+env(safe-area-inset-bottom,0px)+2.5rem)] lg:pb-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-10">

          {/* COL 1 — BRAND */}
          <div className="md:col-span-1 space-y-5">
            <Link href="/" className="inline-block">
              <Image
                src={logoUrl}
                alt="DR Youth Clinic"
                width={130}
                height={44}
                className="object-contain brightness-0 invert"
              />
            </Link>
            <p className="text-white/60 text-sm leading-relaxed">{tagline}</p>
          </div>

          {/* COL 2 — QUICK LINKS */}
          <FooterLinks heading={quickLinksHeading} links={quickLinks} />

          {/* COL 3 — OUR PROCEDURES */}
          <FooterLinks heading={proceduresHeading} links={procedures} />

          {/* COL 4 — PATIENT CARE */}
          <div>
            {/* h3, not h4 — see FooterLinks.tsx's own comment on the same
                heading-order fix, applied consistently across every
                footer column. */}
            <h3 className="text-sm font-bold mb-5 tracking-wide">{patientCareHeading}</h3>
            <ul className="space-y-3">
              {patientCare.filter((p: any) => (siteConfig?.showBeforeAfterOnPublic || p.href !== "/results") && (siteConfig?.showHowItWorksPage || !p.href?.startsWith("/treatments/how-it-works")) && (siteConfig?.showExploreTreatmentsPage || !p.href?.startsWith("/explore-treatments"))).map((p: any, i: number) => (
                <li key={i}>
                  <Link
                    href={p.href}
                    className="block py-1.5 text-white/60 text-sm hover:text-white transition"
                  >
                    {p.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* COL 5 — CONTACT */}
          <div>
            {/* h3, not h4 — see FooterLinks.tsx's own comment. */}
            <h3 className="text-sm font-bold mb-5 tracking-wide">{contactHeading}</h3>
            {/* Address/phone now resolve to the VISITOR'S actual branch
                (client-side — see ContactInfo.tsx for why, same reasoning
                as FooterLinks.tsx), not one fixed branch's info for every
                visitor. `contact.address`/`contact.phone` (the admin's
                Homepage → Footer default) are the fallback shown before
                that resolves and for a branch with nothing of its own set.
                Email has no per-branch concept in this schema — stays the
                one admin-configured address. */}
            <FooterCityPicker />
            <ContactInfo defaultAddress={contact.address} defaultPhone={contact.phone} defaultEmail={contact.email} />
          </div>
        </div>

        {/* BOTTOM BAR */}
        <div className="mt-12 pt-6 border-t border-white/10 space-y-4">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <p className="text-white/60 text-xs">{String(copyright).replace(/©\s*\d{4}/, `© ${new Date().getFullYear()}`)}</p>
          </div>
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-5 gap-y-2">
            {bottomLinks.map((l: any, i: number) => (
              <Link
                key={i}
                href={l.href}
                // Footer is a dark navy background — same dark-background
                // exception as TopBar.tsx (see that file's own comment):
                // the darkened #A25607 at 70% opacity measured 1.85:1 here
                // in a real Lighthouse audit (badly fails); the original
                // bright #F5A623 at full opacity is 7.16:1. Dropping the
                // /70 entirely rather than restoring it, since even the
                // ORIGINAL 70%-opacity version only reached ~4.08:1 —
                // marginal at best for 12px text — full opacity is the
                // one that's actually safe.
                className={l.accent
                  ? "text-champagne text-xs hover:text-white transition font-medium"
                  : "text-white/60 text-xs hover:text-white/90 transition"}
              >
                {l.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
