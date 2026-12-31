import { z } from "zod";
import { CommissionFrequency, CommissionType } from "../models/commission-rule.model";

export const CommissionRuleValidator = z.object({
  companyId: z.string().regex(/^[a-f\d]{24}$/i),
  service: z.string().trim().min(2).max(200).optional(),
  type: z.nativeEnum(CommissionType),
  value: z.number().positive().max(100_000_000),
  capPerInvoiceNaira: z.number().positive().optional(),
  capTotalNaira: z.number().positive().optional(),
  frequency: z.nativeEnum(CommissionFrequency),
  durationMonths: z.number().int().positive().max(120).optional(),
  holdingPeriodDays: z.number().int().min(0).max(365).optional(),
}).strict().refine(value => value.frequency !== CommissionFrequency.RECURRING || Boolean(value.durationMonths), { message: "Recurring commissions require durationMonths", path: ["durationMonths"] });

export const PaymentConfirmationValidator = z.object({
  source: z.string().trim().min(2).max(120),
  invoiceReference: z.string().trim().min(1).max(200),
  invoiceAmountNaira: z.number().positive().max(1_000_000_000_000),
  paidAt: z.string().datetime(),
  evidenceReference: z.string().trim().min(1).max(500),
}).strict();

export const EarningReversalValidator = z.object({ reason: z.string().trim().min(3).max(2000) }).strict();
