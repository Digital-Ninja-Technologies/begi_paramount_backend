import { BadRequestError } from "../../../common/errors/BadRequestError";
import { PageOptions, escapeRegex, pageResult } from "../../../common/utils/pagination";
import { AccountStatus, AgentApprovalStatus, ReferrerCategory, RegistrationType } from "../../auth/models/auth.model";
import { AdminAgentAndReferrerRepositoryFilters, AdminDashboardRepository } from "../repository/admin.repository";

// Defines the supported person type filters from the agents and referrers dashboard selector.
export type AdminAgentAndReferrerTypeFilter = "AGENT" | "PUBLIC_REFERRER" | "STAFF";

// Defines the supported status tab filters from the agents and referrers dashboard.
export type AdminAgentAndReferrerStatusFilter = "TO_APPROVE" | "ACTIVE" | "SUSPENDED" | "REJECTED";

// Defines the validated search, type, status, and pagination inputs for the admin people list.
export interface AdminAgentAndReferrerListFilters {
  search?: string;
  type?: AdminAgentAndReferrerTypeFilter;
  status?: AdminAgentAndReferrerStatusFilter;
  pageOptions: PageOptions;
}

// Handles agents and referrers table behavior while delegating every database operation to the admin repository.
export class AdminAgentAndReferrerService {

  // Returns searchable, filtered, paginated agent and referrer rows with referral counts and status tab totals.
  async getAdminAgentAndReferrer(filters: AdminAgentAndReferrerListFilters) {
    // Trims and escapes search text so user input is treated as literal text in the repository's regex query.
    const search = filters.search?.trim() ? escapeRegex(filters.search.trim()) : undefined;

    // Builds repository filters from the selected search term, person type, and status tab.
    const repositoryFilters: AdminAgentAndReferrerRepositoryFilters = {
      search,
      type: filters.type,
      status: filters.status,
    };

    // Loads the requested page, full filtered count, and status tab counts concurrently.
    const [people, totalPeople, statusCounts] = await Promise.all([
      this.repository.listAgentsAndReferrers(repositoryFilters, filters.pageOptions.skip, filters.pageOptions.limit),
      this.repository.countAgentsAndReferrers(repositoryFilters),
      this.repository.getAgentAndReferrerStatusCounts({ ...repositoryFilters, status: undefined }),
    ]);

    // Maps database person fields to descriptive frontend fields and readable table labels.
    const agentAndReferrerItems = people.map((person: any) => {
      const personType = this.getPersonType(person.registrationType, person.referrerCategory);
      const personStatus = this.getPersonStatus(person.accountStatus, person.agentApprovalStatus);
      return {
        personId: String(person._id),
        fullName: person.name,
        organizationName: person.organization || null,
        phoneNumber: person.phoneNumber || null,
        emailAddress: person.email,
        referralCode: person.referralCode || null,
        personType,
        personTypeLabel: this.getPersonTypeLabel(personType),
        registrationType: person.registrationType || null,
        referrerCategory: person.referrerCategory || null,
        referralCount: person.referralCount || 0,
        wonReferralCount: person.wonReferralCount || 0,
        joinedAt: person.createdAt,
        accountStatus: person.accountStatus,
        approvalStatus: person.agentApprovalStatus || null,
        status: personStatus,
        statusLabel: this.getPersonStatusLabel(personStatus),
      };
    });

    // Returns list rows, selected filters, status tab totals, and standard pagination metadata.
    return {
      filters: {
        searchTerm: filters.search?.trim() || null,
        type: filters.type || "ALL",
        status: filters.status || "ALL",
      },
      statusCounts,
      ...pageResult(agentAndReferrerItems, totalPeople, filters.pageOptions),
    };
  }

  // Validates optional type and status filter strings before passing values to the service.
  validateAgentAndReferrerFilters(type?: string, status?: string): { type?: AdminAgentAndReferrerTypeFilter; status?: AdminAgentAndReferrerStatusFilter } {
    // Lists supported person type values accepted by the screenshot's type selector.
    const validTypes: AdminAgentAndReferrerTypeFilter[] = ["AGENT", "PUBLIC_REFERRER", "STAFF"];

    // Lists supported status values accepted by the screenshot's status tabs.
    const validStatuses: AdminAgentAndReferrerStatusFilter[] = ["TO_APPROVE", "ACTIVE", "SUSPENDED", "REJECTED"];

    // Rejects a type filter value that is not supported by the API.
    if (type && type !== "ALL" && !validTypes.includes(type as AdminAgentAndReferrerTypeFilter)) {
      throw new BadRequestError("Invalid agent or referrer type filter");
    }

    // Rejects a status tab value that is not supported by the API.
    if (status && status !== "ALL" && !validStatuses.includes(status as AdminAgentAndReferrerStatusFilter)) {
      throw new BadRequestError("Invalid agent or referrer status filter");
    }

    // Returns normalized filters with ALL represented by an omitted service filter.
    return {
      type: type && type !== "ALL" ? type as AdminAgentAndReferrerTypeFilter : undefined,
      status: status && status !== "ALL" ? status as AdminAgentAndReferrerStatusFilter : undefined,
    };
  }

  // Converts the stored registration and category values into the selector's three person type labels.
  private getPersonType(registrationType: RegistrationType, referrerCategory?: ReferrerCategory) {
    if (referrerCategory === ReferrerCategory.STAFF) return "STAFF" as const;
    if (registrationType === RegistrationType.AGENT || referrerCategory === ReferrerCategory.AGENT) return "AGENT" as const;
    return "PUBLIC_REFERRER" as const;
  }

  // Converts account and approval fields into one stable status value for the table and status filter.
  private getPersonStatus(accountStatus: AccountStatus, approvalStatus?: AgentApprovalStatus) {
    if (approvalStatus === AgentApprovalStatus.PENDING) return "TO_APPROVE" as const;
    if (approvalStatus === AgentApprovalStatus.REJECTED) return "REJECTED" as const;
    if (accountStatus === AccountStatus.SUSPENDED || approvalStatus === AgentApprovalStatus.SUSPENDED) return "SUSPENDED" as const;
    return "ACTIVE" as const;
  }

  // Converts the stable person type value into the display text shown by the dashboard.
  private getPersonTypeLabel(personType: "AGENT" | "PUBLIC_REFERRER" | "STAFF") {
    if (personType === "AGENT") return "Agent";
    if (personType === "STAFF") return "Staff";
    return "Public referrer";
  }

  // Converts the stable status value into the display text shown by the dashboard.
  private getPersonStatusLabel(status: "TO_APPROVE" | "ACTIVE" | "SUSPENDED" | "REJECTED") {
    if (status === "TO_APPROVE") return "Waiting for approval";
    if (status === "SUSPENDED") return "Suspended";
    if (status === "REJECTED") return "Rejected";
    return "Active";
  }

  // Provides the repository used by this service for all database interaction.
  private repository = new AdminDashboardRepository();

}
