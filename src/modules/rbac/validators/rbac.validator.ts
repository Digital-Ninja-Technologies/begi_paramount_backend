import { z } from "zod";
import { PERMISSION_ACTIONS, PERMISSION_DOMAINS } from "../rbac.constants";
import { ReferrerCategory } from "../../auth/models/auth.model";
export const GroupedPermissionsValidator = z.array(z.object({ domain: z.enum(PERMISSION_DOMAINS), actions: z.array(z.enum(PERMISSION_ACTIONS)).min(1) })).default([]);
export const CreateRoleValidator = z.object({ name: z.string().trim().min(2).max(120), description: z.string().trim().max(1000).optional(), permissions: GroupedPermissionsValidator });
export const UpdateRoleValidator = z.object({ name: z.string().trim().min(2).max(120).optional(), description: z.string().trim().max(1000).optional(), isActive: z.boolean().optional(), permissions: GroupedPermissionsValidator.optional() }).strict().refine(v => Object.keys(v).length > 0);
export const AccountStatusValidator = z.object({ status: z.enum(["ACTIVE", "SUSPENDED"]), reason: z.string().trim().max(1000).optional() }).strict();
export const AgentApprovalValidator = z.object({ status: z.enum(["APPROVED", "REJECTED", "SUSPENDED"]), reason: z.string().trim().max(1000).optional() }).strict();
export const AgentCategoryValidator = z.object({ category: z.nativeEnum(ReferrerCategory) }).strict();
