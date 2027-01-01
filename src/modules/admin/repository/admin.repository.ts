import { AccountStatus, AgentApprovalStatus, ReferrerCategory, RegistrationType, User } from "../../auth/models/auth.model";
import { Company } from "../../companies/models/company.model";
import { Earning, LedgerEventType } from "../../earnings/models/earning.model";
import { Referral, ReferralEligibility, ReferralStatus } from "../../referrals/models/referral.model";
import { escapeRegex } from "../../../common/utils/pagination";
import { Withdrawal, WithdrawalStatus } from "../../withdrawals/models/withdrawal.model";

// Defines the common date and company filters used by dashboard database queries.
export interface AdminDashboardRepositoryFilters {
  companyId?: string;
  startDate: Date;
  endDate: Date;
}

// Defines the filters used by the agents and referrers administration table.
export interface AdminAgentAndReferrerRepositoryFilters {
  search?: string;
  type?: "AGENT" | "PUBLIC_REFERRER" | "STAFF";
  status?: "TO_APPROVE" | "ACTIVE" | "SUSPENDED" | "REJECTED";
}

// Defines the status tabs and filters used by the admin referrals table.
export type AdminReferralDashboardTab = "NEEDS_REVIEW" | "IN_PROGRESS" | "WAITING_FOR_PAYMENT" | "PAID" | "CLOSED";

// Defines the company, search, and selected status tab filters for admin referral queries.
export interface AdminReferralRepositoryFilters {
  companyId?: string;
  search?: string;
  status?: AdminReferralDashboardTab;
}

// Defines the rows, counts, and status tab totals returned by the admin referrals repository.
export interface AdminReferralListRepositoryResult {
  referrals: any[];
  totalReferralCount: number;
  statusCounts: { all: number; needsReview: number; inProgress: number; waitingForPayment: number; paid: number; closed: number };
}

// Defines the search and status filters accepted by the admin withdrawals table.
export interface AdminWithdrawalRepositoryFilters {
  search?: string;
  status?: WithdrawalStatus;
}

// Defines the paginated withdrawal rows, matching total, and tab counts returned from MongoDB.
export interface AdminWithdrawalListRepositoryResult {
  withdrawals: any[];
  totalWithdrawalCount: number;
  statusCounts: { all: number; toReview: number; toPay: number; paid: number; rejected: number };
}

// Contains all MongoDB reads required by the separate super admin dashboard APIs.
export class AdminDashboardRepository {

  // Loads one page of dashboard withdrawal rows and counts for every status tab using the same search filter.
  async getAdminWithdrawalListData(filters: AdminWithdrawalRepositoryFilters, skip: number, limit: number): Promise<AdminWithdrawalListRepositoryResult> {
    const searchPattern = filters.search ? new RegExp(escapeRegex(filters.search), "i") : undefined;
    const matchingReferrerIds = searchPattern
      ? await User.find({ $or: [{ name: searchPattern }, { phoneNumber: searchPattern }, { email: searchPattern }] }).distinct("_id")
      : [];
    const searchFilter = searchPattern ? {
      $or: [
        { referrerId: { $in: matchingReferrerIds } },
        { "payoutAccount.bankName": searchPattern },
        { "payoutAccount.accountName": searchPattern },
        { "payoutAccount.maskedAccountNumber": searchPattern },
        { paymentReference: searchPattern },
      ],
    } : {};
    const baseFilter = { $and: [searchFilter] };
    const listFilter = { $and: [searchFilter, filters.status ? { status: filters.status } : {}] };

    const [withdrawals, totalWithdrawalCount, all, toReview, toPay, paid, rejected] = await Promise.all([
      Withdrawal.find(listFilter)
        .populate("referrerId", "name email")
        .populate("earningBreakdown.companyId", "name")
        .sort({ requestedAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Withdrawal.countDocuments(listFilter),
      Withdrawal.countDocuments(baseFilter),
      Withdrawal.countDocuments({ $and: [baseFilter, { status: WithdrawalStatus.REQUESTED }] }),
      Withdrawal.countDocuments({ $and: [baseFilter, { status: WithdrawalStatus.APPROVED }] }),
      Withdrawal.countDocuments({ $and: [baseFilter, { status: WithdrawalStatus.PAID }] }),
      Withdrawal.countDocuments({ $and: [baseFilter, { status: WithdrawalStatus.REJECTED }] }),
    ]);

    return { withdrawals, totalWithdrawalCount, statusCounts: { all, toReview, toPay, paid, rejected } };
  }

  // Returns paginated admin referral rows, total filtered results, and counts for every referrals status tab.
  async getAdminReferralListData(filters: AdminReferralRepositoryFilters, skip: number, limit: number): Promise<AdminReferralListRepositoryResult> {
    const safeSearch = filters.search?.trim() ? escapeRegex(filters.search.trim()) : undefined;
    const searchPattern = new RegExp(safeSearch || "$^", "i");
    const matchingReferrerIds = safeSearch
      ? await User.find({ $or: [{ name: searchPattern }, { phoneNumber: searchPattern }, { email: searchPattern }, { referralCode: searchPattern }] }).distinct("_id")
      : [];
    const companyFilter = filters.companyId ? { companyId: filters.companyId } : {};
    const searchFilter = safeSearch ? {
      $or: [
        { clientName: searchPattern },
        { organisation: searchPattern },
        { clientPhone: searchPattern },
        { clientEmail: searchPattern },
        { referralCode: searchPattern },
        { serviceInterest: searchPattern },
        { referrerId: { $in: matchingReferrerIds } },
      ],
    } : {};
    const commonFilter = { $and: [companyFilter, searchFilter] };
    const selectedStatusFilter = this.adminReferralStatusFilter(filters.status);
    const listFilter = { $and: [companyFilter, searchFilter, selectedStatusFilter] };

    const [referrals, totalReferralCount, groupedStatusCounts] = await Promise.all([
      Referral.find(listFilter)
        .populate("companyId", "name")
        .populate("referrerId", "name")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Referral.countDocuments(listFilter),
      Referral.aggregate([
        { $match: commonFilter },
        {
          $group: {
            _id: null,
            all: { $sum: 1 },
            needsReview: { $sum: { $cond: [{ $and: [
              { $eq: ["$eligibility", ReferralEligibility.FLAGGED] },
              { $in: ["$status", [ReferralStatus.SUBMITTED, ReferralStatus.CHECKED, ReferralStatus.IN_PROGRESS, ReferralStatus.CONTACTED, ReferralStatus.INSPECTION_BOOKED, ReferralStatus.QUOTE_SENT]] },
            ] }, 1, 0] } },
            inProgress: { $sum: { $cond: [{ $and: [
              { $in: ["$status", [ReferralStatus.SUBMITTED, ReferralStatus.CHECKED, ReferralStatus.IN_PROGRESS, ReferralStatus.CONTACTED, ReferralStatus.INSPECTION_BOOKED, ReferralStatus.QUOTE_SENT]] },
              { $ne: ["$eligibility", ReferralEligibility.FLAGGED] },
            ] }, 1, 0] } },
            waitingForPayment: { $sum: { $cond: [{ $in: ["$status", [ReferralStatus.WON, ReferralStatus.PART_PAID]] }, 1, 0] } },
            paid: { $sum: { $cond: [{ $eq: ["$status", ReferralStatus.PAID] }, 1, 0] } },
            closed: { $sum: { $cond: [{ $in: ["$status", [ReferralStatus.LOST, ReferralStatus.NOT_ELIGIBLE, ReferralStatus.REVERSED]] }, 1, 0] } },
          },
        },
      ]),
    ]);

    return {
      referrals,
      totalReferralCount,
      statusCounts: {
        all: groupedStatusCounts[0]?.all || 0,
        needsReview: groupedStatusCounts[0]?.needsReview || 0,
        inProgress: groupedStatusCounts[0]?.inProgress || 0,
        waitingForPayment: groupedStatusCounts[0]?.waitingForPayment || 0,
        paid: groupedStatusCounts[0]?.paid || 0,
        closed: groupedStatusCounts[0]?.closed || 0,
      },
    };
  }

  // Lists a page of agents and referrers with their referral totals and won referral totals.
  async listAgentsAndReferrers(filters: AdminAgentAndReferrerRepositoryFilters, skip: number, limit: number) {
    return User.aggregate([
      { $match: this.agentAndReferrerQuery(filters) },
      {
        $lookup: {
          from: "referrals",
          let: { dashboardReferrerId: "$_id" },
          pipeline: [
            { $match: { $expr: { $eq: ["$referrerId", "$$dashboardReferrerId"] } } },
            { $group: { _id: null, referralCount: { $sum: 1 }, wonReferralCount: { $sum: { $cond: [{ $in: ["$status", [ReferralStatus.WON, ReferralStatus.PART_PAID, ReferralStatus.PAID]] }, 1, 0] } } } },
          ],
          as: "referralTotals",
        },
      },
      {
        $project: {
          _id: 1,
          name: 1,
          organization: 1,
          phoneNumber: 1,
          email: 1,
          referralCode: 1,
          registrationType: 1,
          referrerCategory: 1,
          accountStatus: 1,
          agentApprovalStatus: 1,
          createdAt: 1,
          referralCount: { $ifNull: [{ $arrayElemAt: ["$referralTotals.referralCount", 0] }, 0] },
          wonReferralCount: { $ifNull: [{ $arrayElemAt: ["$referralTotals.wonReferralCount", 0] }, 0] },
        },
      },
      { $sort: { createdAt: -1, _id: 1 } },
      { $skip: skip },
      { $limit: limit },
    ]);
  }

  // Counts all matching agents and referrers, including when a status tab is selected.
  async countAgentsAndReferrers(filters: AdminAgentAndReferrerRepositoryFilters) {
    return User.countDocuments(this.agentAndReferrerQuery(filters));
  }

  // Counts status tab totals using the search and type filters while ignoring the selected status tab.
  async getAgentAndReferrerStatusCounts(filters: AdminAgentAndReferrerRepositoryFilters) {
    const baseFilter = { ...filters, status: undefined };
    const baseQuery = this.agentAndReferrerQuery(baseFilter);
    const [all, toApprove, active, suspended, rejected] = await Promise.all([
      User.countDocuments(baseQuery),
      User.countDocuments({ ...baseQuery, agentApprovalStatus: AgentApprovalStatus.PENDING }),
      User.countDocuments({
        ...baseQuery,
        accountStatus: AccountStatus.ACTIVE,
        $or: [{ agentApprovalStatus: AgentApprovalStatus.APPROVED }, { referrerCategory: ReferrerCategory.STAFF }],
      }),
      User.countDocuments({ ...baseQuery, $or: [{ accountStatus: AccountStatus.SUSPENDED }, { agentApprovalStatus: AgentApprovalStatus.SUSPENDED }] }),
      User.countDocuments({ ...baseQuery, agentApprovalStatus: AgentApprovalStatus.REJECTED }),
    ]);
    return { all, toApprove, active, suspended, rejected };
  }

  // Lists company records used to populate the overview company selector.
  async listDashboardCompanies() {
    return Company.find({}).select("name slug isActive acceptsReferrals").sort({ name: 1 }).lean();
  }

  // Lists open withdrawal requests, optionally limited to withdrawals allocated to one company.
  async listRequestedWithdrawals(companyId?: string) {
    const companyFilter = companyId ? { earningBreakdown: { $elemMatch: { companyId } } } : {};
    return Withdrawal.find({ status: WithdrawalStatus.REQUESTED, ...companyFilter }).select("amountKobo earningBreakdown").lean();
  }

  // Lists approved withdrawals awaiting payout, optionally limited to one company allocation.
  async listApprovedWithdrawals(companyId?: string) {
    const companyFilter = companyId ? { earningBreakdown: { $elemMatch: { companyId } } } : {};
    return Withdrawal.find({ status: WithdrawalStatus.APPROVED, ...companyFilter }).select("amountKobo earningBreakdown").lean();
  }

  // Counts referrals in the won stage that are waiting for finance to record a client payment.
  async countReferralsWaitingForClientPayment(filters: AdminDashboardRepositoryFilters) {
    return Referral.countDocuments({ ...this.referralPeriodFilter(filters), status: { $in: [ReferralStatus.WON, ReferralStatus.PART_PAID] } });
  }

  // Counts flagged referrals submitted during the selected company and date period.
  async countFlaggedReferralsToCheck(filters: AdminDashboardRepositoryFilters) {
    return Referral.countDocuments({ ...this.referralPeriodFilter(filters), eligibility: ReferralEligibility.FLAGGED });
  }

  // Lists the first pending agent or referrer approvals for the dashboard alert preview.
  async listPendingPeopleToApprove(limit: number) {
    return User.find({ registrationType: { $exists: true }, agentApprovalStatus: AgentApprovalStatus.PENDING }).select("name").sort({ createdAt: 1 }).limit(limit).lean();
  }

  // Counts all pending agent and referrer approvals for the dashboard alert total.
  async countPendingPeopleToApprove() {
    return User.countDocuments({ registrationType: { $exists: true }, agentApprovalStatus: AgentApprovalStatus.PENDING });
  }

  // Counts referrals created during the selected company and date period.
  async countReferralsSent(filters: AdminDashboardRepositoryFilters) {
    return Referral.countDocuments(this.referralPeriodFilter(filters));
  }

  // Counts referrals in won or paid stages during the selected company and date period.
  async countReferralsWon(filters: AdminDashboardRepositoryFilters) {
    return Referral.countDocuments({ ...this.referralPeriodFilter(filters), status: { $in: [ReferralStatus.WON, ReferralStatus.PART_PAID, ReferralStatus.PAID] } });
  }

  // Lists unique referrer IDs for referrals created during the selected dashboard period.
  async listUniqueReferralSenderIds(filters: AdminDashboardRepositoryFilters) {
    return Referral.distinct("referrerId", this.referralPeriodFilter(filters));
  }

  // Lists confirmed invoice ledger entries paid during the selected period and optional company filter.
  async listConfirmedReferralPayments(filters: AdminDashboardRepositoryFilters) {
    return Earning.find({
      eventType: LedgerEventType.PAYMENT_CONFIRMED,
      ...(filters.companyId ? { companyId: filters.companyId } : {}),
      paidAt: { $gte: filters.startDate, $lte: filters.endDate },
    }).select("amountKobo invoiceAmountKobo").lean();
  }

  // Lists completed withdrawals paid during the selected period, optionally scoped to company allocation.
  async listPaidWithdrawals(filters: AdminDashboardRepositoryFilters) {
    const companyFilter = filters.companyId ? { earningBreakdown: { $elemMatch: { companyId: filters.companyId } } } : {};
    return Withdrawal.find({
      status: WithdrawalStatus.PAID,
      ...companyFilter,
      paidAt: { $gte: filters.startDate, $lte: filters.endDate },
    }).select("amountKobo earningBreakdown").lean();
  }

  // Lists append-only ledger events needed to rebuild the currently available commission balance.
  async listCommissionBalanceLedgerEvents() {
    return Earning.find({
      eventType: { $in: [LedgerEventType.RELEASED, LedgerEventType.REVERSED, LedgerEventType.WITHDRAWAL_RESERVED, LedgerEventType.WITHDRAWAL_RETURNED] },
    }).select("eventType amountKobo bucket companyId earningBreakdown").lean();
  }

  // Groups confirmed commission amounts by payment year and month for the dashboard commission chart.
  async getMonthlyCommissionTotals(filters: AdminDashboardRepositoryFilters) {
    return Earning.aggregate([
      { $match: this.confirmedPaymentFilter(filters) },
      { $group: { _id: { year: { $year: "$paidAt" }, month: { $month: "$paidAt" } }, commissionEarnedKobo: { $sum: "$amountKobo" } } },
      { $sort: { "_id.year": 1, "_id.month": 1 } },
    ]);
  }

  // Groups confirmed invoice revenue and paid invoice counts by company for the dashboard company chart.
  async getReferralRevenueTotalsByCompany(filters: AdminDashboardRepositoryFilters) {
    return Earning.aggregate([
      { $match: this.confirmedPaymentFilter(filters) },
      { $group: { _id: "$companyId", revenueKobo: { $sum: "$invoiceAmountKobo" }, paidInvoiceCount: { $sum: 1 } } },
    ]);
  }

  // Lists company labels for chart rows, including only the selected company when a company filter is active.
  async listCompaniesForRevenueChart(companyId?: string) {
    return Company.find(companyId ? { _id: companyId } : {}).select("name slug").sort({ name: 1 }).lean();
  }

  // Lists a single page of populated recent referral activity for the dashboard table.
  async listRecentReferralActivity(filters: AdminDashboardRepositoryFilters, skip: number, limit: number) {
    return Referral.find(this.referralPeriodFilter(filters))
      .populate("companyId", "name")
      .populate("referrerId", "name")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();
  }

  // Counts all matching recent activity records so pagination metadata reflects the full result set.
  async countRecentReferralActivity(filters: AdminDashboardRepositoryFilters) {
    return Referral.countDocuments(this.referralPeriodFilter(filters));
  }

  // Builds the database filter shared by referral date and company queries.
  private referralPeriodFilter(filters: AdminDashboardRepositoryFilters) {
    return {
      ...(filters.companyId ? { companyId: filters.companyId } : {}),
      createdAt: { $gte: filters.startDate, $lte: filters.endDate },
    };
  }

  // Builds the database filter shared by confirmed payment aggregate queries.
  private confirmedPaymentFilter(filters: AdminDashboardRepositoryFilters) {
    return {
      eventType: LedgerEventType.PAYMENT_CONFIRMED,
      ...(filters.companyId ? { companyId: filters.companyId } : {}),
      paidAt: { $gte: filters.startDate, $lte: filters.endDate },
    };
  }

  // Builds the MongoDB query for searchable agent and referrer records and their selected tabs.
  private agentAndReferrerQuery(filters: AdminAgentAndReferrerRepositoryFilters) {
    const typeFilter = filters.type === "AGENT"
      ? { registrationType: RegistrationType.AGENT }
      : filters.type === "PUBLIC_REFERRER"
        ? { registrationType: RegistrationType.REFERRER, referrerCategory: ReferrerCategory.PUBLIC }
        : filters.type === "STAFF"
          ? { referrerCategory: ReferrerCategory.STAFF }
          : { $or: [{ registrationType: { $exists: true } }, { referrerCategory: ReferrerCategory.STAFF }] };

    const statusFilter = filters.status === "TO_APPROVE"
      ? { agentApprovalStatus: AgentApprovalStatus.PENDING }
      : filters.status === "ACTIVE"
        ? { accountStatus: AccountStatus.ACTIVE, $or: [{ agentApprovalStatus: AgentApprovalStatus.APPROVED }, { referrerCategory: ReferrerCategory.STAFF }] }
        : filters.status === "SUSPENDED"
          ? { $or: [{ accountStatus: AccountStatus.SUSPENDED }, { agentApprovalStatus: AgentApprovalStatus.SUSPENDED }] }
          : filters.status === "REJECTED"
            ? { agentApprovalStatus: AgentApprovalStatus.REJECTED }
            : {};

    const searchFilter = filters.search
      ? { $or: [
          { name: { $regex: filters.search, $options: "i" } },
          { phoneNumber: { $regex: filters.search, $options: "i" } },
          { email: { $regex: filters.search, $options: "i" } },
          { referralCode: { $regex: filters.search, $options: "i" } },
        ] }
      : {};

    return { $and: [typeFilter, statusFilter, searchFilter] };
  }

  // Maps a dashboard referrals tab to the corresponding referral status and eligibility database filter.
  private adminReferralStatusFilter(status?: AdminReferralDashboardTab) {
    if (status === "NEEDS_REVIEW") return {
      eligibility: ReferralEligibility.FLAGGED,
      status: { $in: [ReferralStatus.SUBMITTED, ReferralStatus.CHECKED, ReferralStatus.IN_PROGRESS, ReferralStatus.CONTACTED, ReferralStatus.INSPECTION_BOOKED, ReferralStatus.QUOTE_SENT] },
    };
    if (status === "IN_PROGRESS") return {
      status: { $in: [ReferralStatus.SUBMITTED, ReferralStatus.CHECKED, ReferralStatus.IN_PROGRESS, ReferralStatus.CONTACTED, ReferralStatus.INSPECTION_BOOKED, ReferralStatus.QUOTE_SENT] },
      eligibility: { $ne: ReferralEligibility.FLAGGED },
    };
    if (status === "WAITING_FOR_PAYMENT") return { status: { $in: [ReferralStatus.WON, ReferralStatus.PART_PAID] } };
    if (status === "PAID") return { status: ReferralStatus.PAID };
    if (status === "CLOSED") return { status: { $in: [ReferralStatus.LOST, ReferralStatus.NOT_ELIGIBLE, ReferralStatus.REVERSED] } };
    return {};
  }

}
