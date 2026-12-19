import mongoose from "mongoose";

// One "forgot password" link. Only the SHA-256 of the token is stored, so a
// database read can't be turned into a working link. Mongo deletes the row
// once expiresAt passes (TTL index); usedAt makes each link single-use.
const PasswordResetTokenSchema = new mongoose.Schema(
  {
    adminUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminUser",
      required: true,
      index: true,
    },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    usedAt: Date,
    requestIp: String,
  },
  { timestamps: true }
);

export default mongoose.models.PasswordResetToken ||
  mongoose.model("PasswordResetToken", PasswordResetTokenSchema);
