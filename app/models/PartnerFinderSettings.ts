import mongoose from "mongoose";

// Partner Finder → Setup: one document (key "default") holding the edited
// branches (with areas), partner types, pipeline stages, result-count choices
// and monthly Google request cap. Missing = built-in defaults from
// app/lib/partnerFinder/catalog.ts. Validated by sanitizeCatalog().
const PartnerFinderSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: "default" },
    branches: { type: [mongoose.Schema.Types.Mixed], default: [] },
    categories: { type: [mongoose.Schema.Types.Mixed], default: [] },
    statuses: { type: [mongoose.Schema.Types.Mixed], default: [] },
    countOptions: { type: [Number], default: [] },
    monthlyLimit: { type: Number, default: null },
    updatedBy: { type: String, default: "" },
  },
  { timestamps: true }
);

export const PartnerFinderSettings =
  mongoose.models.PartnerFinderSettings || mongoose.model("PartnerFinderSettings", PartnerFinderSettingsSchema);
