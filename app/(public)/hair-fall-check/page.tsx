import type { Metadata } from "next";
import HairFallCheckPage from "@/app/components/hairFallCheck/HairFallCheckPage";
import { getSiteConfig } from "@/app/lib/siteConfig";
import { metaDescription, pageTitle } from "@/app/lib/seoText";
import { HAIR_FALL_CHECK_PATH } from "@/app/lib/hairFallCheck";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "";

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const { skinQuizFree } = await getSiteConfig();
  const title = "Hair Fall Check – 1-Minute Online Hair Loss Check";
  const description = metaDescription(
    `Losing more hair than usual? Take DR Youth Clinic's ${skinQuizFree ? "free " : ""}1-minute hair fall check to see how concerning it looks and what may be adding to it, then talk to a doctor in Chennai, Bangalore, Coimbatore or Kochi.`
  );
  return {
    title: pageTitle(title),
    description,
    alternates: { canonical: `${SITE_URL}${HAIR_FALL_CHECK_PATH}` },
    openGraph: { title: `${title} | DR Youth Clinic`, description, url: `${SITE_URL}${HAIR_FALL_CHECK_PATH}`, siteName: "DR Youth Clinic", type: "website" },
  };
}

export default async function Page() {
  const { skinQuizFree } = await getSiteConfig();
  return <HairFallCheckPage checkFree={skinQuizFree} />;
}
