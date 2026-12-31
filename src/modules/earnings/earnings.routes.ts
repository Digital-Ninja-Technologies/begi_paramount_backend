import { Router } from "express";
import { authRequired, authorize, requireSuperAdmin } from "../../api/middlewares/auth";
import { validate } from "../../common/validations/validate";
import { EarningsController } from "./controllers/earnings.controller";
import { CommissionRuleValidator, EarningReversalValidator, PaymentConfirmationValidator } from "./validators/earnings.validator";

const router = Router();
const controller = new EarningsController();
router.use(authRequired);

// Exposes versioned commission rule configuration only to super administrators.
router.get("/commission-rules", requireSuperAdmin, controller.rules);
router.get("/commission-rules/options", requireSuperAdmin, controller.ruleOptions);
router.post("/commission-rules", requireSuperAdmin, validate(CommissionRuleValidator), controller.createRule);
router.post("/commission-rules/:ruleId/end", requireSuperAdmin, controller.endRule);

// Gives referrers their own reconstructed earnings ledger.
router.get("/mine", controller.mine);

// Restricts invoice confirmation, release, reversal, and payout decisions to explicit finance permissions.
router.post("/admin/referrals/:referralId/payments", authorize("Earning:CONFIRM_PAYMENT"), validate(PaymentConfirmationValidator), controller.confirmPayment);
router.post("/admin/release-due", authorize("Earning:RELEASE"), controller.releaseDue);
router.post("/admin/:earningId/reverse", authorize("Earning:REVERSE"), validate(EarningReversalValidator), controller.reverse);

export default router;
