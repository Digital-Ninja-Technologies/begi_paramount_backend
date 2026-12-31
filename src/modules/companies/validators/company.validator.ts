import { z } from "zod";

const slug = z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must use lowercase letters, numbers, and hyphens");
const url = z.string().trim().url().max(2048);
const integration = z.object({
  apiBaseUrl: url.optional(),
  webhookUrl: url.optional(),
  webhookSecretRef: z.string().trim().min(1).max(512).optional(),
  odooCompanyId: z.string().trim().min(1).max(120).optional(),
}).strict();

export const CreateCompanyValidator = z.object({
  name: z.string().trim().min(2).max(160),
  slug: slug.optional(),
  logoUrl: url.optional(),
  websiteUrl: url.optional(),
  isActive: z.boolean().optional(),
  acceptsReferrals: z.boolean().optional(),
  configuration: z.record(z.string(), z.unknown()).optional(),
  integration: integration.optional(),
}).strict();

export const UpdateCompanyValidator = CreateCompanyValidator.partial().strict().refine(value => Object.keys(value).length > 0, "Provide at least one field to update");

export const CompanyReferralStatusValidator = z.object({
  acceptsReferrals: z.boolean(),
}).strict();
