import { Types } from "mongoose";
import { ConflictError } from "../../../common/errors/ConflictError";
import { NotFoundError } from "../../../common/errors/NotFoundError";
import { AuditLogService } from "../../audit/services/audit-log.service";
import { CompanyRepository } from "../repositories/company.repository";

const launchCompanies = [
  { name: "BFM (Begi Facility Management)", slug: "bfm", acceptsReferrals: false },
  { name: "Begi Clean", slug: "begi-clean", acceptsReferrals: true },
  { name: "Begi Paramount", slug: "begi-paramount", acceptsReferrals: true },
  { name: "Gavikina Energy", slug: "gavikina-energy", acceptsReferrals: true },
];

type CompanyInput = {
  name?: string;
  slug?: string;
  logoUrl?: string;
  websiteUrl?: string;
  isActive?: boolean;
  acceptsReferrals?: boolean;
  configuration?: Record<string, unknown>;
  integration?: { apiBaseUrl?: string; webhookUrl?: string; webhookSecretRef?: string; odooCompanyId?: string };
};

const audit = new AuditLogService();
const companyRepository = new CompanyRepository();

function makeSlug(value: string): string {
  return value.toLowerCase().trim().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function serialize(company: Record<string, any>) {
  return {
    id: String(company._id),
    name: company.name,
    slug: company.slug,
    logoUrl: company.logoUrl,
    websiteUrl: company.websiteUrl,
    isActive: company.isActive,
    acceptsReferrals: company.acceptsReferrals,
    configuration: company.configuration || {},
    integration: company.integration || {},
    createdAt: company.createdAt,
    updatedAt: company.updatedAt,
  };
}

export class CompanyService {
  async seedLaunchCompanies() {
    for (const company of launchCompanies) {
      await companyRepository.seed(company);
    }
    return launchCompanies.length;
  }

  async list() {
    const companies = await companyRepository.list();
    return companies.map(serialize);
  }

  async create(input: CompanyInput, actorId: string, context: { ipAddress?: string; userAgent?: string }) {
    const slug = input.slug || makeSlug(input.name || "");
    try {
      const company = await companyRepository.create({
        ...input,
        slug,
        isActive: input.isActive ?? true,
        acceptsReferrals: input.acceptsReferrals ?? true,
        configuration: input.configuration || {},
        integration: input.integration || {},
        createdBy: new Types.ObjectId(actorId),
        updatedBy: new Types.ObjectId(actorId),
      });
      await audit.record({ actorId, action: "COMPANY_CREATED", resourceType: "Company", resourceId: company.id, metadata: { name: company.name, slug, isActive: company.isActive, acceptsReferrals: company.acceptsReferrals }, ...context });
      return serialize(company.toObject());
    } catch (error) {
      if ((error as { code?: number }).code === 11000) throw new ConflictError("A company with this slug already exists");
      throw error;
    }
  }

  async update(id: string, input: CompanyInput, actorId: string, context: { ipAddress?: string; userAgent?: string }) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError("Company not found");
    try {
      const company = await companyRepository.update(id, { ...input, updatedBy: new Types.ObjectId(actorId) });
      if (!company) throw new NotFoundError("Company not found");
      await audit.record({ actorId, action: "COMPANY_UPDATED", resourceType: "Company", resourceId: id, metadata: { changedFields: Object.keys(input), isActive: company.isActive, acceptsReferrals: company.acceptsReferrals }, ...context });
      return serialize(company);
    } catch (error) {
      if ((error as { code?: number }).code === 11000) throw new ConflictError("A company with this slug already exists");
      throw error;
    }
  }

  async setAcceptsReferrals(id: string, acceptsReferrals: boolean, actorId: string, context: { ipAddress?: string; userAgent?: string }) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError("Company not found");
    const company = await companyRepository.update(id, { acceptsReferrals, updatedBy: new Types.ObjectId(actorId) });
    if (!company) throw new NotFoundError("Company not found");
    await audit.record({ actorId, action: acceptsReferrals ? "COMPANY_REFERRALS_ENABLED" : "COMPANY_REFERRALS_DISABLED", resourceType: "Company", resourceId: id, metadata: { name: company.name, slug: company.slug, acceptsReferrals }, ...context });
    return serialize(company);
  }
}
