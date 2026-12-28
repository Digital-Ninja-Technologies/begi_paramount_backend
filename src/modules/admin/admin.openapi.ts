import { registry, bearer, standardResponses } from "../../core/openapi/registry";

for (const [method, path, summary] of [
  ["get", "/admin/overview", "Get the admin dashboard overview"],
  ["get", "/admin/users", "List users"],
  ["post", "/admin/reminders/trigger", "Trigger contribution reminders"],
] as const) {
  registry.registerPath({ method, path, tags: ["Admin"], summary, description: "Requires an admin or super-admin account.", security: bearer, responses: standardResponses(undefined, true) });
}
