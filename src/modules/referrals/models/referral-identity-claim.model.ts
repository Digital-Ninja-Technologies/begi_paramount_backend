import { Document, Schema, Types, model } from "mongoose";

export interface IReferralIdentityClaim extends Document {
  companyId: Types.ObjectId;
  identityHash: string;
  referralId: Types.ObjectId;
  createdAt: Date;
}

const ReferralIdentityClaimSchema = new Schema<IReferralIdentityClaim>({
  companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
  identityHash: { type: String, required: true },
  referralId: { type: Schema.Types.ObjectId, ref: "Referral", required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });

// A company can claim each normalized client identity only once, enforcing first-valid-referral wins under concurrent writes.
ReferralIdentityClaimSchema.index({ companyId: 1, identityHash: 1 }, { unique: true });

export const ReferralIdentityClaim = model<IReferralIdentityClaim>("ReferralIdentityClaim", ReferralIdentityClaimSchema);
