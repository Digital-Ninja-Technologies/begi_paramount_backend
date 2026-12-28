import { z } from "zod";
import { registry } from "../../core/openapi/registry";

registry.registerPath({
  method: "get",
  path: "/health",
  tags: ["System"],
  summary: "Check API health",
  responses: {
    200: {
      description: "API is running.",
      content: { "application/json": { schema: z.object({
        success: z.literal(true),
        message: z.string(),
        timestamp: z.string().datetime(),
      }) } },
    },
  },
});
