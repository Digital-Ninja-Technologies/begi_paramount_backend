import { registry, bearer, standardResponses } from "../../core/openapi/registry";

for (const [method, path, summary] of [
  ["get", "/admin/overview", "Get the admin dashboard overview"],
  ["get", "/admin/users", "List users"],
  ["post", "/admin/reminders/trigger", "Trigger contribution reminders"],
] as const) {
  const permission = path === "/admin/overview" ? "Dashboard:READ" : path === "/admin/users" ? "User:READ" : "Notification:MANAGE";
  registry.registerPath({ method, path, tags: ["Admin"], summary, description: `Requires bearer authentication and ${permission}.`, security: bearer, responses: standardResponses(undefined, true) });
}
