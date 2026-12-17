import { locations } from "@/app/data/locations";
import { CLOUDINARY_LOGO_URL } from "@/app/lib/legacyImageUrls";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || '';

// The brand as a whole (every page) vs each physical branch (city pages).
// Google treats MedicalClinic/LocalBusiness as a physical place that must
// have an address, so the brand-wide block is a MedicalOrganization and
// only the branch blocks are clinics, each linked back to the brand.
export const ORGANIZATION_ID = `${SITE_URL}/#organization`;

// "!2d<lng>!3d<lat>" (Google Maps embed links) or "q=<lat>,<lng>". Returns
// null when the link has no coordinates; never guesses.
export function parseMapCoordinates(url: string | undefined | null): { latitude: number; longitude: number } | null {
  if (!url) return null;
  const pb = url.match(/!2d(-?\d+(?:\.\d+)?)!3d(-?\d+(?:\.\d+)?)/);
  const q = url.match(/[?&](?:q|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  const lat = pb ? Number(pb[2]) : q ? Number(q[1]) : NaN;
  const lng = pb ? Number(pb[1]) : q ? Number(q[2]) : NaN;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { latitude: lat, longitude: lng };
}

// Indian PIN code (6 digits, sometimes written "600 040") from an address.
export function extractPostalCode(address: string | undefined | null): string {
  const all = [...String(address || '').matchAll(/\b(\d{3})\s?(\d{3})\b/g)];
  const last = all[all.length - 1];
  return last ? last[1] + last[2] : '';
}

export function OrganizationSchema({ phone, instagramUrl, facebookUrl, youtubeUrl }: {
  phone?: string;
  instagramUrl?: string;
  facebookUrl?: string;
  youtubeUrl?: string;
  schemaType?: string;
}) {
  const sameAs = [
    facebookUrl  || "https://www.facebook.com/dryouthclinic",
    instagramUrl || "https://www.instagram.com/dryouthclinic",
    youtubeUrl   || "https://www.youtube.com/@dryouthclinic",
  ].filter(Boolean);

  const schema = {
    "@context": "https://schema.org",
    "@type": "MedicalOrganization",
    "@id": ORGANIZATION_ID,
    name: "DR Youth Clinic",
    url: SITE_URL,
    logo: CLOUDINARY_LOGO_URL,
    description: "Skin, hair and aesthetic treatment clinic",
    sameAs,
    ...(phone ? {
      contactPoint: {
        "@type": "ContactPoint",
        contactType: "Customer Service",
        telephone: phone,
      },
    } : {}),
    areaServed: Object.values(locations).map((loc) => ({
      "@type": "City",
      name: loc.name,
    })),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}

const REGION_BY_LOCATION: Record<string, string> = {
  chennai: "Tamil Nadu", coimbatore: "Tamil Nadu", bangalore: "Karnataka", kochi: "Kerala",
};

const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function to24h(h: string, m: string, ap: string) {
  let hour = Number(h) % 12;
  if (ap.toUpperCase() === "PM") hour += 12;
  return `${String(hour).padStart(2, "0")}:${m}`;
}

// Built from the hours shown on the page, so search engines and patients see the
// same thing. Rows it can't read ("Closed", "By appointment") are left out.
export function toOpeningHoursSpec(hours: { day: string; hours: string }[]) {
  return hours.flatMap((row) => {
    const time = row.hours.match(/(\d{1,2}):(\d{2})\s*(AM|PM)\s*[-–]\s*(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    if (!time) return [];
    const range = row.day.match(/(\w+)\s*[-–]\s*(\w+)/);
    const index = (d: string) => WEEK.findIndex((w) => w.toLowerCase().startsWith(d.slice(0, 3).toLowerCase()));
    const dayOfWeek = range
      ? WEEK.slice(index(range[1]), index(range[2]) + 1)
      : WEEK.filter((w) => w.toLowerCase().startsWith(row.day.trim().slice(0, 3).toLowerCase()));
    if (!dayOfWeek.length) return [];
    return [{
      "@type": "OpeningHoursSpecification",
      dayOfWeek,
      opens: to24h(time[1], time[2], time[3]),
      closes: to24h(time[4], time[5], time[6]),
    }];
  });
}

interface LocalBusinessProps {
  location: string;
  city: string;
  // DB-sourced overrides — fall back to locations.ts if omitted
  address?: string;
  phone?: string;
  hours?: { day: string; hours: string }[];
  schemaType?: string;
  // Branch photo (Admin → Locations) and map link, when set.
  imageUrl?: string;
  mapEmbedUrl?: string;
}

export function LocalBusinessSchema({ location, city, address, phone, hours, schemaType, imageUrl, mapEmbedUrl }: LocalBusinessProps) {
  const locationData = locations[location];
  if (!locationData) return null;

  const effectiveAddress  = address      || locationData.address;
  const effectivePhone    = phone        || locationData.phone;

  const openingHours = toOpeningHoursSpec(hours?.length ? hours : locationData.hours);
  const postalCode = extractPostalCode(effectiveAddress);
  const geo = parseMapCoordinates(mapEmbedUrl);

  const schema: Record<string, any> = {
    "@context": "https://schema.org",
    "@type": schemaType || "MedicalClinic",
    "@id": `${SITE_URL}/${location}#clinic`,
    name: `DR Youth Clinic - ${city}`,
    url: `${SITE_URL}/${location}`,
    parentOrganization: { "@id": ORGANIZATION_ID },
    address: {
      "@type": "PostalAddress",
      streetAddress: effectiveAddress,
      addressLocality: city,
      addressRegion: REGION_BY_LOCATION[location] || city,
      ...(postalCode ? { postalCode } : {}),
      addressCountry: "IN",
    },
    ...(geo ? { geo: { "@type": "GeoCoordinates", ...geo } } : {}),
    ...(effectivePhone ? { telephone: effectivePhone } : {}),
    image: imageUrl && /^https?:\/\//.test(imageUrl) ? imageUrl : CLOUDINARY_LOGO_URL,
    logo: CLOUDINARY_LOGO_URL,
    description: `Skin, hair and laser treatments at DR Youth Clinic in ${city}`,
    ...(openingHours.length ? { openingHoursSpecification: openingHours } : {}),
  };


  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}

interface FAQItem {
  question: string;
  answer: string;
}

export function FAQSchema({ faqs }: { faqs: FAQItem[] }) {
  if (!faqs || faqs.length === 0) return null;

  const schema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}

interface BreadcrumbItem {
  name: string;
  // Absolute URL. Pass SITE_URL-prefixed paths, matching the existing inline
  // convention in app/(public)/[location]/services/[category]/[slug]/page.tsx.
  url: string;
}

export function BreadcrumbSchema({ items }: { items: BreadcrumbItem[] }) {
  if (!items || items.length === 0) return null;

  const schema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: item.url,
    })),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}

interface VideoObjectProps {
  title: string;
  description: string;
  slug: string;
  thumbnailUrl: string;
  uploadDate: string;
  duration?: string; // free text (e.g. "12 min") — not converted to ISO 8601 since it's admin-entered prose, not a parsed value
  embedUrl: string;
}

// Video's `duration` field is admin-entered free text ("12 min", "1h 5m")
// for display, not a structured value — schema.org's duration property
// requires ISO 8601 ("PT12M"). Best-effort parse common patterns; if it
// doesn't match, omit the field entirely rather than guess or stuff
// unstructured text into an unrelated property.
function toIso8601Duration(text?: string): string | null {
  if (!text) return null;
  const h = text.match(/(\d+)\s*h/i)?.[1];
  const m = text.match(/(\d+)\s*m(?!s)/i)?.[1];
  const s = text.match(/(\d+)\s*s/i)?.[1];
  if (!h && !m && !s) return null;
  return `PT${h ? `${h}H` : ''}${m ? `${m}M` : ''}${s ? `${s}S` : ''}`;
}

// Google's Video rich-result eligibility only needs name/description/
// thumbnailUrl/uploadDate — contentUrl/embedUrl and duration are optional
// but included when available since we already have them for free (embed
// URL from the youtubeId already stored, duration when it parses cleanly).
export function VideoObjectSchema({ title, description, slug, thumbnailUrl, uploadDate, duration, embedUrl }: VideoObjectProps) {
  const isoDuration = toIso8601Duration(duration);
  const schema: Record<string, any> = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: title,
    description: description || title,
    thumbnailUrl: [thumbnailUrl],
    uploadDate,
    embedUrl,
    mainEntityOfPage: { "@type": "WebPage", "@id": `${SITE_URL}/academy/${slug}` },
    ...(isoDuration ? { duration: isoDuration } : {}),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}

interface PhysicianProps {
  name: string;
  jobTitle: string;
  slug: string;
  image?: string;
  qualifications?: string;
  specializations?: string[];
  bio?: string;
  locations?: string[]; // city slugs, or ['all']
}

// The one E-E-A-T signal missing from the site: a credentialed-author
// schema for doctors themselves (BlogPostingSchema already links a doctor
// as reviewer, but the doctor's own profile page had no schema of its own).
// medicalSpecialty must be from schema.org's closed MedicalSpecialty
// enumeration — specializations that don't map to it are still shown to
// users on the page, just omitted here rather than passed through as an
// invalid enum value.
const MEDICAL_SPECIALTY_MAP: Record<string, string> = {
  dermatology: 'Dermatology', dermatologist: 'Dermatology',
  plastic: 'PlasticSurgery', 'cosmetic surgery': 'PlasticSurgery',
};

export function PhysicianSchema({ name, jobTitle, slug, image, qualifications, specializations, bio, locations }: PhysicianProps) {
  const medicalSpecialty = Array.from(
    new Set(
      (specializations || [])
        .map((s) => MEDICAL_SPECIALTY_MAP[s.toLowerCase().trim()])
        .filter(Boolean)
    )
  );

  const schema: Record<string, any> = {
    "@context": "https://schema.org",
    "@type": "Physician",
    name,
    jobTitle,
    url: `${SITE_URL}/doctors/${slug}`,
    ...(image ? { image } : {}),
    ...(bio ? { description: bio } : {}),
    ...(qualifications ? { honorificSuffix: qualifications } : {}),
    ...(medicalSpecialty.length ? { medicalSpecialty } : {}),
    worksFor: {
      "@type": "MedicalClinic",
      name: "DR Youth Clinic",
      url: SITE_URL,
    },
    ...(locations && locations.length && !locations.includes('all')
      ? { areaServed: locations.map((city) => ({ "@type": "City", name: city })) }
      : {}),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}

interface BlogPostingProps {
  title: string;
  description: string;
  slug: string;
  image?: string;
  authorName: string;
  // Only set when the post has a real Doctor reviewer — otherwise the
  // author renders as a Person with just a name, no medical credentials.
  authorCredential?: string;
  datePublished: string;
  dateModified?: string;
}

export function BlogPostingSchema({ title, description, slug, image, authorName, authorCredential, datePublished, dateModified }: BlogPostingProps) {
  const schema: Record<string, any> = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: title,
    description,
    image: image || CLOUDINARY_LOGO_URL,
    author: {
      "@type": "Person",
      name: authorName,
      ...(authorCredential ? { honorificSuffix: authorCredential } : {}),
    },
    publisher: {
      "@type": "Organization",
      name: "DR Youth Clinic",
      logo: { "@type": "ImageObject", url: CLOUDINARY_LOGO_URL },
    },
    datePublished,
    dateModified: dateModified || datePublished,
    mainEntityOfPage: { "@type": "WebPage", "@id": `${SITE_URL}/blog/${slug}` },
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}
