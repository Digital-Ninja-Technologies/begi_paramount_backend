import mongoose, { Document, Schema, Types } from "mongoose";

export interface IRole extends Document {
  name: string;
  description?: string;
  isSystem: boolean;
  isActive: boolean;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
const RoleSchema = new Schema<IRole>({
  name: { type: String, required: true, trim: true },
  description: { type: String, trim: true, maxlength: 1000 },
  isSystem: { type: Boolean, default: false, required: true },
  isActive: { type: Boolean, default: true, required: true },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true });
RoleSchema.index({ name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });
export const Role = mongoose.model<IRole>("Role", RoleSchema);
