import { Router } from "express";
import { authRequired, authorize } from "../../../api/middlewares/auth";
import { AuditLogController } from "../controllers/audit-log.controller";

const router = Router();
const controller = new AuditLogController();

router.use(authRequired, authorize("AuditLog:READ"));

router.get("/", controller.getAll);
router.get("/:id", controller.getOne);

export default router;
