import mongoose, { Document, Schema } from "mongoose";

export interface ICompany extends Document {
  name: string;
  slug: string;
  logoUrl?: string;
  websiteUrl?: string;
  isActive: boolean;
  acceptsReferrals: boolean;
  configuration: Record<string, unknown>;
  integration: {
    apiBaseUrl?: string;
    webhookUrl?: string;
    webhookSecretRef?: string;
    odooCompanyId?: string;
  };
  createdBy?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const CompanySchema = new Schema<ICompany>({
  name: { type: String, required: true, trim: true, maxlength: 160 },
  slug: { type: String, required: true, trim: true, lowercase: true, maxlength: 80 },
  logoUrl: { type: String, trim: true, maxlength: 2048 },
  websiteUrl: { type: String, trim: true, maxlength: 2048 },
  isActive: { type: Boolean, default: true, required: true, index: true },
  acceptsReferrals: { type: Boolean, default: true, required: true, index: true },
  configuration: { type: Schema.Types.Mixed, default: () => ({}) },
  integration: {
    apiBaseUrl: { type: String, trim: true, maxlength: 2048 },
    webhookUrl: { type: String, trim: true, maxlength: 2048 },
    // Keep credential material in a secret manager; this field stores a reference only.
    webhookSecretRef: { type: String, trim: true, maxlength: 512 },
    odooCompanyId: { type: String, trim: true, maxlength: 120 },
  },
  createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true });

CompanySchema.index({ slug: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });
CompanySchema.index({ isActive: 1, acceptsReferrals: 1, name: 1 });

export const Company = mongoose.model<ICompany>("Company", CompanySchema);
