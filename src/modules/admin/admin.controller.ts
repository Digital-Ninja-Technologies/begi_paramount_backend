import { Request, Response, NextFunction } from "express";
import { successResponse } from "../../common/response/success-response";
import { parsePageOptions, queryString } from "../../common/utils/pagination";
import { BadRequestError } from "../../common/errors/BadRequestError";
import { AdminReferralsService } from "./services/admin-referrals.service";
import { AdminWithdrawalsService } from "./services/admin-withdrawals.service";
import { AdminAgentAndReferrerService } from "./services/admin-agent-referrer.service";
import { AdminDashboardFilters, AdminDashboardService } from "./services/admin.service";
import { runContributionReminders } from "../subscriptions/services/reminder-cron.service";

export class AdminController {

  private service = new AdminDashboardService();
  private agentAndReferrerService = new AdminAgentAndReferrerService();
  private referralsService = new AdminReferralsService();
  private withdrawalsService = new AdminWithdrawalsService();

  // Parses and validates common company and date filters shared by all three dashboard data endpoints.
  private getAdminDashboardFilters(req: Request): AdminDashboardFilters {
    // Reads optional query values as clean strings using the shared pagination utility.
    const startRaw = queryString(req.query.startDate);
    const endRaw = queryString(req.query.endDate);
    const companyId = queryString(req.query.companyId);

    // Defaults the overview period to the most recent 90 days when dates are not supplied.
    const defaultEndDate = new Date();
    const defaultStartDate = new Date(defaultEndDate.getTime() - 90 * 24 * 60 * 60 * 1000);

    // Expands date-only query values to include the full start and end days in UTC.
    const startDate = startRaw ? new Date(`${startRaw}T00:00:00.000Z`) : defaultStartDate;
    const endDate = endRaw ? new Date(`${endRaw}T23:59:59.999Z`) : defaultEndDate;

    // Rejects invalid date values and periods where the start comes after the end.
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || startDate > endDate) {
      throw new BadRequestError("Invalid dashboard date range");
    }

    // Rejects malformed MongoDB company IDs before any dashboard query runs.
    if (companyId && !/^[a-f\d]{24}$/i.test(companyId)) {
      throw new BadRequestError("Invalid companyId");
    }

    // Returns normalized filters for the requested dashboard service method.
    return { companyId, startDate, endDate };
  }

  // Returns action alerts and KPI cards shown in the first super admin dashboard screenshot.
  getAdminDashboardOverview = async (req: Request, res: Response, next: NextFunction) => {
    try {
      successResponse(
        res,
        "Admin dashboard overview retrieved successfully",
        await this.service.getAdminDashboardOverview(this.getAdminDashboardFilters(req)),
      );
    } catch (error) {
      next(error);
    }
  };

  // Returns monthly commission and revenue by company for the second super admin dashboard screenshot.
  getAdminDashboardAnalytics = async (req: Request, res: Response, next: NextFunction) => {
    try {
      successResponse(
        res,
        "Admin dashboard analytics retrieved successfully",
        await this.service.getAdminDashboardAnalytics(this.getAdminDashboardFilters(req)),
      );
    } catch (error) {
      next(error);
    }
  };

  // Returns paginated latest referral activity rows for the third super admin dashboard screenshot.
  getAdminDashboardRecentReferrals = async (req: Request, res: Response, next: NextFunction) => {
    try {
      successResponse(
        res,
        "Admin dashboard recent referral activity retrieved successfully",
        await this.service.getAdminDashboardRecentReferrals({
          ...this.getAdminDashboardFilters(req),
          pageOptions: parsePageOptions(req.query, 10, 50),
        }),
      );
    } catch (error) {
      next(error);
    }
  };

  // Returns filtered and paginated agent and referrer rows for the corresponding super admin section.
  getAdminAgentAndReferrer = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const requestedType = queryString(req.query.type);
      const requestedStatus = queryString(req.query.status);
      const validatedFilters = this.agentAndReferrerService.validateAgentAndReferrerFilters(requestedType, requestedStatus);

      successResponse(
        res,
        "Admin agents and referrers retrieved successfully",
        await this.agentAndReferrerService.getAdminAgentAndReferrer({
          ...validatedFilters,
          search: queryString(req.query.search),
          pageOptions: parsePageOptions(req.query),
        }),
      );
    } catch (error) {
      next(error);
    }
  };

  // Returns the filtered and paginated referrals table for the super admin referrals section.
  getAdminReferrals = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const validatedFilters = this.referralsService.validateAdminReferralFilters(
        queryString(req.query.companyId),
        queryString(req.query.status),
      );

      successResponse(
        res,
        "Admin referrals retrieved successfully",
        await this.referralsService.getAdminReferralsList({
          ...validatedFilters,
          search: queryString(req.query.search),
          pageOptions: parsePageOptions(req.query, 20, 100),
        }),
      );
    } catch (error) {
      next(error);
    }
  };

  // Returns filtered and paginated withdrawal cards for the super admin withdrawals section.
  getAdminWithdrawals = async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Validates the selected status tab before constructing the withdrawal service request.
      const status = this.withdrawalsService.validateAdminWithdrawalStatus(queryString(req.query.status));

      // Sends normalized filters and the shared pagination options to the dedicated withdrawal service.
      successResponse(
        res,
        "Admin withdrawals retrieved successfully",
        await this.withdrawalsService.getAdminWithdrawals({
          status,
          search: queryString(req.query.search),
          pageOptions: parsePageOptions(req.query, 20, 100),
        }),
      );
    } catch (error) {
      next(error);
    }
  };

  
  users = async (req: Request, res: Response, next: NextFunction) => {
    try {
      successResponse(
        res,
        "Users retrieved successfully",
        await this.service.users(
          parsePageOptions(req.query),
          queryString(req.query.search),
        ),
      );
    } catch (error) {
      next(error);
    }
  };

  triggerReminders = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const refDateRaw = queryString(req.query.date);
      const referenceDate = refDateRaw ? new Date(refDateRaw) : new Date();
      if (Number.isNaN(referenceDate.getTime())) {
        throw new BadRequestError("Invalid reference date");
      }
      const result = await runContributionReminders(referenceDate);
      successResponse(res, "Contribution reminders triggered successfully", result);
    } catch (error) {
      next(error);
    }
  };
}
