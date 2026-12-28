import { registry, bearer, standardResponses } from "../../core/openapi/registry";
import { z } from "zod";

registry.registerPath({ method: "get", path: "/audit-logs", tags: ["Audit Logs"], summary: "List audit log entries", security: bearer, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "get", path: "/audit-logs/{id}", tags: ["Audit Logs"], summary: "Get an audit log entry", security: bearer, request: { params: z.object({ id: z.string() }) }, responses: standardResponses(undefined, true) });
