import mongoose, { Document, Schema, Types } from "mongoose";
export interface IUserSession extends Document {
  userId: Types.ObjectId; tokenHash: string; previousTokenHashes: string[]; expiresAt: Date;
  revokedAt?: Date; createdAt: Date; lastActivityAt: Date; ipAddress?: string;
  userAgent?: string; deviceInfo?: string;
}
const SessionSchema = new Schema<IUserSession>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  tokenHash: { type: String, required: true, select: false },
  previousTokenHashes: { type: [String], default: [], select: false },
  expiresAt: { type: Date, required: true, index: true },
  revokedAt: { type: Date },
  lastActivityAt: { type: Date, default: Date.now, required: true },
  ipAddress: { type: String, maxlength: 64 },
  userAgent: { type: String, maxlength: 512 },
  deviceInfo: { type: String, maxlength: 160 },
}, { timestamps: { createdAt: true, updatedAt: false } });
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
SessionSchema.index({ userId: 1, revokedAt: 1, createdAt: -1 });
export const UserSession = mongoose.model<IUserSession>("UserSession", SessionSchema);
