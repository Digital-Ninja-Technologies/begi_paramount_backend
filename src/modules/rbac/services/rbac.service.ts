import mongoose, { Types } from "mongoose";
import { BadRequestError } from "../../../common/errors/BadRequestError";
import { ConflictError } from "../../../common/errors/ConflictError";
import { NotFoundError } from "../../../common/errors/NotFoundError";
import { AuditLogService } from "../../audit/services/audit-log.service";
import { AccountStatus, AgentApprovalStatus, ReferrerCategory, User } from "../../auth/models/auth.model";
import { UserSession } from "../../auth/models/session.model";
import { generatePermissionDefinitions, permissionKey } from "../rbac.constants";
import { Permission } from "../models/permission.model";
import { Role } from "../models/role.model";
import { RolePermission } from "../models/role-permission.model";
import { UserRoleAssignment } from "../models/user-role.model";

export type GroupedPermission = { domain: string; actions: string[] };
const audit = new AuditLogService();

export class RbacService {
  async seedPermissions() {
    const operations = generatePermissionDefinitions().map(({ domain, action, name, description }) => ({
      updateOne: { filter: { domain, action }, update: { $set: { name, description } }, upsert: true },
    }));
    if (operations.length) await Permission.bulkWrite(operations, { ordered: false });
    return operations.length;
  }

  async resolvePermissions(userId: string): Promise<Set<string>> {
    const user = await User.findById(userId).select("registrationType agentApprovalStatus").lean();
    if (!user) return new Set();
    const assignments = await UserRoleAssignment.find({ userId: new Types.ObjectId(userId) }).select("roleId").lean();
    if (!assignments.length) return new Set();
    const activeRoles = await Role.find({ _id: { $in: assignments.map(x => x.roleId) }, isActive: true }).select("_id name").lean();
    const effectiveRoles = activeRoles.filter(role => role.name !== "AGENT" || (user.registrationType && user.agentApprovalStatus === AgentApprovalStatus.APPROVED));
    if (!effectiveRoles.length) return new Set();
    const links = await RolePermission.find({ roleId: { $in: effectiveRoles.map(x => x._id) } }).select("permissionId").lean();
    const permissions = await Permission.find({ _id: { $in: links.map(x => x.permissionId) } }).select("domain action").lean();
    return new Set(permissions.map(p => permissionKey(p.domain, p.action)));
  }

  async listPermissions() { return Permission.find().sort({ domain: 1, action: 1 }).lean(); }
  private async resolveGrouped(groups: GroupedPermission[]) {
    const pairs = groups.flatMap(g => g.actions.map(action => ({ domain: g.domain, action })));
    if (new Set(pairs.map(p => permissionKey(p.domain, p.action))).size !== pairs.length) throw new BadRequestError("Duplicate permission requested");
    const found = pairs.length ? await Permission.find({ $or: pairs }).lean() : [];
    if (found.length !== pairs.length) throw new BadRequestError("One or more requested domain/action permissions do not exist");
    return found;
  }
  private async transaction<T>(work: (session: mongoose.ClientSession) => Promise<T>): Promise<T> {
    const session = await mongoose.startSession();
    try { let result!: T; await session.withTransaction(async () => { result = await work(session); }); return result; }
    finally { await session.endSession(); }
  }
  async createRole(input: { name: string; description?: string; permissions: GroupedPermission[] }, actorId: string, context: { ipAddress?: string; userAgent?: string }) {
    const permissions = await this.resolveGrouped(input.permissions || []);
    const role = await this.transaction(async session => {
      const [created] = await Role.create([{ name: input.name.trim(), description: input.description, createdBy: actorId, isSystem: false, isActive: true }], { session });
      if (permissions.length) await RolePermission.insertMany(permissions.map(p => ({ roleId: created._id, permissionId: p._id })), { session });
      await audit.record({ actorId, action: "ROLE_CREATED", resourceType: "Role", resourceId: created.id, metadata: { name: created.name }, ...context, session });
      return created;
    }).catch(error => { if ((error as { code?: number }).code === 11000) throw new ConflictError("Role name already exists"); throw error; });
    return this.getRole(role.id);
  }
  async getRole(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestError("Invalid role id");
    const role = await Role.findById(id).lean(); if (!role) throw new NotFoundError("Role not found");
    const links = await RolePermission.find({ roleId: id }).select("permissionId").lean();
    const permissions = await Permission.find({ _id: { $in: links.map(x => x.permissionId) } }).sort({ domain: 1, action: 1 }).lean();
    return { ...role, permissions, permissionCount: permissions.length };
  }
  async listRoles() {
    const roles = await Role.find().sort({ name: 1 }).lean();
    const counts = await RolePermission.aggregate([{ $group: { _id: "$roleId", count: { $sum: 1 } } }]);
    const countMap = new Map(counts.map(x => [String(x._id), x.count]));
    return roles.map(role => ({ ...role, permissionCount: countMap.get(String(role._id)) || 0 }));
  }
  async updateRole(id: string, input: { name?: string; description?: string; isActive?: boolean; permissions?: GroupedPermission[] }, actorId: string, context: { ipAddress?: string; userAgent?: string }) {
    const role = await Role.findById(id); if (!role) throw new NotFoundError("Role not found");
    const permissions = input.permissions === undefined ? undefined : await this.resolveGrouped(input.permissions);
    const before = { name: role.name, description: role.description, isActive: role.isActive };
    await this.transaction(async session => {
      if (input.name !== undefined) role.name = input.name.trim();
      if (input.description !== undefined) role.description = input.description;
      if (input.isActive !== undefined) role.isActive = input.isActive;
      await role.save({ session });
      if (permissions) {
        await RolePermission.deleteMany({ roleId: role._id }, { session });
        if (permissions.length) await RolePermission.insertMany(permissions.map(p => ({ roleId: role._id, permissionId: p._id })), { session });
      }
      await audit.record({ actorId, action: input.isActive === false ? "ROLE_DEACTIVATED" : input.isActive === true ? "ROLE_ACTIVATED" : permissions ? "ROLE_PERMISSIONS_REPLACED" : "ROLE_UPDATED", resourceType: "Role", resourceId: id, metadata: { before, changed: Object.keys(input), permissionCount: permissions?.length }, ...context, session });
    }).catch(error => { if ((error as { code?: number }).code === 11000) throw new ConflictError("Role name already exists"); throw error; });
    return this.getRole(id);
  }
  async assignRole(userId: string, roleId: string, actorId: string, context: { ipAddress?: string; userAgent?: string }) {
    try { await this.transaction(async session => {
      const [user, role] = await Promise.all([User.findById(userId).select("_id").session(session), Role.findOne({ _id: roleId, isActive: true }).session(session)]);
      if (!user) throw new NotFoundError("User not found"); if (!role) throw new NotFoundError("Active role not found");
      if (role.name === "AGENT") {
        const details = await User.findById(userId).select("registrationType agentApprovalStatus").session(session).lean();
        if (!details?.registrationType || details.agentApprovalStatus !== AgentApprovalStatus.APPROVED) throw new BadRequestError("AGENT role requires an approved agent/referrer profile");
      }
      await UserRoleAssignment.create([{ userId, roleId, assignedBy: actorId }], { session });
      await audit.record({ actorId, action: "USER_ROLE_ASSIGNED", resourceType: "User", resourceId: userId, metadata: { roleId, roleName: role.name }, ...context, session });
    }); }
    catch (error) { if ((error as { code?: number }).code === 11000) throw new ConflictError("Role is already assigned to this user"); throw error; }
    return this.listUserRoles(userId);
  }
  async revokeRole(userId: string, roleId: string, actorId: string, context: { ipAddress?: string; userAgent?: string }) {
    await this.transaction(async session => {
      const role = await Role.findById(roleId).session(session); if (!role) throw new NotFoundError("Role not found");
      const deleted = await UserRoleAssignment.findOneAndDelete({ userId, roleId }, { session }); if (!deleted) throw new NotFoundError("Role assignment not found");
      await audit.record({ actorId, action: "USER_ROLE_REVOKED", resourceType: "User", resourceId: userId, metadata: { roleId, roleName: role.name }, ...context, session });
    });
    return this.listUserRoles(userId);
  }
  async listUserRoles(userId: string) {
    if (!Types.ObjectId.isValid(userId)) throw new BadRequestError("Invalid user id");
    if (!await User.exists({ _id: userId })) throw new NotFoundError("User not found");
    const links = await UserRoleAssignment.find({ userId }).populate("roleId").lean();
    return links.map(link => ({ assignmentId: link._id, assignedBy: link.assignedBy, assignedAt: link.assignedAt, role: link.roleId }));
  }
  async listRoleUsers(roleId: string) {
    if (!await Role.exists({ _id: roleId })) throw new NotFoundError("Role not found");
    return UserRoleAssignment.find({ roleId }).populate("userId", "name email accountStatus").sort({ assignedAt: -1 }).lean();
  }
  async listUserSessions(userId: string) {
    if (!Types.ObjectId.isValid(userId)) throw new BadRequestError("Invalid user id");
    if (!await User.exists({ _id: userId })) throw new NotFoundError("User not found");
    return UserSession.find({ userId, revokedAt: { $exists: false }, expiresAt: { $gt: new Date() } }).select("createdAt lastActivityAt expiresAt ipAddress userAgent deviceInfo").sort({ lastActivityAt: -1 }).lean();
  }
  async revokeUserSession(userId: string, sessionId: string, actorId: string, context: { ipAddress?: string; userAgent?: string }) {
    return this.transaction(async session => {
      const revoked = await UserSession.findOneAndUpdate({ _id: sessionId, userId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } }, { new: true, session });
      if (!revoked) throw new NotFoundError("Active session not found");
      await audit.record({ actorId, action: "SESSION_REVOKED", resourceType: "UserSession", resourceId: sessionId, metadata: { userId }, ...context, session });
      return { sessionId, revoked: true };
    });
  }
  async setAccountStatus(userId: string, status: AccountStatus, reason: string | undefined, actorId: string, context: { ipAddress?: string; userAgent?: string }) {
    if (!Types.ObjectId.isValid(userId)) throw new BadRequestError("Invalid user id");
    return this.transaction(async session => {
      const user = await User.findById(userId).session(session); if (!user) throw new NotFoundError("User not found");
      const previousStatus = user.accountStatus; user.accountStatus = status;
      if (status === AccountStatus.SUSPENDED) {
        user.suspendedAt = new Date(); user.suspendedBy = new Types.ObjectId(actorId); user.suspensionReason = reason; user.tokenVersion = (user.tokenVersion || 0) + 1;
        await UserSession.updateMany({ userId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } }, { session });
      } else {
        user.activatedAt = new Date(); user.activatedBy = new Types.ObjectId(actorId); user.suspendedAt = undefined; user.suspendedBy = undefined; user.suspensionReason = undefined;
      }
      await user.save({ session });
      await audit.record({ actorId, action: status === AccountStatus.SUSPENDED ? "ACCOUNT_SUSPENDED" : previousStatus === AccountStatus.SUSPENDED ? "ACCOUNT_REACTIVATED" : "ACCOUNT_ACTIVATED", resourceType: "User", resourceId: userId, metadata: { previousStatus, status, reason }, ...context, session });
      return { userId, status, suspendedAt: user.suspendedAt, activatedAt: user.activatedAt };
    });
  }
  async setAgentStatus(userId: string, status: AgentApprovalStatus, reason: string | undefined, actorId: string, context: { ipAddress?: string; userAgent?: string }) {
    if (!Types.ObjectId.isValid(userId)) throw new BadRequestError("Invalid user id");
    return this.transaction(async session => {
      const user = await User.findById(userId).session(session); if (!user || !user.registrationType) throw new NotFoundError("Agent/referrer profile not found");
      let role;
      if (status === AgentApprovalStatus.APPROVED) { role = await Role.findOne({ name: "AGENT", isActive: true }).session(session); if (!role) throw new NotFoundError("AGENT system role is not seeded"); }
      user.agentApprovalStatus = status;
      if (status === AgentApprovalStatus.APPROVED) { user.approvedBy = new Types.ObjectId(actorId); user.approvedAt = new Date(); user.rejectionReason = undefined; user.agentSuspensionReason = undefined; }
      if (status === AgentApprovalStatus.REJECTED) user.rejectionReason = reason;
      if (status === AgentApprovalStatus.SUSPENDED) user.agentSuspensionReason = reason;
      await user.save({ session });
      if (role) await UserRoleAssignment.updateOne({ userId, roleId: role._id }, { $setOnInsert: { userId, roleId: role._id, assignedBy: actorId, assignedAt: new Date() } }, { upsert: true, session });
      await audit.record({ actorId, action: `AGENT_${status}`, resourceType: "User", resourceId: userId, metadata: { registrationType: user.registrationType, reason }, ...context, session });
      return { userId, registrationType: user.registrationType, status };
    });
  }

  // Changes the reporting/policy category of an existing agent/referrer profile and records who made the change.
  async setAgentCategory(userId: string, category: ReferrerCategory, actorId: string, context: { ipAddress?: string; userAgent?: string }) {
    if (!Types.ObjectId.isValid(userId)) throw new BadRequestError("Invalid user id");

    return this.transaction(async session => {
      const user = await User.findById(userId).session(session);

      if (!user || !user.registrationType) throw new NotFoundError("Agent/referrer profile not found");

      const previousCategory = user.referrerCategory;
      user.referrerCategory = category;
      await user.save({ session });
      await audit.record({ actorId, action: "AGENT_CATEGORY_CHANGED", resourceType: "User", resourceId: userId, metadata: { previousCategory, category }, ...context, session });

      return { userId, category };
    });
  }
}
