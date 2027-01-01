import mongoose, { Document, Schema, Types } from "mongoose";

export interface IPayoutAccount extends Document {
  userId: Types.ObjectId;
  encryptedDetails: string;
  iv: string;
  authTag: string;
  changedAt: Date;
  lastUsedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const PayoutAccountSchema = new Schema<IPayoutAccount>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
  encryptedDetails: { type: String, required: true, select: false },
  iv: { type: String, required: true, select: false },
  authTag: { type: String, required: true, select: false },
  changedAt: { type: Date, required: true },
  lastUsedAt: { type: Date },
}, { timestamps: true });

export const PayoutAccount = mongoose.model<IPayoutAccount>("PayoutAccount", PayoutAccountSchema);
