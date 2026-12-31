import { NextFunction, Request, Response } from "express";
import { successResponse } from "../../../common/response/success-response";
import { EarningsService } from "../services/earnings.service";

const context = (req: Request) => ({ ipAddress: req.ip, userAgent: req.get("user-agent") });

export class EarningsController {
  private service = new EarningsService();

  // Returns active or historical commission rules for the finance configuration screen.
  rules = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Commission rules retrieved", await this.service.listRules(req.query.active === "true")); } catch (error) { next(error); } };

  // Supplies active participating companies and their configured service strings for rule form selectors.
  ruleOptions = async (_req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Commission rule options retrieved", await this.service.ruleOptions()); } catch (error) { next(error); } };

  // Creates a new immutable rule version for a participating company and optional service.
  createRule = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Commission rule created", await this.service.createRule(req.body, req.user!.userId, context(req)), 201); } catch (error) { next(error); } };

  // Ends the active version while preserving its history and captured referral terms.
  endRule = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Commission rule ended", await this.service.endRule(String(req.params.ruleId), req.user!.userId, context(req))); } catch (error) { next(error); } };

  // Confirms a referred invoice payment and returns the idempotent earning result.
  confirmPayment = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Invoice payment confirmed", await this.service.confirmPayment(String(req.params.referralId), req.body, req.user!.userId, context(req)), 201); } catch (error) { next(error); } };

  // Releases due pending earnings into the available ledger bucket.
  releaseDue = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Eligible earnings released", await this.service.releaseDue(req.user!.userId, context(req))); } catch (error) { next(error); } };

  // Reverses a confirmed earning after a refund or payment invalidation.
  reverse = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Earning reversed", await this.service.reversePayment(String(req.params.earningId), req.body.reason, req.user!.userId, context(req))); } catch (error) { next(error); } };

  // Returns reconstructed earnings totals and transaction history for the signed-in referrer.
  mine = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Your earnings retrieved", await this.service.history(req.user!.userId)); } catch (error) { next(error); } };

}
