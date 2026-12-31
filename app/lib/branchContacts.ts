import { unstable_cache } from 'next/cache';
import { connectDB } from '@/app/lib/mongodb';
import { LocationContent } from '@/app/models/LocationContent';
import { CACHE_SAFETY_NET_SECONDS } from '@/app/lib/cacheConfig';
import type { BranchContacts } from '@/app/lib/siteConfigTypes';

// Every branch's own phone, WhatsApp, address and hours (Admin → Locations), given to the
// public layout so a city page carries its branch's number in the HTML itself,
// instead of the general number until a browser request replaces it.
export const getBranchContacts = unstable_cache(
  async (): Promise<BranchContacts> => {
    try {
      await connectDB();
      const docs = (await (LocationContent as any)
        .find({}).select('location clinicInfo.address clinicInfo.phone clinicInfo.publicWhatsApp clinicInfo.hours').lean()) as any[];
      const out: BranchContacts = {};
      for (const d of docs) {
        if (!d.location) continue;
        out[d.location.toLowerCase()] = {
          address: d.clinicInfo?.address?.trim() || '',
          phone: d.clinicInfo?.phone?.trim() || '',
          whatsapp: d.clinicInfo?.publicWhatsApp?.trim() || '',
          hours: (d.clinicInfo?.hours ?? []).map((h: any) => ({ day: String(h?.day ?? ''), hours: String(h?.hours ?? '') })),
        };
      }
      return out;
    } catch {
      return {};
    }
  },
  ['branch-contacts-v3'],
  { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['location-content'] }
);
