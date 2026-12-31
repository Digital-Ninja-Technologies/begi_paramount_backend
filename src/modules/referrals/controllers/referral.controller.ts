import { Request, Response, NextFunction } from "express";
import { successResponse } from "../../../common/response/success-response";
import { BadRequestError } from "../../../common/errors/BadRequestError";
import { parsePageOptions, queryString } from "../../../common/utils/pagination";
import { ReferralEligibility, ReferralStatus } from "../models/referral.model";
import { ReferralService } from "../services/referral.service";

const context = (req: Request) => ({ ipAddress: req.ip, userAgent: req.get("user-agent") });

export class ReferralController {
  private service = new ReferralService();

  // Creates a signed company referral-attribution token for a public company website.
  issueAttribution = async (req: Request, res: Response, next: NextFunction) => {
    try {
      successResponse(res, "Referral attribution created", await this.service.issueAttributionToken(req.body.companySlug, req.body.referralCode), 201);
    } catch (error) {
      next(error);
    }
  };

  // Creates a public website referral from a valid attribution token and client consent.
  publicIntake = async (req: Request, res: Response, next: NextFunction) => {
    try {
      successResponse(res, "Referral received", await this.service.createPublic(req.body, context(req)), 201);
    } catch (error) {
      next(error);
    }
  };

  // Returns personal referral links for every active company that is accepting referrals.
  myLinks = async (req: Request, res: Response, next: NextFunction) => {
    try {
      successResponse(res, "Referral links retrieved", await this.service.getMyLinks(req.user!.userId));
    } catch (error) {
      next(error);
    }
  };

  // Creates a manual referral for the authenticated approved agent/referrer.
  createManual = async (req: Request, res: Response, next: NextFunction) => {
    try {
      successResponse(res, "Referral submitted", await this.service.createManual(req.user!.userId, req.body, context(req)), 201);
    } catch (error) {
      next(error);
    }
  };

  // Lists only the authenticated referrer's own referrals with pagination and optional filters.
  mine = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyId = queryString(req.query.companyId);
      const statusRaw = queryString(req.query.status);
      if (companyId && !/^[a-f\d]{24}$/i.test(companyId)) throw new BadRequestError("Invalid companyId");
      if (statusRaw && !Object.values(ReferralStatus).includes(statusRaw as ReferralStatus)) throw new BadRequestError("Invalid referral status");
      const status = statusRaw as ReferralStatus | undefined;
      const result = await this.service.listMine(req.user!.userId, parsePageOptions(req.query), { companyId: queryString(req.query.companyId), status });
      successResponse(res, "Your referrals retrieved", result.items, 200, result.pagination);
    } catch (error) {
      next(error);
    }
  };

  // Returns a single referral and its public event history only when it belongs to the signed-in referrer.
  mineById = async (req: Request, res: Response, next: NextFunction) => {
    try {
      successResponse(res, "Referral retrieved", await this.service.getMine(req.user!.userId, String(req.params.referralId)));
    } catch (error) {
      next(error);
    }
  };

  // Searches all referrals for a reviewer using validated query filters and pagination.
  reviewList = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const statusRaw = queryString(req.query.status);
      const eligibilityRaw = queryString(req.query.eligibility);
      const companyId = queryString(req.query.companyId);
      const referrerId = queryString(req.query.referrerId);
      if (companyId && !/^[a-f\d]{24}$/i.test(companyId)) throw new BadRequestError("Invalid companyId");
      if (referrerId && !/^[a-f\d]{24}$/i.test(referrerId)) throw new BadRequestError("Invalid referrerId");
      if (statusRaw && !Object.values(ReferralStatus).includes(statusRaw as ReferralStatus)) throw new BadRequestError("Invalid referral status");
      if (eligibilityRaw && !Object.values(ReferralEligibility).includes(eligibilityRaw as ReferralEligibility)) throw new BadRequestError("Invalid referral eligibility");
      const status = statusRaw as ReferralStatus | undefined;
      const eligibility = eligibilityRaw as ReferralEligibility | undefined;
      const result = await this.service.listForReview(parsePageOptions(req.query), {
        companyId,
        referrerId,
        status,
        eligibility,
        search: queryString(req.query.search),
      });
      successResponse(res, "Referral review queue retrieved", result.items, 200, result.pagination);
    } catch (error) {
      next(error);
    }
  };

  // Returns a referral and its complete audit-friendly event timeline to an authorized reviewer.
  reviewById = async (req: Request, res: Response, next: NextFunction) => {
    try {
      successResponse(res, "Referral review record retrieved", await this.service.getForReview(String(req.params.referralId)));
    } catch (error) {
      next(error);
    }
  };

  // Records a reviewer eligibility decision and its user-visible reason in the timeline.
  reviewEligibility = async (req: Request, res: Response, next: NextFunction) => {
    try {
      successResponse(res, "Referral eligibility reviewed", await this.service.reviewEligibility(String(req.params.referralId), req.body.decision, req.body.reason, req.user!.userId, context(req)));
    } catch (error) {
      next(error);
    }
  };

  // Updates the referral pipeline stage, requiring a reason for exception or reversal states.
  updateStatus = async (req: Request, res: Response, next: NextFunction) => {
    try {
      successResponse(res, "Referral status updated", await this.service.updateStatus(String(req.params.referralId), req.body.status, req.body.reason, req.user!.userId, context(req), req.body.externalLeadId));
    } catch (error) {
      next(error);
    }
  };

  // Reassigns a referral to another eligible company and records the change for the referrer.
  reassignCompany = async (req: Request, res: Response, next: NextFunction) => {
    try {
      successResponse(res, "Referral company reassigned", await this.service.reassignCompany(String(req.params.referralId), req.body.companyId, req.body.reason, req.user!.userId, context(req)));
    } catch (error) {
      next(error);
    }
  };

  // Adds an internal or referrer-visible reviewer note to the referral history.
  addNote = async (req: Request, res: Response, next: NextFunction) => {
    try {
      successResponse(res, "Referral note added", await this.service.addNote(String(req.params.referralId), req.body.note, req.body.visibleToReferrer, req.user!.userId, context(req)));
    } catch (error) {
      next(error);
    }
  };
}
