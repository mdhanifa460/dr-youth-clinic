import mongoose from "mongoose";

// Short WhatsApp reference codes. A WhatsApp CTA used to append the whole
// attribution payload (visitor id, source, campaign, click id) to the
// prefilled message as a long base64 string, which customers saw as a
// wall of unreadable text. Now the payload is stored here and the message
// only carries a short code ("Ref: K7P2QX"); the inbound webhook looks the
// code up to recover the attribution.
const WaRefSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    attributionId: { type: String, default: "" },
    source: { type: String, default: "" },
    medium: { type: String, default: "" },
    campaign: { type: String, default: "" },
    clickId: { type: String, default: "" },
    clickIdType: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// Lets one visitor reuse their existing code instead of minting a new one
// on every page view.
WaRefSchema.index({ attributionId: 1, source: 1, campaign: 1, clickId: 1 });
// Expire after 90 days, matching the utm_first cookie lifetime.
WaRefSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });

export const WaRef = mongoose.models.WaRef || mongoose.model("WaRef", WaRefSchema);
