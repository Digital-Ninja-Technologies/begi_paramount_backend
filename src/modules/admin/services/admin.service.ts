import { PageOptions, pageResult } from "../../../common/utils/pagination";
import { LedgerBucket, LedgerEventType } from "../../earnings/models/earning.model";
import { AdminDashboardRepository, AdminDashboardRepositoryFilters } from "../repository/admin.repository";

// Defines company and date filters shared by all dashboard service methods.
export interface AdminDashboardFilters extends AdminDashboardRepositoryFilters {}

// Defines the extra pagination options required by the recent referral activity API.
export interface AdminDashboardRecentReferralsFilters extends AdminDashboardFilters {
  pageOptions: PageOptions;
}

// Coordinates dashboard business calculations and response shaping through the admin repository.
export class AdminDashboardService {

  // Returns dashboard alert counts and KPI card values for the selected company and reporting period.
  async getAdminDashboardOverview(filters: AdminDashboardFilters) {
    // Reads the dashboard data through repository methods without issuing database queries in the service.
    const [companies, withdrawalsToReview, approvedWithdrawalsToPay, referralsWaitingForClientPayment, flaggedReferralsToCheck, peopleToApprove, peopleToApproveCount, referralsSentCount, referralsWonCount, uniqueReferrerIds, confirmedPayments, paidWithdrawals, commissionLedgerEvents] = await Promise.all([
      this.repository.listDashboardCompanies(),
      this.repository.listRequestedWithdrawals(filters.companyId),
      this.repository.listApprovedWithdrawals(filters.companyId),
      this.repository.countReferralsWaitingForClientPayment(filters),
      this.repository.countFlaggedReferralsToCheck(filters),
      this.repository.listPendingPeopleToApprove(5),
      this.repository.countPendingPeopleToApprove(),
      this.repository.countReferralsSent(filters),
      this.repository.countReferralsWon(filters),
      this.repository.listUniqueReferralSenderIds(filters),
      this.repository.listConfirmedReferralPayments(filters),
      this.repository.listPaidWithdrawals(filters),
      this.repository.listCommissionBalanceLedgerEvents(),
    ]);

    // Sums confirmed invoice amounts to report referral revenue using integer kobo as the source value.
    const referralRevenueKobo = confirmedPayments.reduce((sum, payment) => sum + (payment.invoiceAmountKobo || 0), 0);

    // Rebuilds currently available commission from ledger events, applying selected-company allocations when needed.
    const commissionOwedNowKobo = commissionLedgerEvents.reduce((total, earning: any) => {
      // Sums only the selected company portion of a withdrawal allocation when filtering a company.
      const companyAllocatedAmountKobo = filters.companyId
        ? (earning.earningBreakdown || []).filter((allocation: any) => String(allocation.companyId) === filters.companyId).reduce((sum: number, allocation: any) => sum + allocation.amountKobo, 0)
        : earning.amountKobo;

      // Ignores direct company ledger records belonging to another selected company.
      if (filters.companyId && earning.companyId && String(earning.companyId) !== filters.companyId) return total;

      // Ignores withdrawal ledger records without an allocation for the selected company.
      if (filters.companyId && !earning.companyId && companyAllocatedAmountKobo === 0) return total;

      // Adds released earnings and returned withdrawal reservations to available commission.
      if (earning.eventType === LedgerEventType.RELEASED || earning.eventType === LedgerEventType.WITHDRAWAL_RETURNED) return total + companyAllocatedAmountKobo;

      // Removes available reversals and reserved withdrawals from commission currently owed.
      if (earning.eventType === LedgerEventType.REVERSED && earning.bucket === LedgerBucket.AVAILABLE) return total - companyAllocatedAmountKobo;
      if (earning.eventType === LedgerEventType.WITHDRAWAL_RESERVED) return total - companyAllocatedAmountKobo;
      return total;
    }, 0);

    // Calculates the referral win percentage while avoiding division by zero for an empty period.
    const referralWinPercentage = referralsSentCount === 0 ? 0 : Math.round((referralsWonCount / referralsSentCount) * 100);

    // Sums a withdrawal amount by company using allocations already returned by the repository.
    const getWithdrawalAmountKobo = (withdrawal: any) => filters.companyId
      ? withdrawal.earningBreakdown.filter((allocation: any) => String(allocation.companyId) === filters.companyId).reduce((sum: number, allocation: any) => sum + allocation.amountKobo, 0)
      : withdrawal.amountKobo;

    // Returns the overview-specific alerts and metrics shown at the top of the dashboard.
    return {
      filters: {
        companyId: filters.companyId || null,
        startDate: filters.startDate,
        endDate: filters.endDate,
        companies: companies.map(company => ({ companyId: String(company._id), companyName: company.name, companySlug: company.slug, isActive: company.isActive, acceptsReferrals: company.acceptsReferrals })),
      },
      dashboardAlerts: {
        withdrawalsToReview: {
          count: withdrawalsToReview.length,
          amountKobo: withdrawalsToReview.reduce((sum, withdrawal) => sum + getWithdrawalAmountKobo(withdrawal), 0),
          amountNaira: withdrawalsToReview.reduce((sum, withdrawal) => sum + getWithdrawalAmountKobo(withdrawal), 0) / 100,
        },
        approvedWithdrawalsToPay: {
          count: approvedWithdrawalsToPay.length,
          amountKobo: approvedWithdrawalsToPay.reduce((sum, withdrawal) => sum + getWithdrawalAmountKobo(withdrawal), 0),
          amountNaira: approvedWithdrawalsToPay.reduce((sum, withdrawal) => sum + getWithdrawalAmountKobo(withdrawal), 0) / 100,
        },
        referralsWaitingForClientPayment: { count: referralsWaitingForClientPayment },
        flaggedReferralsToCheck: { count: flaggedReferralsToCheck },
        newPeopleToApprove: { count: peopleToApproveCount, people: peopleToApprove.map(person => ({ fullName: person.name })) },
      },
      dashboardMetrics: {
        revenueFromReferrals: { amountKobo: referralRevenueKobo, amountNaira: referralRevenueKobo / 100, confirmedClientPaymentCount: confirmedPayments.length },
        referralsSent: { count: referralsSentCount, uniqueReferrerCount: uniqueReferrerIds.length },
        referralsWon: { count: referralsWonCount, totalReferralCount: referralsSentCount, percentage: referralWinPercentage },
        commissionOwedNow: { amountKobo: commissionOwedNowKobo, amountNaira: commissionOwedNowKobo / 100 },
        commissionPaidOut: {
          amountKobo: paidWithdrawals.reduce((sum, withdrawal) => sum + getWithdrawalAmountKobo(withdrawal), 0),
          amountNaira: paidWithdrawals.reduce((sum, withdrawal) => sum + getWithdrawalAmountKobo(withdrawal), 0) / 100,
        },
      },
    };
  }

  // Returns monthly commission totals and company revenue totals for the dashboard analytics section.
  async getAdminDashboardAnalytics(filters: AdminDashboardFilters) {
    // Loads companies and both chart aggregates through dedicated repository methods.
    const [companies, monthlyCommissionTotals, companyRevenueTotals] = await Promise.all([
      this.repository.listCompaniesForRevenueChart(filters.companyId),
      this.repository.getMonthlyCommissionTotals(filters),
      this.repository.getReferralRevenueTotalsByCompany(filters),
    ]);

    // Converts aggregate month identifiers into stable fields and readable short month labels.
    const commissionEarnedEachMonth = monthlyCommissionTotals.map((row: any) => ({
      year: row._id.year,
      month: row._id.month,
      monthLabel: new Date(Date.UTC(row._id.year, row._id.month - 1, 1)).toLocaleString("en-NG", { month: "short", timeZone: "UTC" }),
      commissionEarnedKobo: row.commissionEarnedKobo,
      commissionEarnedNaira: row.commissionEarnedKobo / 100,
    }));

    // Indexes aggregate rows by company ID to create a stable chart response for each selected company.
    const companyRevenueById = new Map(companyRevenueTotals.map((row: any) => [String(row._id), row]));

    // Builds sorted company chart rows, including selected companies with no revenue in the period.
    const revenueByCompany = companies.map(company => {
      const totals: any = companyRevenueById.get(String(company._id));
      const revenueKobo = totals?.revenueKobo || 0;
      return { companyId: String(company._id), companyName: company.name, companySlug: company.slug, revenueKobo, revenueNaira: revenueKobo / 100, paidInvoiceCount: totals?.paidInvoiceCount || 0 };
    }).sort((first, second) => second.revenueKobo - first.revenueKobo);

    // Returns only the chart data and filter values needed by the analytics dashboard section.
    return {
      filters: { companyId: filters.companyId || null, startDate: filters.startDate, endDate: filters.endDate },
      commissionEarnedEachMonth,
      revenueByCompany,
    };
  }

  // Returns paginated recent referral activity for the dashboard referral activity table.
  async getAdminDashboardRecentReferrals(filters: AdminDashboardRecentReferralsFilters) {
    // Loads the requested referral page and total matching row count through repository methods.
    const [referrals, totalReferralCount] = await Promise.all([
      this.repository.listRecentReferralActivity(filters, filters.pageOptions.skip, filters.pageOptions.limit),
      this.repository.countRecentReferralActivity(filters),
    ]);

    // Maps persisted referral fields into clear dashboard activity table names.
    const referralActivityItems = referrals.map((referral: any) => ({
      referralId: String(referral._id),
      clientName: referral.clientName,
      referralCode: referral.referralCode,
      companyId: String(referral.companyId?._id || referral.companyId),
      companyName: referral.companyId?.name || "Unknown company",
      serviceInterest: referral.serviceInterest,
      referrerId: String(referral.referrerId?._id || referral.referrerId),
      referrerName: referral.referrerId?.name || "Unknown referrer",
      referralStatus: referral.status,
      eligibilityStatus: referral.eligibility,
      submittedAt: referral.createdAt,
    }));

    // Returns activity table rows with standard pagination metadata.
    return pageResult(referralActivityItems, totalReferralCount, filters.pageOptions);
  }

  // Provides the repository used by this service for all database interaction.
  private repository = new AdminDashboardRepository();

}
