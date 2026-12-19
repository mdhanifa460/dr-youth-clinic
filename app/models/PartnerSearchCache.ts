import mongoose from "mongoose";
import { PARTNER_SEARCH_CACHE_DAYS } from "@/app/lib/partnerFinder/cost";

// Recent Partner Finder search results, reused when the same branch +
// areas + partner types are searched again within 7 days, so a repeated
// search costs no Google requests. Google's Maps terms allow caching
// Places content for performance for a limited time; the TTL index below
// deletes each entry after PARTNER_SEARCH_CACHE_DAYS.

const PartnerSearchCacheSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    branch: { type: String, default: "" },
    target: { type: Number, default: 0 },        // how many were asked for
    requests: { type: Number, default: 0 },      // what the original search cost
    skippedClosed: { type: Number, default: 0 },
    partners: { type: [mongoose.Schema.Types.Mixed], default: [] },
    createdAt: { type: Date, default: Date.now, expires: PARTNER_SEARCH_CACHE_DAYS * 24 * 60 * 60 },
  },
  { versionKey: false }
);

export const PartnerSearchCache =
  mongoose.models.PartnerSearchCache || mongoose.model("PartnerSearchCache", PartnerSearchCacheSchema);
