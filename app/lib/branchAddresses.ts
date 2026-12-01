import { unstable_cache } from 'next/cache';
import { connectDB } from '@/app/lib/mongodb';
import { LocationContent } from '@/app/models/LocationContent';
import { CACHE_SAFETY_NET_SECONDS } from '@/app/lib/cacheConfig';

// Each branch's real address as entered in Admin → Locations
// (LocationContent.clinicInfo.address), keyed by city ("chennai", ...).
// app/data/locations.ts only holds short placeholder addresses — use this
// wherever a branch address is shown, falling back to the static one only
// when a city has no admin-entered address yet. Admin location saves
// revalidate the 'location-content' tag (app/api/admin/locations/[city]).
export const getBranchAddresses = unstable_cache(
  async (): Promise<Record<string, string>> => {
    try {
      await connectDB();
      const docs = (await (LocationContent as any)
        .find({})
        .select('location clinicInfo.address')
        .lean()) as { location: string; clinicInfo?: { address?: string } }[];
      const out: Record<string, string> = {};
      for (const d of docs) {
        const addr = d.clinicInfo?.address?.trim();
        if (d.location && addr) out[d.location.toLowerCase()] = addr;
      }
      return out;
    } catch {
      return {};
    }
  },
  ['branch-addresses'],
  { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['location-content'] }
);
