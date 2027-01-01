import { z } from "zod";

export const WithdrawalRequestValidator = z.object({ amountNaira: z.number().positive().max(1_000_000_000) }).strict();

export const WithdrawalReviewValidator = z.object({ approved: z.boolean(), reason: z.string().trim().max(2000).optional() }).strict().refine(value => value.approved || Boolean(value.reason), { message: "A reason is required when rejecting a withdrawal", path: ["reason"] });

export const PayoutAccountValidator = z.object({
  bankCode: z.string().trim().min(1).max(30),
  bankName: z.string().trim().min(2).max(160),
  accountName: z.string().trim().min(2).max(160),
  accountNumber: z.string().trim().regex(/^\d{10}$/, "Enter a valid 10-digit Nigerian account number"),
}).strict();

export const WithdrawalSettingsValidator = z.object({
  minimumWithdrawalNaira: z.number().int().min(0).max(1_000_000_000),
  holdingPeriodDays: z.number().int().min(0).max(365),
  referralLinkDurationDays: z.number().int().min(1).max(3650),
  payoutAccountChangePauseHours: z.number().int().min(0).max(720).default(48),
}).strict();

export const WithdrawalPaidValidator = z.object({ paymentReference: z.string().trim().min(2).max(200), paidAt: z.string().datetime().optional() }).strict();
