import { Router } from "express";
import { authRequired, authorize, requireSuperAdmin } from "../../api/middlewares/auth";
import { validate } from "../../common/validations/validate";
import { WithdrawalController } from "./controllers/withdrawal.controller";
import { PayoutAccountValidator, WithdrawalPaidValidator, WithdrawalRequestValidator, WithdrawalReviewValidator, WithdrawalSettingsValidator } from "./validators/withdrawal.validator";

const router = Router();
const controller = new WithdrawalController();
router.use(authRequired);

// Provides referrer-only payout request and history operations.
router.get("/mine", controller.listMine);
router.post("/mine", validate(WithdrawalRequestValidator), controller.request);
router.get("/mine/account", controller.getAccount);
router.put("/mine/account", validate(PayoutAccountValidator), controller.saveAccount);

// Restricts global minimum and holding-period settings to super administrators.
router.get("/admin/settings", requireSuperAdmin, controller.getSettings);
router.put("/admin/settings", requireSuperAdmin, validate(WithdrawalSettingsValidator), controller.updateSettings);

// Restricts payout administration to finance roles with matching withdrawal permissions.
router.get("/admin", authorize("Withdrawal:READ"), controller.listAdmin);
router.get("/admin/export", authorize("Withdrawal:EXPORT"), controller.exportBatch);
router.patch("/admin/:withdrawalId/review", authorize("Withdrawal:APPROVE"), validate(WithdrawalReviewValidator), controller.review);
router.patch("/admin/:withdrawalId/paid", authorize("Withdrawal:MARK_PAID"), validate(WithdrawalPaidValidator), controller.markPaid);

export default router;
