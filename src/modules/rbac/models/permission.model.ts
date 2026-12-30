import mongoose, { Document, Schema } from "mongoose";
import { PERMISSION_ACTIONS, PERMISSION_DOMAINS } from "../rbac.constants";

export interface IPermission extends Document {
  domain: string;
  action: string;
  name: string;
  description?: string;
  createdAt: Date;
  updatedAt: Date;
}

const PermissionSchema = new Schema<IPermission>({
  domain: { type: String, enum: PERMISSION_DOMAINS, required: true },
  action: { type: String, enum: PERMISSION_ACTIONS, required: true },
  name: { type: String, required: true },
  description: { type: String },
}, { timestamps: true });
PermissionSchema.index({ domain: 1, action: 1 }, { unique: true });
PermissionSchema.index({ name: 1 }, { unique: true });
export const Permission = mongoose.model<IPermission>("Permission", PermissionSchema);
