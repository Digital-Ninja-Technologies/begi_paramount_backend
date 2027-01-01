import { BadRequestError } from "../../../common/errors/BadRequestError";
import { PageOptions, pageResult } from "../../../common/utils/pagination";
import { ReferralEligibility, ReferralSource, ReferralStatus } from "../../referrals/models/referral.model";
import { AdminDashboardRepository, AdminReferralDashboardTab } from "../repository/admin.repository";

// Defines the filters accepted by the super admin referrals table.
export interface AdminReferralsListFilters {
  companyId?: string;
  search?: string;
  status?: AdminReferralDashboardTab;
  pageOptions: PageOptions;
}

// Handles the super admin referrals table using repository methods for every database operation.
export class AdminReferralsService {

  // Returns searchable, company-filtered, paginated referral rows and counts for the dashboard status tabs.
  async getAdminReferralsList(filters: AdminReferralsListFilters) {
    // Validates the optional company ID before repository methods use it in database queries.
    if (filters.companyId && !/^[a-f\d]{24}$/i.test(filters.companyId)) {
      throw new BadRequestError("Invalid companyId");
    }

    // Rejects overly long search values before preparing a database text search.
    if (filters.search && filters.search.length > 200) {
      throw new BadRequestError("Referral search must be 200 characters or fewer");
    }

    // Loads the page, total matching count, and status tab counts through the admin repository.
    const result = await this.repository.getAdminReferralListData(filters, filters.pageOptions.skip, filters.pageOptions.limit);

    // Maps persisted referral fields into clear names and display labels required by the referrals table.
    const referralItems = result.referrals.map((referral: any) => {
      const displayStage = this.getReferralDisplayStage(referral.status, referral.eligibility);
      return {
        referralId: String(referral._id),
        clientName: referral.clientName,
        referralCode: referral.referralCode,
        companyId: String(referral.companyId?._id || referral.companyId),
        companyName: referral.companyId?.name || "Unknown company",
        serviceInterest: referral.serviceInterest,
        referrerId: String(referral.referrerId?._id || referral.referrerId),
        referrerName: referral.referrerId?.name || "Unknown referrer",
        referralSource: referral.source,
        referralSourceLabel: referral.source === ReferralSource.LINK ? "Through their link" : "Direct referral",
        estimatedValueKobo: referral.estimatedValueKobo ?? null,
        estimatedValueNaira: referral.estimatedValueKobo === undefined ? null : referral.estimatedValueKobo / 100,
        submittedAt: referral.createdAt,
        referralStatus: referral.status,
        eligibilityStatus: referral.eligibility,
        stageCode: displayStage.stageCode,
        stageLabel: displayStage.stageLabel,
      };
    });

    // Returns the selected filters, tab totals, and paginated referral activity rows.
    return {
      filters: {
        searchTerm: filters.search?.trim() || null,
        companyId: filters.companyId || null,
        status: filters.status || "ALL",
      },
      statusCounts: result.statusCounts,
      ...pageResult(referralItems, result.totalReferralCount, filters.pageOptions),
    };
  }

  // Validates company and status tab filter values received from the referrals dashboard query string.
  validateAdminReferralFilters(companyId?: string, status?: string): { companyId?: string; status?: AdminReferralDashboardTab } {
    // Lists the supported dashboard tabs shown above the referrals table.
    const validStatuses: AdminReferralDashboardTab[] = ["NEEDS_REVIEW", "IN_PROGRESS", "WAITING_FOR_PAYMENT", "PAID", "CLOSED"];

    // Rejects a malformed company ID before the database repository is called.
    if (companyId && !/^[a-f\d]{24}$/i.test(companyId)) {
      throw new BadRequestError("Invalid companyId");
    }

    // Rejects a selected tab value that is not defined for the referrals dashboard.
    if (status && status !== "ALL" && !validStatuses.includes(status as AdminReferralDashboardTab)) {
      throw new BadRequestError("Invalid referral dashboard status filter");
    }

    // Omits ALL filters so repository queries can return every matching referral.
    return {
      companyId,
      status: status && status !== "ALL" ? status as AdminReferralDashboardTab : undefined,
    };
  }

  // Converts a persisted referral status and eligibility state into the stage shown in the dashboard table.
  private getReferralDisplayStage(status: ReferralStatus, eligibility: ReferralEligibility) {
    // Shows eligibility flagged referrals under the dashboard's needs review stage.
    if (eligibility === ReferralEligibility.FLAGGED) return { stageCode: "NEEDS_REVIEW", stageLabel: "Needs review" };

    // Maps the persisted lifecycle status to a readable label for the referrals table.
    const statusLabels: Record<ReferralStatus, string> = {
      [ReferralStatus.SUBMITTED]: "Submitted",
      [ReferralStatus.CHECKED]: "Checked",
      [ReferralStatus.IN_PROGRESS]: "In progress",
      [ReferralStatus.CONTACTED]: "Contacted",
      [ReferralStatus.INSPECTION_BOOKED]: "Inspection booked",
      [ReferralStatus.QUOTE_SENT]: "Quote sent",
      [ReferralStatus.WON]: "Won",
      [ReferralStatus.PART_PAID]: "Part paid",
      [ReferralStatus.PAID]: "Client paid",
      [ReferralStatus.LOST]: "Lost",
      [ReferralStatus.NOT_ELIGIBLE]: "Not eligible",
      [ReferralStatus.REVERSED]: "Reversed",
    };

    // Returns the persisted status as the stable stage code and its frontend display label.
    return { stageCode: status, stageLabel: statusLabels[status] };
  }

  // Provides the repository used by this service for all database interaction.
  private repository = new AdminDashboardRepository();

}
