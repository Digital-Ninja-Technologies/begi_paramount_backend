import { Router } from "express";
import authRoutes from "../../modules/auth/routes/auth.routes";
import notificationRoutes from "../../modules/notifications/routes/notification.routes";
import adminRoutes from "../../modules/admin/admin.routes";
import contactRoutes from "../../modules/contact/routes/contact.routes";
import auditLogRoutes from "../../modules/audit/routes/audit-log.routes";
import rbacRoutes from "../../modules/rbac/rbac.routes";

const router = Router();

router.get("/health", (req, res) => {
  res.status(200).json({
    success: true,

    message: "Journey Home Backend is running.",

    timestamp: new Date(),
  });
});

router.use("/auth", authRoutes);
router.use("/admin", adminRoutes);
router.use("/notifications", notificationRoutes);
router.use("/contact", contactRoutes);
router.use("/audit-logs", auditLogRoutes);
router.use("/admin", rbacRoutes);


export default router;
