import { Router } from "express";
import { authRequired, authorize } from "../../api/middlewares/auth";
import { Request, Response, NextFunction } from "express";
import { createRateLimiter } from "../../api/middlewares/rateLimit";
import { validate } from "../../common/validations/validate";
import { ReferralController } from "./controllers/referral.controller";
import {
  ManualReferralValidator,
  PublicReferralValidator,
  ReferralAttributionValidator,
  ReferralEligibilityReviewValidator,
  ReferralNoteValidator,
  ReferralReassignmentValidator,
  ReferralStatusValidator,
} from "./validators/referral.validator";

const router = Router();
const controller = new ReferralController();
const publicReferralLimit = createRateLimiter(12, 15 * 60 * 1000, "Too many referral requests. Please try again later.");

// Restricts paid confirmation to reviewers assigned the separate finance permission.
const authorizeStatusChange = (req: Request, res: Response, next: NextFunction) => {
  const permission = ["PART_PAID", "PAID"].includes(req.body.status) ? "Referral:MARK_PAID" : "Referral:REVIEW";
  return authorize(permission)(req, res, next);
};

// Public website handoff routes use a short-lived signed attribution token and are rate limited.
router.post("/public/attribution", publicReferralLimit, validate(ReferralAttributionValidator), controller.issueAttribution);
router.post("/public/intake", publicReferralLimit, validate(PublicReferralValidator), controller.publicIntake);

// Referrer routes require a verified, approved account; ownership is checked again in the service.
router.use(authRequired);
router.get("/my-links", controller.myLinks);
router.post("/", validate(ManualReferralValidator), controller.createManual);
router.get("/mine", controller.mine);
router.get("/mine/:referralId", controller.mineById);

// Reviewer routes require explicit referral permissions and return the full client/referrer record.
router.get("/admin", authorize("Referral:READ"), controller.reviewList);
router.get("/admin/:referralId", authorize("Referral:READ"), controller.reviewById);
router.patch("/admin/:referralId/eligibility", authorize("Referral:REVIEW"), validate(ReferralEligibilityReviewValidator), controller.reviewEligibility);
router.patch("/admin/:referralId/status", validate(ReferralStatusValidator), authorizeStatusChange, controller.updateStatus);
router.patch("/admin/:referralId/company", authorize("Referral:REVIEW"), validate(ReferralReassignmentValidator), controller.reassignCompany);
router.post("/admin/:referralId/notes", authorize("Referral:REVIEW"), validate(ReferralNoteValidator), controller.addNote);

export default router;
