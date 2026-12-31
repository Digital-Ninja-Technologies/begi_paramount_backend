import { registry, bearer, standardResponses, jsonBody, successResponse } from "../../core/openapi/registry";
import { z } from "zod";
import { AccountStatusValidator, AgentApprovalValidator, AgentCategoryValidator, CreateRoleValidator, UpdateRoleValidator } from "./validators/rbac.validator";
import { PERMISSION_ACTIONS, PERMISSION_DOMAINS } from "./rbac.constants";
const idParams = z.object({ id: z.string() });
const userParams = z.object({ userId: z.string() });
const assignmentParams = z.object({ userId: z.string(), roleId: z.string() });
const secured = { security: bearer, responses: standardResponses(undefined, true) };
const permissionFor = (method: string, path: string) => {
  if (path.endsWith("/permissions")) return "Permission:READ";
  if (path.endsWith("/roles") && method === "post") return "Role:CREATE";
  if (path.endsWith("/roles") || path.includes("/roles/{id}")) return method === "patch" ? "Role:UPDATE" : "Role:READ";
  if (path.includes("/users/{userId}/roles")) return method === "get" ? "User:READ" : "Role:ASSIGN";
  if (path.includes("/sessions")) return method === "delete" ? "Session:MANAGE" : "Session:READ";
  if (path.endsWith("/status")) return "User:SUSPEND";
  if (path.endsWith("/agent-status")) return "Agent:APPROVE";
  return "an explicitly assigned RBAC permission";
};
const register = (method: "get" | "post" | "patch" | "delete", path: string, summary: string, body?: z.ZodTypeAny, params?: z.ZodObject<any>, status: 200 | 201 = 200) => registry.registerPath({ method, path, tags: ["RBAC and Accounts"], summary, description: `Requires bearer JWT authentication and ${permissionFor(method, path)}.`, ...secured, ...(params ? { request: { params } } : {}), ...(body ? { request: { body: jsonBody(body) } } : {}), responses: status === 201 ? { 201: { description: "Created.", content: { "application/json": { schema: successResponse() } } }, ...standardResponses(undefined, true) } : standardResponses(undefined, true) } as any);

registry.registerComponent("schemas", "PermissionDomain", { type: "string", enum: [...PERMISSION_DOMAINS] });
registry.registerComponent("schemas", "PermissionAction", { type: "string", enum: [...PERMISSION_ACTIONS] });
register("get", "/admin/permissions", "List the generated permission catalogue");
register("get", "/admin/roles", "List roles and permission counts");
register("post", "/admin/roles", "Create a role with grouped permissions", CreateRoleValidator, undefined, 201);
register("get", "/admin/roles/{id}", "Get a role and its permissions", undefined, idParams);
register("patch", "/admin/roles/{id}", "Update role details or replace permissions", UpdateRoleValidator, idParams);
register("get", "/admin/roles/{id}/users", "List users assigned to a role", undefined, idParams);
register("get", "/admin/users/{userId}/roles", "List a user's roles", undefined, userParams);
register("post", "/admin/users/{userId}/roles/{roleId}", "Assign a role to a user", undefined, assignmentParams);
register("delete", "/admin/users/{userId}/roles/{roleId}", "Revoke a role from a user", undefined, assignmentParams);
register("get", "/admin/users/{userId}/sessions", "List a user's active sessions", undefined, userParams);
register("delete", "/admin/users/{userId}/sessions/{sessionId}", "Revoke a user's active session", undefined, z.object({ userId: z.string(), sessionId: z.string() }));
register("patch", "/admin/users/{userId}/status", "Activate or suspend an account", AccountStatusValidator, userParams);
register("patch", "/admin/users/{userId}/agent-status", "Approve, reject, or suspend an agent/referrer", AgentApprovalValidator, userParams);
register("patch", "/admin/users/{userId}/agent-category", "Set an agent/referrer's public, agent, or staff category", AgentCategoryValidator, userParams);

for (const [method, path, summary] of [
  ["post", "/auth/refresh", "Rotate a refresh token"],
  ["post", "/auth/logout", "Revoke the current session"],
  ["get", "/auth/sessions", "List the authenticated user's active sessions"],
  ["delete", "/auth/sessions", "Revoke all sessions for the authenticated user"],
  ["delete", "/auth/sessions/{id}", "Revoke one of the authenticated user's sessions"],
] as const) registry.registerPath({ method, path, tags: ["Auth"], summary, ...(method === "post" && path.endsWith("refresh") ? { request: { body: jsonBody(z.object({ refreshToken: z.string() })) } } : {}), ...(path === "/auth/refresh" ? {} : { security: bearer }), responses: standardResponses(undefined, path !== "/auth/refresh") });
