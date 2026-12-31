import { NextFunction, Request, Response } from "express";
import { successResponse } from "../../../common/response/success-response";
import { WithdrawalService } from "../services/withdrawal.service";

const context = (req: Request) => ({ ipAddress: req.ip, userAgent: req.get("user-agent") });

export class WithdrawalController {
  private service = new WithdrawalService();

  // Creates a payout request for the signed-in referrer without initiating a transfer.
  request = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Withdrawal requested", await this.service.requestWithdrawal(req.user!.userId, req.body.amountNaira, req.user!.userId, context(req)), 201); } catch (error) { next(error); } };

  // Lists withdrawal requests for finance reviewers.
  listAdmin = async (_req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Withdrawal requests retrieved", await this.service.listWithdrawals()); } catch (error) { next(error); } };

  // Lists withdrawal history belonging to the signed-in referrer.
  listMine = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Your withdrawals retrieved", await this.service.listWithdrawals(req.user!.userId)); } catch (error) { next(error); } };

  // Approves or rejects a request and returns reserved funds to available earnings on rejection.
  review = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Withdrawal reviewed", await this.service.reviewWithdrawal(String(req.params.withdrawalId), req.body.approved, req.body.reason, req.user!.userId, context(req))); } catch (error) { next(error); } };

  // Records the external transfer reference after finance pays an approved withdrawal.
  markPaid = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Withdrawal marked paid", await this.service.markWithdrawalPaid(String(req.params.withdrawalId), req.body.paymentReference, req.user!.userId, context(req))); } catch (error) { next(error); } };
}
