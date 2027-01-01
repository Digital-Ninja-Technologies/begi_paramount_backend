import mongoose, { Document, Schema, Types } from "mongoose";

export enum ReferralSource {
  MANUAL = "MANUAL",
  LINK = "LINK",
}

export enum ReferralStatus {
  SUBMITTED = "SUBMITTED",
  CHECKED = "CHECKED",
  IN_PROGRESS = "IN_PROGRESS",
  CONTACTED = "CONTACTED",
  INSPECTION_BOOKED = "INSPECTION_BOOKED",
  QUOTE_SENT = "QUOTE_SENT",
  WON = "WON",
  PART_PAID = "PART_PAID",
  PAID = "PAID",
  LOST = "LOST",
  NOT_ELIGIBLE = "NOT_ELIGIBLE",
  REVERSED = "REVERSED",
}

export enum ReferralEligibility {
  ELIGIBLE = "ELIGIBLE",
  FLAGGED = "FLAGGED",
  NOT_ELIGIBLE = "NOT_ELIGIBLE",
}

export interface IReferral extends Document {
  companyId: Types.ObjectId;
  referrerId: Types.ObjectId;
  source: ReferralSource;
  referralCode: string;
  clientName: string;
  organisation?: string;
  organisationNormalized?: string;
  clientPhone: string;
  clientPhoneNormalized: string;
  clientEmail?: string;
  clientEmailNormalized?: string;
  serviceInterest: string;
  division?: string;
  estimatedValueKobo?: number;
  notes: string;
  consentToContact: boolean;
  status: ReferralStatus;
  eligibility: ReferralEligibility;
  eligibilityReasons: string[];
  duplicateOf?: Types.ObjectId;
  existingClientCheck: "NOT_CONFIGURED" | "CLEAR" | "MATCH";
  attributionCapturedAt?: Date;
  attributionExpiresAt?: Date;
  externalLeadId?: string;
  attachments: Array<{ fileId: Types.ObjectId; fileName: string }>;
  commissionRuleSnapshot?: Record<string, unknown>;
  commissionPaymentSequence: number;
  createdAt: Date;
  updatedAt: Date;
}

const AttachmentSchema = new Schema({
  fileId: { type: Schema.Types.ObjectId, ref: "File", required: true },
  fileName: { type: String, required: true, trim: true, maxlength: 255 },
}, { _id: false });

const ReferralSchema = new Schema<IReferral>({
  companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
  referrerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  source: { type: String, enum: Object.values(ReferralSource), required: true },
  referralCode: { type: String, required: true, uppercase: true, trim: true, index: true },
  clientName: { type: String, required: true, trim: true, maxlength: 160 },
  organisation: { type: String, trim: true, maxlength: 200 },
  organisationNormalized: { type: String, trim: true, lowercase: true, index: true },
  clientPhone: { type: String, required: true, trim: true, maxlength: 30 },
  clientPhoneNormalized: { type: String, required: true, index: true },
  clientEmail: { type: String, trim: true, lowercase: true, maxlength: 254 },
  clientEmailNormalized: { type: String, lowercase: true, trim: true, index: true },
  serviceInterest: { type: String, required: true, trim: true, maxlength: 200 },
  division: { type: String, trim: true, maxlength: 160 },
  estimatedValueKobo: { type: Number, min: 1 },
  notes: { type: String, required: true, trim: true, maxlength: 5000 },
  consentToContact: { type: Boolean, required: true },
  status: { type: String, enum: Object.values(ReferralStatus), default: ReferralStatus.SUBMITTED, required: true, index: true },
  eligibility: { type: String, enum: Object.values(ReferralEligibility), required: true, index: true },
  eligibilityReasons: { type: [String], default: [] },
  duplicateOf: { type: Schema.Types.ObjectId, ref: "Referral" },
  existingClientCheck: { type: String, enum: ["NOT_CONFIGURED", "CLEAR", "MATCH"], default: "NOT_CONFIGURED", required: true },
  attributionCapturedAt: { type: Date },
  attributionExpiresAt: { type: Date },
  externalLeadId: { type: String, trim: true, maxlength: 200 },
  attachments: { type: [AttachmentSchema], default: [] },
  commissionRuleSnapshot: { type: Schema.Types.Mixed, immutable: true },
  commissionPaymentSequence: { type: Number, default: 0, min: 0 },
}, { timestamps: true });

ReferralSchema.index({ referrerId: 1, createdAt: -1 });
ReferralSchema.index({ companyId: 1, status: 1, createdAt: -1 });
ReferralSchema.index({ companyId: 1, clientPhoneNormalized: 1, createdAt: 1 });
ReferralSchema.index({ companyId: 1, clientEmailNormalized: 1, createdAt: 1 });

export const Referral = mongoose.model<IReferral>("Referral", ReferralSchema);
