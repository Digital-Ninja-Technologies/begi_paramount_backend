import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import dbConnect from "../config/database";
import { hashPassword } from "../common/utils/password";
import { User, UserRole } from "../modules/auth/models/auth.model";
import { RbacService } from "../modules/rbac/services/rbac.service";
import { Role } from "../modules/rbac/models/role.model";
import { Permission } from "../modules/rbac/models/permission.model";
import { RolePermission } from "../modules/rbac/models/role-permission.model";
import { UserRoleAssignment } from "../modules/rbac/models/user-role.model";
import { CompanyService } from "../modules/companies/services/company.service";

async function main(): Promise<void> {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD;
  const name = process.env.SUPER_ADMIN_NAME?.trim();

  if (!email) throw new Error("SUPER_ADMIN_EMAIL must be set");

  await dbConnect();

  try {
    await new RbacService().seedPermissions();
    await new CompanyService().seedLaunchCompanies();
    const existing = await User.findOne({ email });
    let admin;
    if (existing) {
      existing.role = UserRole.SUPER_ADMIN;
      existing.isSuperAdmin = true;
      existing.isEmailVerified = true;
      if (name) existing.name = name;
      await existing.save();
      admin = existing;
      console.log(`Promoted ${email} to super admin.`);
    } else {
      if (!password) throw new Error("SUPER_ADMIN_PASSWORD must be set when creating a new super admin");
      if (password.length < 8) throw new Error("SUPER_ADMIN_PASSWORD must be at least 8 characters long");
      admin = await User.create({ email, name: name || email.split("@")[0], passwordHash: await hashPassword(password), role: UserRole.SUPER_ADMIN, isSuperAdmin: true, isEmailVerified: true });
      console.log(`Created super admin ${email}.`);
    }
    let superRole = await Role.findOne({ name: "SUPER_ADMIN" });
    if (!superRole) superRole = await Role.create({ name: "SUPER_ADMIN", description: "Full administrative access", isSystem: true, isActive: true, createdBy: admin!._id });
    await Role.updateOne({ _id: superRole._id }, { $set: { isSystem: true, isActive: true } });
    const permissions = await Permission.find().select("_id").lean();
    if (permissions.length) await RolePermission.bulkWrite(permissions.map(permission => ({
      updateOne: { filter: { roleId: superRole!._id, permissionId: permission._id }, update: { $setOnInsert: { roleId: superRole!._id, permissionId: permission._id } }, upsert: true },
    })), { ordered: false });
    await UserRoleAssignment.updateOne({ userId: admin!._id, roleId: superRole._id }, { $setOnInsert: { userId: admin!._id, roleId: superRole._id, assignedBy: admin!._id, assignedAt: new Date() } }, { upsert: true });
    let agentRole = await Role.findOne({ name: "AGENT" });
    if (!agentRole) agentRole = await Role.create({ name: "AGENT", description: "Unified agent and referrer portal access", isSystem: true, isActive: true, createdBy: admin!._id });
    await Role.updateOne({ _id: agentRole._id }, { $set: { isSystem: true, isActive: true } });
    const agentPermissions = await Permission.find({ domain: { $in: ["Agent", "Dashboard"] }, action: { $in: ["READ", "UPDATE", "GET"] } }).select("_id").lean();
    if (agentPermissions.length) await RolePermission.bulkWrite(agentPermissions.map(permission => ({
      updateOne: { filter: { roleId: agentRole!._id, permissionId: permission._id }, update: { $setOnInsert: { roleId: agentRole!._id, permissionId: permission._id } }, upsert: true },
    })), { ordered: false });
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("Failed to seed super admin:", error);
  process.exitCode = 1;
});
