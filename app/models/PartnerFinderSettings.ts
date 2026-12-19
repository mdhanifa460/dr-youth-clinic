import mongoose from "mongoose";

// Partner Finder → Setup: one document (key "default") holding the edited
// branches (with areas) and partner types. Missing = built-in defaults from
// app/lib/partnerFinder/catalog.ts. Validated by sanitizeCatalog().
const PartnerFinderSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: "default" },
    branches: { type: [mongoose.Schema.Types.Mixed], default: [] },
    categories: { type: [mongoose.Schema.Types.Mixed], default: [] },
    updatedBy: { type: String, default: "" },
  },
  { timestamps: true }
);

export const PartnerFinderSettings =
  mongoose.models.PartnerFinderSettings || mongoose.model("PartnerFinderSettings", PartnerFinderSettingsSchema);
