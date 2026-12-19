import mongoose from "mongoose";

// One row per Partner Finder search: who ran it, what for, and how many
// billable Google Places requests it used. Sums per month enforce the
// monthly request limit (PARTNER_FINDER_MONTHLY_REQUESTS).
const PartnerSearchLogSchema = new mongoose.Schema(
  {
    adminEmail: { type: String, default: "" },
    branch: { type: String, default: "" },
    categories: { type: [String], default: [] },
    areas: { type: [String], default: [] },
    target: { type: Number, default: 0 },
    found: { type: Number, default: 0 },
    requests: { type: Number, default: 0 },
    kind: { type: String, enum: ["search", "refresh", "locate"], default: "search" },
  },
  { timestamps: true }
);

PartnerSearchLogSchema.index({ createdAt: -1 });

export const PartnerSearchLog =
  mongoose.models.PartnerSearchLog || mongoose.model("PartnerSearchLog", PartnerSearchLogSchema);
