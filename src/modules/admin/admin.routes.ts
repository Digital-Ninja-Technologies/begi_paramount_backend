import { Router } from "express";
import { authRequired, authorize } from "../../api/middlewares/auth";
import { AdminController } from "./admin.controller";
import { createRateLimiter } from "../../api/middlewares/rateLimit";
import companyRoutes from "../companies/company.routes";

const router = Router();
const controller = new AdminController();

const reminderTriggerLimit = createRateLimiter(
  3,
  15 * 60 * 1000,
  "Too many manual reminder trigger requests. Please wait before retrying.",
);

router.use(authRequired);
router.use("/companies", companyRoutes);
router.get("/overview", authorize("Dashboard:READ"), controller.overview);
router.get("/users", authorize("User:READ"), controller.users);
router.post("/reminders/trigger", authorize("Notification:MANAGE"), reminderTriggerLimit, controller.triggerReminders);
export default router;
