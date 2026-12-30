import mongoose, { Schema, Document } from "mongoose";

export enum UserRole {
  CUSTOMER = "customer",
  SUPER_ADMIN = "super_admin",
  ADMIN = "admin",
  COVERED_PERSON = "covered_person",
}

export enum AccountStatus { ACTIVE = "ACTIVE", SUSPENDED = "SUSPENDED" }
export enum RegistrationType { AGENT = "AGENT", REFERRER = "REFERRER" }
export enum AgentApprovalStatus { PENDING = "PENDING", APPROVED = "APPROVED", REJECTED = "REJECTED", SUSPENDED = "SUSPENDED" }

export interface IUser extends Document {
  email: string;
  passwordHash: string;
  role: UserRole;
  isSuperAdmin: boolean;
  name: string;
  phoneNumber?: string;
  isEmailVerified: boolean;
  tokenVersion: number;
  emailVerificationTokenHash?: string;
  emailVerificationExpiresAt?: Date;
  passwordResetTokenHash?: string;
  passwordResetExpiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  notificationPreferences: { paymentReminders: boolean; deficitAlerts: boolean; serviceRequestUpdates: boolean; productNewsOffers: boolean };
  accountStatus: AccountStatus;
  suspendedAt?: Date;
  suspendedBy?: mongoose.Types.ObjectId;
  suspensionReason?: string;
  activatedAt?: Date;
  activatedBy?: mongoose.Types.ObjectId;
  registrationType?: RegistrationType;
  agentApprovalStatus?: AgentApprovalStatus;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  rejectionReason?: string;
  agentSuspensionReason?: string;
}

const UserSchema = new Schema<IUser>(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },

    passwordHash: { type: String, required: true },

    role: {
      type: String,
      enum: Object.values(UserRole),
      required: true,
      default: UserRole.CUSTOMER,
    },

    isSuperAdmin: {
      type: Boolean,
      default: false,
    },
    accountStatus: { type: String, enum: Object.values(AccountStatus), default: AccountStatus.ACTIVE, required: true, index: true },
    suspendedAt: { type: Date },
    suspendedBy: { type: Schema.Types.ObjectId, ref: "User" },
    suspensionReason: { type: String, trim: true, maxlength: 1000 },
    activatedAt: { type: Date },
    activatedBy: { type: Schema.Types.ObjectId, ref: "User" },
    registrationType: { type: String, enum: Object.values(RegistrationType) },
    agentApprovalStatus: { type: String, enum: Object.values(AgentApprovalStatus) },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User" },
    approvedAt: { type: Date },
    rejectionReason: { type: String, trim: true, maxlength: 1000 },
    agentSuspensionReason: { type: String, trim: true, maxlength: 1000 },

    // Incremented after credential changes to invalidate previously issued access tokens.
    tokenVersion: { type: Number, required: true, default: 0 },

    name: { type: String, required: true, trim: true },
    phoneNumber: { type: String, trim: true, maxlength: 30 },
    isEmailVerified: { type: Boolean, default: true },
    emailVerificationTokenHash: { type: String, select: false },
    emailVerificationExpiresAt: { type: Date, select: false },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpiresAt: { type: Date, select: false },
    notificationPreferences: { type: new Schema({ paymentReminders: { type: Boolean, default: true }, deficitAlerts: { type: Boolean, default: true }, serviceRequestUpdates: { type: Boolean, default: true }, productNewsOffers: { type: Boolean, default: false } }, { _id: false }), default: () => ({}) },
  },
  { timestamps: true },
);

export const User = mongoose.model<IUser>("User", UserSchema);
