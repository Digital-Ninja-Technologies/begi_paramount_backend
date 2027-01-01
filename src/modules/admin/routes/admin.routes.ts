import { Router } from "express";
import { authRequired, authorize } from "../../../api/middlewares/auth";
import { createRateLimiter } from "../../../api/middlewares/rateLimit";
import { AdminController } from "../admin.controller";
import companyRoutes from "../../companies/company.routes";

const router = Router();
const controller = new AdminController();

const reminderTriggerLimit = createRateLimiter(
  3,
  15 * 60 * 1000,
  "Too many manual reminder trigger requests. Please wait before retrying.",
);

router.use(authRequired);
router.use("/companies", companyRoutes);
// Serves the overview alerts and KPI cards displayed at the top of the dashboard.
router.get("/overview", authorize("Dashboard:READ"), controller.getAdminDashboardOverview);
// Serves the monthly commission chart and revenue by company chart on the dashboard.
router.get("/analytics", authorize("Dashboard:READ"), controller.getAdminDashboardAnalytics);
// Serves the searchable, company-filtered, paginated referrals table and its status tab counts.
router.get("/referrals", authorize("Referral:READ"), controller.getAdminReferrals);
// Serves searchable, status-filtered, paginated withdrawal cards and counts for the super admin withdrawals section.
router.get("/withdrawals", authorize("Withdrawal:READ"), controller.getAdminWithdrawals);
// Serves the paginated latest referral activity table on the dashboard.
router.get("/referrals/recent", authorize("Dashboard:READ"), controller.getAdminDashboardRecentReferrals);
// Serves the searchable, filterable, paginated agents and referrers table.
router.get("/agents-and-referrers", authorize("Agent:READ"), controller.getAdminAgentAndReferrer);
router.get("/users", authorize("User:READ"), controller.users);
router.post("/reminders/trigger", authorize("Notification:MANAGE"), reminderTriggerLimit, controller.triggerReminders);
export default router;
