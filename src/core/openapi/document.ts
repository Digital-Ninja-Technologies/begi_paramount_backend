import { OpenApiGeneratorV3 } from "@asteasolutions/zod-to-openapi";
import { registry } from "./registry";

// Importing these files registers each feature's endpoints without changing its
// Express route file or middleware chain.
import "../../modules/auth/auth.openapi";
import "../../modules/admin/admin.openapi";
import "../../modules/contact/contact.openapi";
import "../../modules/notifications/notifications.openapi";
import "../../modules/rbac/rbac.openapi";
import "../../modules/companies/company.openapi";
import "../../modules/referrals/referral.openapi";
import "../../modules/earnings/earnings.openapi";
import "../../modules/withdrawals/withdrawal.openapi";
import "../../modules/file/file.openapi";
import "../../modules/audit/audit-log.openapi";
import "../../api/routes/health.openapi";

const port = Number(process.env.APP_PORT) || 3044;
const serverUrl = (process.env.OPENAPI_SERVER_URL || `http://localhost:${port}`).replace(/\/$/, "");

export const openApiDocument = new OpenApiGeneratorV3(registry.definitions).generateDocument({
  openapi: "3.0.3",
  info: {
    title: "Journey Home API",
    version: "1.0.0",
    description: "Interactive API reference for the Journey Home backend.",
  },
  servers: [{ url: `${serverUrl}/api/v1`, description: "Journey Home API" }],
});
