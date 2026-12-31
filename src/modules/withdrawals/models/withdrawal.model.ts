import mongoose, { Document, Schema, Types } from "mongoose";

export enum WithdrawalStatus {
  REQUESTED = "REQUESTED",
  APPROVED = "APPROVED",
  REJECTED = "REJECTED",
  PAID = "PAID",
}

export interface IWithdrawal extends Document {
  referrerId: Types.ObjectId;
  amountKobo: number;
  status: WithdrawalStatus;
  rejectionReason?: string;
  paymentReference?: string;
  requestedAt: Date;
  reviewedAt?: Date;
  paidAt?: Date;
  reviewedBy?: Types.ObjectId;
  paidBy?: Types.ObjectId;
}

const WithdrawalSchema = new Schema<IWithdrawal>({
  referrerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  amountKobo: { type: Number, required: true, min: 1 },
  status: { type: String, enum: Object.values(WithdrawalStatus), required: true, default: WithdrawalStatus.REQUESTED, index: true },
  rejectionReason: { type: String, trim: true, maxlength: 2000 },
  paymentReference: { type: String, trim: true, maxlength: 200 },
  requestedAt: { type: Date, required: true, default: Date.now },
  reviewedAt: { type: Date },
  paidAt: { type: Date },
  reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
  paidBy: { type: Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true });

WithdrawalSchema.index({ referrerId: 1 }, { unique: true, partialFilterExpression: { status: { $in: [WithdrawalStatus.REQUESTED, WithdrawalStatus.APPROVED] } } });

export const Withdrawal = mongoose.model<IWithdrawal>("Withdrawal", WithdrawalSchema);
