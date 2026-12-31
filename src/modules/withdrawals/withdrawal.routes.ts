import { Router } from "express";
import { authRequired, authorize } from "../../api/middlewares/auth";
import { validate } from "../../common/validations/validate";
import { WithdrawalController } from "./controllers/withdrawal.controller";
import { WithdrawalPaidValidator, WithdrawalRequestValidator, WithdrawalReviewValidator } from "./validators/withdrawal.validator";

const router = Router();
const controller = new WithdrawalController();
router.use(authRequired);

// Provides referrer-only payout request and history operations.
router.get("/mine", controller.listMine);
router.post("/mine", validate(WithdrawalRequestValidator), controller.request);

// Restricts payout administration to finance roles with matching withdrawal permissions.
router.get("/admin", authorize("Withdrawal:READ"), controller.listAdmin);
router.patch("/admin/:withdrawalId/review", authorize("Withdrawal:APPROVE"), validate(WithdrawalReviewValidator), controller.review);
router.patch("/admin/:withdrawalId/paid", authorize("Withdrawal:MARK_PAID"), validate(WithdrawalPaidValidator), controller.markPaid);

export default router;
