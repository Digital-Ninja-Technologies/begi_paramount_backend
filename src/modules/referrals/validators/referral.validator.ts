import { z } from "zod";
import { ReferralEligibility, ReferralStatus } from "../models/referral.model";

const attachment = z.object({
  fileId: z.string().regex(/^[a-f\d]{24}$/i),
  fileName: z.string().trim().min(1).max(255),
}).strict();

const submissionFields = {
  clientName: z.string().trim().min(2).max(160),
  organisation: z.string().trim().max(200).optional(),
  clientPhone: z.string().trim().min(5).max(30).refine(value => value.replace(/\D/g, "").length >= 5, "Enter a valid client phone number"),
  clientEmail: z.string().email().max(254).optional(),
  serviceInterest: z.string().trim().min(2).max(200),
  division: z.string().trim().max(160).optional(),
  estimatedValueNaira: z.number().positive().max(1_000_000_000_000).optional(),
  notes: z.string().trim().min(3).max(5000),
  consentToContact: z.literal(true, { errorMap: () => ({ message: "The client must agree to be contacted" }) }),
  attachments: z.array(attachment).max(10).optional(),
};

export const ManualReferralValidator = z.object({
  companyId: z.string().regex(/^[a-f\d]{24}$/i),
  ...submissionFields,
}).strict();

export const ReferralAttributionValidator = z.object({
  companySlug: z.string().trim().min(2).max(80),
  referralCode: z.string().trim().min(6).max(32),
}).strict();

export const PublicReferralValidator = z.object({
  companySlug: z.string().trim().min(2).max(80),
  attributionToken: z.string().min(20),
  ...submissionFields,
}).omit({ attachments: true }).strict();

export const ReferralStatusValidator = z.object({
  status: z.nativeEnum(ReferralStatus),
  reason: z.string().trim().max(2000).optional(),
  externalLeadId: z.string().trim().min(1).max(200).optional(),
}).strict().refine(value => ![ReferralStatus.LOST, ReferralStatus.NOT_ELIGIBLE, ReferralStatus.REVERSED].includes(value.status) || Boolean(value.reason), {
  message: "A reason is required for lost, not eligible, or reversed referrals",
  path: ["reason"],
});

export const ReferralEligibilityReviewValidator = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  reason: z.string().trim().max(2000).optional(),
}).strict().refine(value => value.decision !== "REJECT" || Boolean(value.reason), {
  message: "A rejection reason is required",
  path: ["reason"],
});

export const ReferralReassignmentValidator = z.object({
  companyId: z.string().regex(/^[a-f\d]{24}$/i),
  reason: z.string().trim().max(2000).optional(),
}).strict();

export const ReferralNoteValidator = z.object({
  note: z.string().trim().min(1).max(2000),
  visibleToReferrer: z.boolean().default(false),
}).strict();

export const ReferralListQueryValidator = z.object({
  companyId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  referrerId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  status: z.nativeEnum(ReferralStatus).optional(),
  eligibility: z.nativeEnum(ReferralEligibility).optional(),
  search: z.string().trim().max(200).optional(),
}).passthrough();
