import { NextFunction, Request, Response } from "express";
import { successResponse } from "../../../common/response/success-response";
import { WithdrawalService } from "../services/withdrawal.service";
import { PayoutDetails } from "../services/payout-account-crypto";

const context = (req: Request) => ({ ipAddress: req.ip, userAgent: req.get("user-agent") });

export class WithdrawalController {
  private service = new WithdrawalService();

  // Returns only masked payout account details for the signed-in referrer.
  getAccount = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const account = await this.service.getPayoutAccount(req.user!.userId);
      successResponse(res, "Payout account retrieved", account);
    } catch (error) {
      next(error);
    }
  };

  // Saves the referrer's single payout account and starts the configured security pause after a change.
  saveAccount = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const account = await this.service.savePayoutAccount(req.user!.userId, req.body as PayoutDetails, req.user!.userId, context(req));
      successResponse(res, "Payout account saved", account);
    } catch (error) {
      next(error);
    }
  };

  // Returns the super-admin-configured minimum, holding period, and account-change pause settings.
  getSettings = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const settings = await this.service.getSettings();
      successResponse(res, "Withdrawal settings retrieved", settings);
    } catch (error) {
      next(error);
    }
  };

  // Saves withdrawal constraints configured by a super administrator.
  updateSettings = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const settings = await this.service.updateSettings(req.body, req.user!.userId, context(req));
      successResponse(res, "Withdrawal settings updated", settings);
    } catch (error) {
      next(error);
    }
  };

  // Creates a payout request for the signed-in referrer without initiating a transfer.
  request = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const withdrawal = await this.service.requestWithdrawal(req.user!.userId, req.body.amountNaira, req.user!.userId, context(req));
      successResponse(res, "Withdrawal requested", withdrawal, 201);
    } catch (error) {
      next(error);
    }
  };

  // Lists withdrawal requests for finance reviewers.
  listAdmin = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const withdrawals = await this.service.listWithdrawals();
      successResponse(res, "Withdrawal requests retrieved", withdrawals);
    } catch (error) {
      next(error);
    }
  };

  // Exports the approved payout batch as CSV with decrypted account details for authorized finance staff.
  exportBatch = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rows = await this.service.exportPayoutBatch(req.user!.userId, context(req));
      const columns = ["withdrawalId", "referrerName", "referrerEmail", "amountKobo", "amountNaira", "bankCode", "bankName", "accountName", "accountNumber", "requestedAt", "earningBreakdown"] as const;
      const csvCell = (value: unknown) => {
        const raw = String(value ?? "");
        const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
        return `"${safe.replaceAll('"', '""')}"`;
      };
      const csv = [columns.join(","), ...rows.map(row => columns.map(column => csvCell(column === "earningBreakdown" ? JSON.stringify(row.earningBreakdown) : row[column])).join(","))].join("\r\n");
      res.status(200).set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=approved-withdrawals.csv" }).send(csv);
    } catch (error) {
      next(error);
    }
  };

  // Lists withdrawal history belonging to the signed-in referrer.
  listMine = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const withdrawals = await this.service.listWithdrawals(req.user!.userId);
      successResponse(res, "Your withdrawals retrieved", withdrawals);
    } catch (error) {
      next(error);
    }
  };

  // Approves or rejects a request and returns reserved funds to available earnings on rejection.
  review = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const withdrawal = await this.service.reviewWithdrawal(String(req.params.withdrawalId), req.body.approved, req.body.reason, req.user!.userId, context(req));
      successResponse(res, "Withdrawal reviewed", withdrawal);
    } catch (error) {
      next(error);
    }
  };

  // Records the external transfer reference after finance pays an approved withdrawal.
  markPaid = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const withdrawal = await this.service.markWithdrawalPaid(String(req.params.withdrawalId), req.body.paymentReference, req.body.paidAt, req.user!.userId, context(req));
      successResponse(res, "Withdrawal marked paid", withdrawal);
    } catch (error) {
      next(error);
    }
  };
}
