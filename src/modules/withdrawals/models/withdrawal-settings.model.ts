import mongoose, { Document, Schema } from "mongoose";

export interface IWithdrawalSettings extends Document {
  key: string;
  minimumWithdrawalNaira: number;
  holdingPeriodDays: number;
  referralLinkDurationDays: number;
  payoutAccountChangePauseHours: number;
  updatedBy?: mongoose.Types.ObjectId;
  updatedAt: Date;
}

const WithdrawalSettingsSchema = new Schema<IWithdrawalSettings>({
  key: { type: String, required: true, unique: true, default: "platform" },
  minimumWithdrawalNaira: { type: Number, required: true, min: 0, default: 20_000 },
  holdingPeriodDays: { type: Number, required: true, min: 0, default: 14 },
  referralLinkDurationDays: { type: Number, required: true, min: 1, default: 90 },
  payoutAccountChangePauseHours: { type: Number, required: true, min: 0, default: 48 },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true });

export const WithdrawalSettings = mongoose.model<IWithdrawalSettings>("WithdrawalSettings", WithdrawalSettingsSchema);
