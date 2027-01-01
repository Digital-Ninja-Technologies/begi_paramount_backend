import { z } from "zod";
import { bearer, registry, standardResponses } from "../../core/openapi/registry";

// Documents the company selector and selected date range shared by all dashboard data responses.
const AdminDashboardFiltersResponseSchema = z.object({
  companyId: z.string().nullable(),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
});

// Documents alert queues and KPI card values returned by GET /admin/overview.
const AdminDashboardOverviewResponseSchema = z.object({
  filters: AdminDashboardFiltersResponseSchema.extend({
    companies: z.array(z.object({ companyId: z.string(), companyName: z.string(), companySlug: z.string(), isActive: z.boolean(), acceptsReferrals: z.boolean() })),
  }),
  dashboardAlerts: z.object({
    withdrawalsToReview: z.object({ count: z.number(), amountKobo: z.number(), amountNaira: z.number() }),
    approvedWithdrawalsToPay: z.object({ count: z.number(), amountKobo: z.number(), amountNaira: z.number() }),
    referralsWaitingForClientPayment: z.object({ count: z.number() }),
    flaggedReferralsToCheck: z.object({ count: z.number() }),
    newPeopleToApprove: z.object({ count: z.number(), people: z.array(z.object({ fullName: z.string() })) }),
  }),
  dashboardMetrics: z.object({
    revenueFromReferrals: z.object({ amountKobo: z.number(), amountNaira: z.number(), confirmedClientPaymentCount: z.number() }),
    referralsSent: z.object({ count: z.number(), uniqueReferrerCount: z.number() }),
    referralsWon: z.object({ count: z.number(), totalReferralCount: z.number(), percentage: z.number() }),
    commissionOwedNow: z.object({ amountKobo: z.number(), amountNaira: z.number() }),
    commissionPaidOut: z.object({ amountKobo: z.number(), amountNaira: z.number() }),
  }),
});

// Documents monthly commission and company revenue chart values returned by GET /admin/analytics.
const AdminDashboardAnalyticsResponseSchema = z.object({
  filters: AdminDashboardFiltersResponseSchema,
  commissionEarnedEachMonth: z.array(z.object({ year: z.number(), month: z.number(), monthLabel: z.string(), commissionEarnedKobo: z.number(), commissionEarnedNaira: z.number() })),
  revenueByCompany: z.array(z.object({ companyId: z.string(), companyName: z.string(), companySlug: z.string(), revenueKobo: z.number(), revenueNaira: z.number(), paidInvoiceCount: z.number() })),
});

// Documents one recent referral activity row, including the display names needed by the activity table.
const AdminDashboardRecentReferralSchema = z.object({
  referralId: z.string(),
  clientName: z.string(),
  referralCode: z.string(),
  companyId: z.string(),
  companyName: z.string(),
  serviceInterest: z.string(),
  referrerId: z.string(),
  referrerName: z.string(),
  referralStatus: z.string(),
  eligibilityStatus: z.string(),
  submittedAt: z.string().datetime(),
});

// Documents latest referral activity items and pagination metadata returned by GET /admin/referrals/recent.
const AdminDashboardRecentReferralsResponseSchema = z.object({
  items: z.array(AdminDashboardRecentReferralSchema),
  pagination: z.object({ page: z.number(), limit: z.number(), total: z.number(), totalPages: z.number(), hasNextPage: z.boolean(), hasPreviousPage: z.boolean() }),
});

// Documents each agent and referrer row returned by the people administration table.
const AdminAgentAndReferrerItemSchema = z.object({
  personId: z.string(),
  fullName: z.string(),
  organizationName: z.string().nullable(),
  phoneNumber: z.string().nullable(),
  emailAddress: z.string(),
  referralCode: z.string().nullable(),
  personType: z.enum(["AGENT", "PUBLIC_REFERRER", "STAFF"]),
  personTypeLabel: z.string(),
  registrationType: z.string().nullable(),
  referrerCategory: z.string().nullable(),
  referralCount: z.number(),
  wonReferralCount: z.number(),
  joinedAt: z.string().datetime(),
  accountStatus: z.string(),
  approvalStatus: z.string().nullable(),
  status: z.enum(["TO_APPROVE", "ACTIVE", "SUSPENDED", "REJECTED"]),
  statusLabel: z.string(),
});

// Documents filtered agent and referrer rows, tab totals, and pagination metadata.
const AdminAgentAndReferrerResponseSchema = z.object({
  filters: z.object({ searchTerm: z.string().nullable(), type: z.string(), status: z.string() }),
  statusCounts: z.object({ all: z.number(), toApprove: z.number(), active: z.number(), suspended: z.number(), rejected: z.number() }),
  items: z.array(AdminAgentAndReferrerItemSchema),
  pagination: z.object({ page: z.number(), limit: z.number(), total: z.number(), totalPages: z.number(), hasNextPage: z.boolean(), hasPreviousPage: z.boolean() }),
});

// Documents company and date filters accepted by the overview and analytics endpoints.
const AdminDashboardQuerySchema = z.object({
  companyId: z.string().regex(/^[a-fA-F0-9]{24}$/).optional().openapi({ description: "Company ID; omit it to include all companies." }),
  startDate: z.string().date().optional().openapi({ description: "Inclusive start date in YYYY-MM-DD format; defaults to 90 days before the current date." }),
  endDate: z.string().date().optional().openapi({ description: "Inclusive end date in YYYY-MM-DD format; defaults to the current date." }),
});

// Documents company, date, and pagination filters accepted by the recent referral activity endpoint.
const AdminDashboardRecentReferralsQuerySchema = AdminDashboardQuerySchema.extend({
  page: z.coerce.number().int().positive().optional().openapi({ description: "Page number; defaults to 1." }),
  limit: z.coerce.number().int().positive().max(50).optional().openapi({ description: "Rows per page; defaults to 10 and is capped at 50." }),
});

// Documents search, person type, status tab, and pagination query values for the agents and referrers table.
const AdminAgentAndReferrerQuerySchema = z.object({
  search: z.string().optional().openapi({ description: "Searches full name, phone number, email address, and referral code." }),
  type: z.enum(["ALL", "AGENT", "PUBLIC_REFERRER", "STAFF"]).optional().openapi({ description: "Person type filter; defaults to ALL." }),
  status: z.enum(["ALL", "TO_APPROVE", "ACTIVE", "SUSPENDED", "REJECTED"]).optional().openapi({ description: "Status tab filter; defaults to ALL." }),
  page: z.coerce.number().int().positive().optional().openapi({ description: "Page number; defaults to 1." }),
  limit: z.coerce.number().int().positive().max(100).optional().openapi({ description: "Rows per page; defaults to 20 and is capped at 100." }),
});

// Documents one referral row returned by the super admin referrals table.
const AdminReferralItemSchema = z.object({
  referralId: z.string(),
  clientName: z.string(),
  referralCode: z.string(),
  companyId: z.string(),
  companyName: z.string(),
  serviceInterest: z.string(),
  referrerId: z.string(),
  referrerName: z.string(),
  referralSource: z.string(),
  referralSourceLabel: z.string(),
  estimatedValueKobo: z.number().nullable(),
  estimatedValueNaira: z.number().nullable(),
  submittedAt: z.string().datetime(),
  referralStatus: z.string(),
  eligibilityStatus: z.string(),
  stageCode: z.string(),
  stageLabel: z.string(),
});

// Documents the referrals list, filter values, queue counts, and pagination metadata.
const AdminReferralsResponseSchema = z.object({
  filters: z.object({ searchTerm: z.string().nullable(), companyId: z.string().nullable(), status: z.string() }),
  statusCounts: z.object({ all: z.number(), needsReview: z.number(), inProgress: z.number(), waitingForPayment: z.number(), paid: z.number(), closed: z.number() }),
  items: z.array(AdminReferralItemSchema),
  pagination: z.object({ page: z.number(), limit: z.number(), total: z.number(), totalPages: z.number(), hasNextPage: z.boolean(), hasPreviousPage: z.boolean() }),
});

// Documents search, company, status tab, and pagination query values for the referrals table.
const AdminReferralsQuerySchema = z.object({
  search: z.string().max(200).optional().openapi({ description: "Searches client, referring agent, referral code, and service interest." }),
  companyId: z.string().regex(/^[a-fA-F0-9]{24}$/).optional().openapi({ description: "Filters referrals to a single company." }),
  status: z.enum(["ALL", "NEEDS_REVIEW", "IN_PROGRESS", "WAITING_FOR_PAYMENT", "PAID", "CLOSED"]).optional().openapi({ description: "Status tab filter; defaults to ALL." }),
  page: z.coerce.number().int().positive().optional().openapi({ description: "Page number; defaults to 1." }),
  limit: z.coerce.number().int().positive().max(100).optional().openapi({ description: "Rows per page; defaults to 20 and is capped at 100." }),
});

// Documents search, status tab, and pagination query values for the dashboard withdrawals table.
const AdminWithdrawalsQuerySchema = z.object({
  search: z.string().max(200).optional().openapi({ description: "Searches referrer name, phone, email, bank, account name, masked account number, and payment reference." }),
  status: z.enum(["ALL", "REQUESTED", "APPROVED", "PAID", "REJECTED"]).optional().openapi({ description: "Status tab filter: REQUESTED is To review and APPROVED is To pay; defaults to ALL." }),
  page: z.coerce.number().int().positive().optional().openapi({ description: "Page number; defaults to 1." }),
  limit: z.coerce.number().int().positive().max(100).optional().openapi({ description: "Rows per page; defaults to 20 and is capped at 100." }),
});

// Documents one withdrawal card and each company allocation displayed in the dashboard.
const AdminWithdrawalItemSchema = z.object({
  withdrawalId: z.string(),
  referrerId: z.string(),
  referrerName: z.string(),
  referrerEmail: z.string().nullable(),
  amountKobo: z.number(),
  amountNaira: z.number(),
  withdrawalStatus: z.string(),
  withdrawalStatusLabel: z.string(),
  requestedAt: z.string().datetime(),
  reviewedAt: z.string().datetime().nullable(),
  paidAt: z.string().datetime().nullable(),
  payoutBankName: z.string(),
  payoutAccountName: z.string(),
  maskedPayoutAccountNumber: z.string(),
  paymentReference: z.string().nullable(),
  rejectionReason: z.string().nullable(),
  payoutAllocations: z.array(z.object({
    companyId: z.string().nullable(),
    companyName: z.string(),
    allocatedAmountKobo: z.number(),
    allocatedAmountNaira: z.number(),
    referralId: z.string().nullable(),
    invoiceReference: z.string().nullable(),
  })),
});

// Documents filtered withdrawal rows, status tab totals, and pagination metadata.
const AdminWithdrawalsResponseSchema = z.object({
  filters: z.object({ searchTerm: z.string().nullable(), status: z.string() }),
  statusCounts: z.object({ all: z.number(), toReview: z.number(), toPay: z.number(), paid: z.number(), rejected: z.number() }),
  items: z.array(AdminWithdrawalItemSchema),
  pagination: z.object({ page: z.number(), limit: z.number(), total: z.number(), totalPages: z.number(), hasNextPage: z.boolean(), hasPreviousPage: z.boolean() }),
});

// Registers the overview API for alert queues and top-level referral performance cards.
registry.registerPath({
  method: "get",
  path: "/admin/overview",
  tags: ["Admin Dashboard"],
  summary: "Get admin dashboard overview",
  description: "Returns dashboard alert queues and KPI cards. Requires bearer authentication and Dashboard:READ.",
  request: { query: AdminDashboardQuerySchema },
  security: bearer,
  responses: standardResponses(AdminDashboardOverviewResponseSchema, true),
});

// Registers the agents and referrers API with its explicit search, filter, and pagination contract.
registry.registerPath({
  method: "get",
  path: "/admin/agents-and-referrers",
  tags: ["Admin Agents and Referrers"],
  summary: "Get admin agents and referrers",
  description: "Returns searchable, filterable, paginated agents and referrers with referral counts. Requires bearer authentication and Agent:READ.",
  request: { query: AdminAgentAndReferrerQuerySchema },
  security: bearer,
  responses: standardResponses(AdminAgentAndReferrerResponseSchema, true),
});

// Registers the referrals table API with its search, company, status, and pagination contract.
registry.registerPath({
  method: "get",
  path: "/admin/referrals",
  tags: ["Admin Referrals"],
  summary: "Get admin referrals",
  description: "Returns searchable, company-filtered, paginated referral rows and status tab counts. Requires bearer authentication and Referral:READ.",
  request: { query: AdminReferralsQuerySchema },
  security: bearer,
  responses: standardResponses(AdminReferralsResponseSchema, true),
});

// Registers the dashboard withdrawals API with its status tabs and pagination filters.
registry.registerPath({
  method: "get",
  path: "/admin/withdrawals",
  tags: ["Admin Dashboard"],
  summary: "Get admin dashboard withdrawals",
  description: "Returns searchable, status-filtered, paginated withdrawal cards and status tab counts. Requires bearer authentication and Withdrawal:READ.",
  request: { query: AdminWithdrawalsQuerySchema },
  security: bearer,
  responses: standardResponses(AdminWithdrawalsResponseSchema, true),
});

// Registers the analytics API for monthly commission and company revenue charts.
registry.registerPath({
  method: "get",
  path: "/admin/analytics",
  tags: ["Admin Dashboard"],
  summary: "Get admin dashboard analytics",
  description: "Returns monthly commission totals and referral revenue grouped by company. Requires bearer authentication and Dashboard:READ.",
  request: { query: AdminDashboardQuerySchema },
  security: bearer,
  responses: standardResponses(AdminDashboardAnalyticsResponseSchema, true),
});

// Registers the recent activity API with its separate pagination controls.
registry.registerPath({
  method: "get",
  path: "/admin/referrals/recent",
  tags: ["Admin Dashboard"],
  summary: "Get admin dashboard recent referral activity",
  description: "Returns paginated recent referral activity rows. Requires bearer authentication and Dashboard:READ.",
  request: { query: AdminDashboardRecentReferralsQuerySchema },
  security: bearer,
  responses: standardResponses(AdminDashboardRecentReferralsResponseSchema, true),
});

// Keeps existing admin user listing documentation available while its service implementation is handled separately.
registry.registerPath({ method: "get", path: "/admin/users", tags: ["Admin"], summary: "List users", description: "Requires bearer authentication and User:READ.", security: bearer, responses: standardResponses(undefined, true) });

// Keeps existing manual reminder trigger documentation available for the admin module.
registry.registerPath({ method: "post", path: "/admin/reminders/trigger", tags: ["Admin"], summary: "Trigger contribution reminders", description: "Requires bearer authentication and Notification:MANAGE.", security: bearer, responses: standardResponses(undefined, true) });
