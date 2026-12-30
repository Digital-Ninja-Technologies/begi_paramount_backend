import { registry, bearer, jsonBody, standardResponses, successResponse, UnauthorizedResponse, ForbiddenResponse } from "../../core/openapi/registry";
import { z } from "zod";
import {
  AddAdminValidator, ChangePasswordValidator, CloseAccountValidator,
  EmailAddressValidator, EmailTokenValidator, LoginValidator,
  NotificationPreferencesValidator, PasswordResetValidator, SignupValidator,
  UpdateProfileValidator,
} from "./validators/auth.validator";

const register = (method: "get" | "post" | "patch" | "delete", path: string, summary: string, options: {
  body?: Parameters<typeof jsonBody>[0]; protected?: boolean; status?: 200 | 201; data?: Parameters<typeof successResponse>[0]; description?: string;
} = {}) => registry.registerPath({
  method, path, tags: ["Auth"], summary, ...(options.description ? { description: options.description } : {}),
  ...(options.protected ? { security: bearer } : {}),
  ...(options.body ? { request: { body: jsonBody(options.body) } } : {}),
  ...(path.includes("{id}") ? { request: { params: z.object({ id: z.string() }) } } : {}),
  responses: options.status === 201 ? {
    201: { description: "Created.", content: { "application/json": { schema: successResponse(options.data) } } },
    400: standardResponses()[400],
    ...(options.protected ? { 401: UnauthorizedResponse, 403: ForbiddenResponse } : {}),
  } : standardResponses(options.data, options.protected),
});

const UserProfileSchema = z.object({
  id: z.string(), email: z.string().email(), name: z.string(),
  phoneNumber: z.string().nullable().optional(), role: z.string(),
  isSuperAdmin: z.boolean(), isEmailVerified: z.boolean(),
  accountStatus: z.string().optional(), registrationType: z.string().optional(), agentApprovalStatus: z.string().optional(),
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
  notificationPreferences: z.object({
    paymentReminders: z.boolean(), deficitAlerts: z.boolean(),
    serviceRequestUpdates: z.boolean(), productNewsOffers: z.boolean(),
  }).optional(),
});
const AuthResultSchema = z.object({
  user: z.object({ id: z.string(), email: z.string().email(), name: z.string(), role: z.string(), isSuperAdmin: z.boolean().optional() }),
  token: z.string(),
  refreshToken: z.string(), sessionId: z.string(),
});
const MessageResultSchema = z.object({ message: z.string() });
const SignupResultSchema = z.object({ message: z.string(), email: z.string().email() });
const PreferencesSchema = z.object({
  paymentReminders: z.boolean(), deficitAlerts: z.boolean(),
  serviceRequestUpdates: z.boolean(), productNewsOffers: z.boolean(),
});

register("post", "/auth/signup", "Create an account", { body: SignupValidator, status: 201, data: SignupResultSchema });
register("post", "/auth/login", "Log in", { body: LoginValidator, data: AuthResultSchema });
register("get", "/auth/me", "Get the authenticated profile", { protected: true, data: UserProfileSchema });
register("patch", "/auth/me", "Update the authenticated profile", { body: UpdateProfileValidator, protected: true, data: UserProfileSchema });
register("patch", "/auth/notification-preferences", "Update notification preferences", { body: NotificationPreferencesValidator, protected: true, data: PreferencesSchema });
register("delete", "/auth/me", "Delete the authenticated account", { body: CloseAccountValidator, protected: true, data: MessageResultSchema });
register("post", "/auth/verify-email", "Verify an email address", { body: EmailTokenValidator });
register("post", "/auth/resend-verification", "Request a verification email", { body: EmailAddressValidator });
register("post", "/auth/forgot-password", "Request a password reset", { body: EmailAddressValidator });
register("post", "/auth/reset-password", "Reset a password", { body: PasswordResetValidator });
register("post", "/auth/admin", "Create an admin account", { body: AddAdminValidator, protected: true, status: 201, description: "Requires the User:CREATE permission." });
register("delete", "/auth/admin/{id}", "Delete an admin account", { protected: true, description: "Requires the User:DELETE permission." });
register("patch", "/auth/change-password", "Change the authenticated user's password", { body: ChangePasswordValidator, protected: true });
register("get", "/auth/admins", "List admin accounts", { protected: true, description: "Requires the User:READ permission." });
register("get", "/auth/customers", "List customer accounts", { protected: true, description: "Requires the User:READ permission." });
