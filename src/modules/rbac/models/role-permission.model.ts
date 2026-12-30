import mongoose, { Document, Schema, Types } from "mongoose";
export interface IRolePermission extends Document { roleId: Types.ObjectId; permissionId: Types.ObjectId; createdAt: Date; }
const RolePermissionSchema = new Schema<IRolePermission>({
  roleId: { type: Schema.Types.ObjectId, ref: "Role", required: true },
  permissionId: { type: Schema.Types.ObjectId, ref: "Permission", required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });
RolePermissionSchema.index({ roleId: 1, permissionId: 1 }, { unique: true });
RolePermissionSchema.index({ permissionId: 1, roleId: 1 });
export const RolePermission = mongoose.model<IRolePermission>("RolePermission", RolePermissionSchema);
