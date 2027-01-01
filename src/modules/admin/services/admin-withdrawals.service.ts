import { BadRequestError } from "../../../common/errors/BadRequestError";
import { PageOptions, escapeRegex, pageResult } from "../../../common/utils/pagination";
import { WithdrawalStatus } from "../../withdrawals/models/withdrawal.model";
import { AdminDashboardRepository, AdminWithdrawalRepositoryFilters } from "../repository/admin.repository";

// Defines the validated search, status tab, and pagination inputs for dashboard withdrawals.
export interface AdminWithdrawalsListFilters {
  search?: string;
  status?: WithdrawalStatus;
  pageOptions: PageOptions;
}

// Handles the dashboard withdrawals section while delegating all database access to the admin repository.
export class AdminWithdrawalsService {

  // Returns searchable and status-filtered withdrawal cards, status tab totals, and pagination metadata.
  async getAdminWithdrawals(filters: AdminWithdrawalsListFilters) {
    // Trims and escapes search text so the repository treats user input as literal text.
    const search = filters.search?.trim() ? escapeRegex(filters.search.trim()) : undefined;

    // Builds repository filters from the selected search term and withdrawal status tab.
    const repositoryFilters: AdminWithdrawalRepositoryFilters = { search, status: filters.status };

    // Loads the requested page and status tab totals through database methods in the admin repository.
    const result = await this.repository.getAdminWithdrawalListData(
      repositoryFilters,
      filters.pageOptions.skip,
      filters.pageOptions.limit,
    );

    // Maps persisted withdrawal and payout allocation fields to clear names for the dashboard frontend.
    const withdrawalItems = result.withdrawals.map((withdrawal: any) => ({
      withdrawalId: String(withdrawal._id),
      referrerId: String(withdrawal.referrerId?._id || withdrawal.referrerId),
      referrerName: withdrawal.referrerId?.name || "Unknown referrer",
      referrerEmail: withdrawal.referrerId?.email || null,
      amountKobo: withdrawal.amountKobo,
      amountNaira: withdrawal.amountKobo / 100,
      withdrawalStatus: withdrawal.status,
      withdrawalStatusLabel: this.getWithdrawalStatusLabel(withdrawal.status),
      requestedAt: withdrawal.requestedAt,
      reviewedAt: withdrawal.reviewedAt || null,
      paidAt: withdrawal.paidAt || null,
      payoutBankName: withdrawal.payoutAccount.bankName,
      payoutAccountName: withdrawal.payoutAccount.accountName,
      maskedPayoutAccountNumber: withdrawal.payoutAccount.maskedAccountNumber,
      paymentReference: withdrawal.paymentReference || null,
      rejectionReason: withdrawal.rejectionReason || null,
      payoutAllocations: (withdrawal.earningBreakdown || []).map((allocation: any) => ({
        companyId: allocation.companyId?._id ? String(allocation.companyId._id) : allocation.companyId ? String(allocation.companyId) : null,
        companyName: allocation.companyId?.name || "Unknown company",
        allocatedAmountKobo: allocation.amountKobo,
        allocatedAmountNaira: allocation.amountKobo / 100,
        referralId: allocation.referralId ? String(allocation.referralId) : null,
        invoiceReference: allocation.invoiceReference || null,
      })),
    }));

    // Returns selected filters, all tab counts, mapped withdrawal cards, and standard pagination metadata.
    return {
      filters: { searchTerm: filters.search?.trim() || null, status: filters.status || "ALL" },
      statusCounts: result.statusCounts,
      ...pageResult(withdrawalItems, result.totalWithdrawalCount, filters.pageOptions),
    };
  }

  // Validates the status tab string before the controller passes it into this service.
  validateAdminWithdrawalStatus(status?: string): WithdrawalStatus | undefined {
    // Lists the persisted withdrawal statuses supported by the dashboard tabs.
    const validStatuses = [WithdrawalStatus.REQUESTED, WithdrawalStatus.APPROVED, WithdrawalStatus.PAID, WithdrawalStatus.REJECTED];

    // Rejects status values that do not match a supported dashboard tab.
    if (status && status !== "ALL" && !validStatuses.includes(status as WithdrawalStatus)) {
      throw new BadRequestError("Invalid withdrawal status filter");
    }

    // Omits ALL so the repository can return withdrawals from every status.
    return status && status !== "ALL" ? status as WithdrawalStatus : undefined;
  }

  // Converts persisted withdrawal statuses into the labels shown by the dashboard status tabs and cards.
  private getWithdrawalStatusLabel(status: WithdrawalStatus): string {
    // Maps each stored lifecycle status to the dashboard's plain language label.
    const statusLabels: Record<WithdrawalStatus, string> = {
      [WithdrawalStatus.REQUESTED]: "Waiting for review",
      [WithdrawalStatus.APPROVED]: "Waiting to pay",
      [WithdrawalStatus.PAID]: "Paid",
      [WithdrawalStatus.REJECTED]: "Rejected",
    };

    // Returns the label associated with the stored status value.
    return statusLabels[status];
  }

  // Provides this service with the repository responsible for all database interaction.
  private repository = new AdminDashboardRepository();

}
