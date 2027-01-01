import mongoose, { Document, Schema, Types } from "mongoose";

export enum LedgerEventType {
  PAYMENT_CONFIRMED = "PAYMENT_CONFIRMED",
  RELEASED = "RELEASED",
  REVERSED = "REVERSED",
  WITHDRAWAL_RESERVED = "WITHDRAWAL_RESERVED",
  WITHDRAWAL_RETURNED = "WITHDRAWAL_RETURNED",
  WITHDRAWAL_PAID = "WITHDRAWAL_PAID",
}

export enum LedgerBucket {
  PENDING = "PENDING",
  AVAILABLE = "AVAILABLE",
  RESERVED = "RESERVED",
  WITHDRAWN = "WITHDRAWN",
  REVERSED = "REVERSED",
}

export interface IRuleSnapshot {
  ruleId: Types.ObjectId;
  version: number;
  type: string;
  value: number;
  capPerInvoiceKobo?: number;
  capTotalKobo?: number;
  frequency: string;
  durationMonths?: number;
  holdingPeriodDays: number;
  service?: string;
}

export interface IEarning extends Document {
  eventType: LedgerEventType;
  bucket: LedgerBucket;
  amountKobo: number;
  referralId?: Types.ObjectId;
  referrerId: Types.ObjectId;
  companyId?: Types.ObjectId;
  invoiceReference?: string;
  paymentKey?: string;
  idempotencyKey?: string;
  invoiceAmountKobo?: number;
  paidAt?: Date;
  availableAt?: Date;
  source?: string;
  evidenceReference?: string;
  ruleSnapshot?: IRuleSnapshot;
  relatedEarningId?: Types.ObjectId;
  withdrawalId?: Types.ObjectId;
  earningBreakdown?: Array<{ earningId: Types.ObjectId; referralId?: Types.ObjectId; companyId?: Types.ObjectId; invoiceReference?: string; amountKobo: number }>;
  reason?: string;
  actorId?: Types.ObjectId;
  createdAt: Date;
}

const RuleSnapshotSchema = new Schema<IRuleSnapshot>({
  ruleId: { type: Schema.Types.ObjectId, required: true },
  version: { type: Number, required: true },
  type: { type: String, required: true },
  value: { type: Number, required: true },
  capPerInvoiceKobo: { type: Number },
  capTotalKobo: { type: Number },
  frequency: { type: String, required: true },
  durationMonths: { type: Number },
  holdingPeriodDays: { type: Number, required: true },
  service: { type: String },
}, { _id: false });

const EarningSchema = new Schema<IEarning>({
  eventType: { type: String, enum: Object.values(LedgerEventType), required: true, immutable: true },
  bucket: { type: String, enum: Object.values(LedgerBucket), required: true, immutable: true },
  amountKobo: { type: Number, required: true, min: 1, immutable: true },
  referralId: { type: Schema.Types.ObjectId, ref: "Referral", immutable: true, index: true },
  referrerId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true, index: true },
  companyId: { type: Schema.Types.ObjectId, ref: "Company", immutable: true, index: true },
  invoiceReference: { type: String, trim: true, maxlength: 200, immutable: true },
  paymentKey: { type: String, immutable: true },
  idempotencyKey: { type: String, immutable: true },
  invoiceAmountKobo: { type: Number, min: 1, immutable: true },
  paidAt: { type: Date, immutable: true },
  availableAt: { type: Date, immutable: true, index: true },
  source: { type: String, trim: true, maxlength: 120, immutable: true },
  evidenceReference: { type: String, trim: true, maxlength: 500, immutable: true },
  ruleSnapshot: { type: RuleSnapshotSchema, immutable: true },
  relatedEarningId: { type: Schema.Types.ObjectId, ref: "Earning", immutable: true },
  withdrawalId: { type: Schema.Types.ObjectId, ref: "Withdrawal", immutable: true },
  earningBreakdown: [{ earningId: { type: Schema.Types.ObjectId, ref: "Earning", required: true }, referralId: { type: Schema.Types.ObjectId, ref: "Referral" }, companyId: { type: Schema.Types.ObjectId, ref: "Company" }, invoiceReference: { type: String, trim: true }, amountKobo: { type: Number, required: true, min: 1 } }],
  reason: { type: String, trim: true, maxlength: 2000, immutable: true },
  actorId: { type: Schema.Types.ObjectId, ref: "User", immutable: true },
}, { timestamps: { createdAt: true, updatedAt: false } });

EarningSchema.index({ paymentKey: 1 }, { unique: true, sparse: true });
EarningSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });
EarningSchema.index({ relatedEarningId: 1, eventType: 1 });
EarningSchema.index({ referrerId: 1, createdAt: -1 });

export const Earning = mongoose.model<IEarning>("Earning", EarningSchema);
