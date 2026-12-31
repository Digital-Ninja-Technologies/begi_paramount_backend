import mongoose, { Document, Schema, Types } from "mongoose";

export enum CommissionType {
  PERCENTAGE = "PERCENTAGE",
  FIXED = "FIXED",
}

export enum CommissionFrequency {
  FIRST_INVOICE = "FIRST_INVOICE",
  RECURRING = "RECURRING",
}

export interface ICommissionRule extends Document {
  companyId: Types.ObjectId;
  service?: string;
  version: number;
  type: CommissionType;
  value: number;
  capPerInvoiceKobo?: number;
  capTotalKobo?: number;
  frequency: CommissionFrequency;
  durationMonths?: number;
  holdingPeriodDays: number;
  active: boolean;
  createdBy: Types.ObjectId;
  endedAt?: Date;
  createdAt: Date;
}

const CommissionRuleSchema = new Schema<ICommissionRule>({
  companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
  service: { type: String, trim: true, lowercase: true, maxlength: 200 },
  version: { type: Number, required: true, min: 1 },
  type: { type: String, enum: Object.values(CommissionType), required: true },
  value: { type: Number, required: true, min: 0 },
  capPerInvoiceKobo: { type: Number, min: 1 },
  capTotalKobo: { type: Number, min: 1 },
  frequency: { type: String, enum: Object.values(CommissionFrequency), required: true },
  durationMonths: { type: Number, min: 1 },
  holdingPeriodDays: { type: Number, required: true, min: 0, default: 30 },
  active: { type: Boolean, required: true, default: true, index: true },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  endedAt: { type: Date },
}, { timestamps: { createdAt: true, updatedAt: false } });

CommissionRuleSchema.index({ companyId: 1, service: 1, version: 1 }, { unique: true });
CommissionRuleSchema.index({ companyId: 1, service: 1, active: 1 });

export const CommissionRule = mongoose.model<ICommissionRule>("CommissionRule", CommissionRuleSchema);
