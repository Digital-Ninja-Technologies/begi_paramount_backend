import { extendZodWithOpenApi, OpenAPIRegistry } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

// Extend once, centrally, before feature schemas are registered.
extendZodWithOpenApi(z);

export const registry = new OpenAPIRegistry();

registry.registerComponent("securitySchemes", "BearerAuth", {
  type: "http",
  scheme: "bearer",
  bearerFormat: "JWT",
  description: "Use the access token returned by POST /auth/login.",
});

export const ApiErrorSchema = z.object({
  success: z.literal(false),
  message: z.string(),
});

export const UnauthorizedResponse = {
  description: "Authentication required or invalid.",
  content: { "application/json": { schema: ApiErrorSchema } },
};
export const ForbiddenResponse = {
  description: "Authenticated user lacks the required role.",
  content: { "application/json": { schema: ApiErrorSchema } },
};

// successResponse always emits this envelope. Endpoint-specific `data` schemas
// can be supplied when the controller's serialized result is known.
export const successResponse = (data: z.ZodTypeAny = z.unknown()) => z.object({
  success: z.literal(true),
  message: z.string(),
  data: data.optional(),
  meta: z.unknown().optional(),
});

export const jsonBody = (schema: z.ZodTypeAny) => ({
  required: true,
  content: { "application/json": { schema } },
});

export const standardResponses = (data?: z.ZodTypeAny, protectedRoute = false) => ({
  200: {
    description: "Request completed successfully.",
    content: { "application/json": { schema: successResponse(data) } },
  },
  400: {
    description: "Invalid request.",
    content: { "application/json": { schema: ApiErrorSchema } },
  },
  ...(protectedRoute ? { 401: UnauthorizedResponse, 403: ForbiddenResponse } : {}),
  404: {
    description: "Requested resource was not found.",
    content: { "application/json": { schema: ApiErrorSchema } },
  },
  500: {
    description: "Unexpected server error.",
    content: { "application/json": { schema: ApiErrorSchema } },
  },
});

export const bearer = [{ BearerAuth: [] }];
