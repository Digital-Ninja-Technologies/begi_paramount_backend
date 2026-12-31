import { z } from "zod";

export const WithdrawalRequestValidator = z.object({ amountNaira: z.number().positive().max(1_000_000_000) }).strict();

export const WithdrawalReviewValidator = z.object({ approved: z.boolean(), reason: z.string().trim().max(2000).optional() }).strict().refine(value => value.approved || Boolean(value.reason), { message: "A reason is required when rejecting a withdrawal", path: ["reason"] });

export const WithdrawalPaidValidator = z.object({ paymentReference: z.string().trim().min(2).max(200) }).strict();
