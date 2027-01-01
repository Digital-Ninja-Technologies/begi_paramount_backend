import mongoose, { Document, Schema, Types } from "mongoose";

export enum NotificationEvent {
  APPROVAL_NEEDED = "APPROVAL_NEEDED",
  APPROVED = "APPROVED",
  REJECTED = "REJECTED",
  SUSPENDED = "SUSPENDED",
  ACTIVATED = "ACTIVATED",
  PAYOUT_ACCOUNT_CHANGED = "PAYOUT_ACCOUNT_CHANGED",
}

export enum NotificationChannel {
  IN_APP = "in_app",
  EMAIL = "email",
}



export interface INotification extends Document {
  userId: Types.ObjectId;
  title: string;
  message: string;
  event: NotificationEvent;
  dedupeKey: string;
  actionUrl?: string;
  actionLabel?: string;
  channel: NotificationChannel;
  isRead: boolean;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    event: { type: String, enum: Object.values(NotificationEvent), required: true },
    dedupeKey: { type: String, required: true, unique: true },
    actionUrl: { type: String },
    actionLabel: { type: String },
    channel: { type: String, enum: Object.values(NotificationChannel), required: true, default: NotificationChannel.IN_APP },
    isRead: { type: Boolean, default: false, index: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

NotificationSchema.index({ userId: 1, createdAt: -1 });
NotificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });
NotificationSchema.index({ userId: 1, title: 1, createdAt: -1 });

export const Notification = mongoose.model<INotification>("Notification", NotificationSchema);
