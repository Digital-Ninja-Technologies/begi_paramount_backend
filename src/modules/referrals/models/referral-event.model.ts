import mongoose, { Document, Schema, Types } from "mongoose";
import { ReferralEligibility, ReferralStatus } from "./referral.model";

export enum ReferralEventType {
  SUBMITTED = "SUBMITTED",
  STATUS_CHANGED = "STATUS_CHANGED",
  ELIGIBILITY_REVIEWED = "ELIGIBILITY_REVIEWED",
  COMPANY_REASSIGNED = "COMPANY_REASSIGNED",
  NOTE_ADDED = "NOTE_ADDED",
}

export interface IReferralEvent extends Document {
  referralId: Types.ObjectId;
  actorId?: Types.ObjectId;
  eventType: ReferralEventType;
  fromStatus?: ReferralStatus;
  toStatus?: ReferralStatus;
  fromEligibility?: ReferralEligibility;
  toEligibility?: ReferralEligibility;
  note?: string;
  metadata: Record<string, unknown>;
  visibleToReferrer: boolean;
  createdAt: Date;
}

const ReferralEventSchema = new Schema<IReferralEvent>({
  referralId: { type: Schema.Types.ObjectId, ref: "Referral", required: true, index: true },
  actorId: { type: Schema.Types.ObjectId, ref: "User" },
  eventType: { type: String, enum: Object.values(ReferralEventType), required: true },
  fromStatus: { type: String, enum: Object.values(ReferralStatus) },
  toStatus: { type: String, enum: Object.values(ReferralStatus) },
  fromEligibility: { type: String, enum: Object.values(ReferralEligibility) },
  toEligibility: { type: String, enum: Object.values(ReferralEligibility) },
  note: { type: String, trim: true, maxlength: 2000 },
  metadata: { type: Schema.Types.Mixed, default: () => ({}) },
  visibleToReferrer: { type: Boolean, default: true, required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });

ReferralEventSchema.index({ referralId:  1, createdAt: 1 });

export const ReferralEvent = mongoose.model<IReferralEvent>("ReferralEvent", ReferralEventSchema);
