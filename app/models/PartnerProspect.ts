import mongoose from "mongoose";
import { PARTNER_STATUSES } from "@/app/lib/partnerFinder/catalog";

// A local business saved from Partner Finder (Admin → Partner Finder) as a
// possible referral partner. The clinic's own fields (status, notes, owner)
// are kept indefinitely; `details` is Google Places content, which Google's
// terms allow caching for at most 30 days — it is refreshed from Google
// when stale (see app/api/admin/partner-finder/prospects) and blanked by the
// list endpoint if it is older than that.
const PartnerProspectSchema = new mongoose.Schema(
  {
    placeId: { type: String, required: true, unique: true },
    branch: { type: String, required: true, index: true },   // branch slug
    categoryKey: { type: String, default: "" },
    area: { type: String, default: "" },
    // The name is the clinic's own label for its pipeline entry.
    name: { type: String, default: "" },

    status: { type: String, enum: PARTNER_STATUSES, default: "found", index: true },
    notes: { type: String, default: "" },
    owner: { type: String, default: "" },          // staff member handling it
    savedBy: { type: String, default: "" },
    statusChangedAt: { type: Date, default: null },

    details: {
      address: { type: String, default: "" },
      phone: { type: String, default: "" },
      intlPhone: { type: String, default: "" },
      whatsapp: { type: String, default: "" },
      website: { type: String, default: "" },
      mapsUrl: { type: String, default: "" },
      rating: { type: Number, default: null },
      ratingCount: { type: Number, default: 0 },
      type: { type: String, default: "" },
      distanceKm: { type: Number, default: null },
      emails: { type: [String], default: [] },
      instagram: { type: String, default: "" },
      facebook: { type: String, default: "" },
    },
    detailsFetchedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

PartnerProspectSchema.index({ branch: 1, status: 1, updatedAt: -1 });

export const PartnerProspect =
  mongoose.models.PartnerProspect || mongoose.model("PartnerProspect", PartnerProspectSchema);
