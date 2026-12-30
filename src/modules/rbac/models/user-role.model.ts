import mongoose, { Document, Schema, Types } from "mongoose";
export interface IUserRole extends Document { userId: Types.ObjectId; roleId: Types.ObjectId; assignedBy: Types.ObjectId; assignedAt: Date; }
const UserRoleSchema = new Schema<IUserRole>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  roleId: { type: Schema.Types.ObjectId, ref: "Role", required: true },
  assignedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  assignedAt: { type: Date, default: Date.now, required: true },
});
UserRoleSchema.index({ userId: 1, roleId: 1 }, { unique: true });
UserRoleSchema.index({ roleId: 1, userId: 1 });
export const UserRoleAssignment = mongoose.model<IUserRole>("UserRole", UserRoleSchema);
