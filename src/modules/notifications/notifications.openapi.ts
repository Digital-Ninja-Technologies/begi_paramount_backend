import { registry, bearer, standardResponses } from "../../core/openapi/registry";
import { z } from "zod";

registry.registerPath({ method: "get", path: "/notifications", tags: ["Notifications"], summary: "List the authenticated user's notifications", security: bearer, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "get", path: "/notifications/admin", tags: ["Notifications"], summary: "List notifications for administrators", security: bearer, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "patch", path: "/notifications/{id}/read", tags: ["Notifications"], summary: "Mark a notification as read", security: bearer, request: { params: z.object({ id: z.string() }) }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "delete", path: "/notifications/{id}", tags: ["Notifications"], summary: "Delete a notification", security: bearer, request: { params: z.object({ id: z.string() }) }, responses: standardResponses(undefined, true) });
