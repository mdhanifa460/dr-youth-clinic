import type { Metadata } from "next";
import { notFound } from "next/navigation";
import HairFallCheckPage from "@/app/components/hairFallCheck/HairFallCheckPage";
import { locations } from "@/app/data/locations";
import { getSiteConfig } from "@/app/lib/siteConfig";
import { getBranchAddresses } from "@/app/lib/branchAddresses";
import { getBranchContacts } from "@/app/lib/branchContacts";
import { metaDescription, pageTitle } from "@/app/lib/seoText";
import { HAIR_FALL_CITIES, hairFallCheckPath, isHairFallCity } from "@/app/lib/hairFallCheck";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "";

export const revalidate = 300;
export const dynamicParams = false;

export function generateStaticParams() {
  return HAIR_FALL_CITIES.map((location) => ({ location }));
}

export async function generateMetadata(props: { params: Promise<{ location: string }> }): Promise<Metadata> {
  const { location } = await props.params;
  if (!isHairFallCity(location)) return {};
  const city = locations[location].name;
  const { skinQuizFree } = await getSiteConfig();
  const title = `Hair Fall Check in ${city} – 1-Minute Hair Loss Check`;
  const description = metaDescription(
    `Hair fall in ${city}? Take a ${skinQuizFree ? "free " : ""}1-minute check to see how concerning it looks and what may be adding to it, then see a doctor at DR Youth Clinic ${city}.`
  );
  const url = `${SITE_URL}${hairFallCheckPath(location)}`;
  return {
    title: pageTitle(title),
    description,
    alternates: { canonical: url },
    openGraph: { title: `${title} | DR Youth Clinic`, description, url, siteName: "DR Youth Clinic", type: "website" },
  };
}

export default async function Page(props: { params: Promise<{ location: string }> }) {
  const { location } = await props.params;
  if (!isHairFallCity(location)) notFound();
  const [{ skinQuizFree }, addresses, contacts] = await Promise.all([getSiteConfig(), getBranchAddresses(), getBranchContacts()]);
  return <HairFallCheckPage city={location} address={addresses[location]} hours={contacts[location]?.hours} checkFree={skinQuizFree} />;
}
