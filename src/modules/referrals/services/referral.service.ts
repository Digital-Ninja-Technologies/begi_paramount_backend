import crypto from "crypto";
import jwt from "jsonwebtoken";
import { Types } from "mongoose";
import { BadRequestError } from "../../../common/errors/BadRequestError";
import { ForbiddenError } from "../../../common/errors/ForbiddenError";
import { NotFoundError } from "../../../common/errors/NotFoundError";
import { ConflictError } from "../../../common/errors/ConflictError";
import { PageOptions, escapeRegex, pageResult } from "../../../common/utils/pagination";
import { env } from "../../../config/application";
import { AuditLogService } from "../../audit/services/audit-log.service";
import { AccountStatus, AgentApprovalStatus, IUser, ReferrerCategory, RegistrationType, User } from "../../auth/models/auth.model";
import { ReferralEligibility, ReferralSource, ReferralStatus } from "../models/referral.model";
import { ReferralEventType } from "../models/referral-event.model";
import { ReferralRepository } from "../repositories/referral.repository";
import { EarningsService } from "../../earnings/services/earnings.service";
import { WithdrawalSettings } from "../../withdrawals/models/withdrawal-settings.model";

export type ReferralSubmission = {
  companyId?: string;
  companySlug?: string;
  referralCode?: string;
  clientName: string;
  organisation?: string;
  clientPhone: string;
  clientEmail?: string;
  serviceInterest: string;
  division?: string;
  estimatedValueNaira?: number;
  notes: string;
  consentToContact: boolean;
  attachments?: Array<{ fileId: string; fileName: string }>;
  attributionToken?: string;
};

const audit = new AuditLogService();
const referralRepository = new ReferralRepository();
const earningsService = new EarningsService();

function normalizePhone(value: string): string {
  return value.replace(/\D/g, "");
}

function normalizeOrganisation(value?: string): string | undefined {
  const normalized = value?.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  return normalized || undefined;
}

function normalizeEmail(value?: string): string | undefined {
  return value?.trim().toLowerCase() || undefined;
}

function generateReferralCode(): string {
  return `BEGI${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
}

function serializeReferral(referral: any, events?: any[]) {
  return {
    id: String(referral._id),
    companyId: String(referral.companyId?._id || referral.companyId),
    company: referral.companyId?.name,
    companySlug: referral.companyId?.slug,
    referrerId: String(referral.referrerId?._id || referral.referrerId),
    referrerName: referral.referrerId?.name,
    source: referral.source,
    referralCode: referral.referralCode,
    clientName: referral.clientName,
    organisation: referral.organisation,
    clientPhone: referral.clientPhone,
    clientEmail: referral.clientEmail,
    serviceInterest: referral.serviceInterest,
    division: referral.division,
    estimatedValueKobo: referral.estimatedValueKobo,
    estimatedValueNaira: referral.estimatedValueKobo === undefined ? undefined : referral.estimatedValueKobo / 100,
    notes: referral.notes,
    consentToContact: referral.consentToContact,
    status: referral.status,
    eligibility: referral.eligibility,
    eligibilityReasons: referral.eligibilityReasons || [],
    duplicateOf: referral.duplicateOf ? String(referral.duplicateOf) : undefined,
    existingClientCheck: referral.existingClientCheck,
    attributionCapturedAt: referral.attributionCapturedAt,
    attributionExpiresAt: referral.attributionExpiresAt,
    externalLeadId: referral.externalLeadId,
    attachments: referral.attachments || [],
    createdAt: referral.createdAt,
    updatedAt: referral.updatedAt,
    events,
  };
}

export class ReferralService {
  // Finds an active, approved agent/referrer account and creates its unique referral code if an older account has none.
  private async getApprovedReferrer(userId: string): Promise<IUser> {
    const user = await referralRepository.findUserById(userId);

    if (!user || !user.registrationType) {
      throw new ForbiddenError("An agent or referrer account is required");
    }

    if (user.accountStatus === AccountStatus.SUSPENDED || user.agentApprovalStatus !== AgentApprovalStatus.APPROVED) {
      throw new ForbiddenError("Your agent/referrer account is not approved and active");
    }

    if (!user.isEmailVerified) {
      throw new ForbiddenError("Verify your email before using referrals");
    }

    if (!user.referralCode) {
      let code = generateReferralCode();

      while (await referralRepository.referralCodeExists(code)) {
        code = generateReferralCode();
      }

      user.referralCode = code;
      await referralRepository.saveUser(user);
    }

    if (!user.referrerCategory) {
      user.referrerCategory = user.registrationType === RegistrationType.AGENT ? ReferrerCategory.AGENT : ReferrerCategory.PUBLIC;
      await referralRepository.saveUser(user);
    }

    return user;
  }

  // Returns a company that is active and currently accepting referrals, or rejects the requested destination.
  private async getAcceptingCompany(filter: Record<string, unknown>) {
    const company = await referralRepository.findAcceptingCompany(filter);

    if (!company) {
      throw new NotFoundError("Company not found or not accepting referrals");
    }

    return company;
  }

  // Checks ownership and upload state before attaching documents to a referral.
  private async validateAttachments(userId: string, attachments: ReferralSubmission["attachments"] = []) {
    if (!attachments.length) {
      return [];
    }

    const ids = attachments.map(item => item.fileId);
    const files = await referralRepository.findOwnedUploadedDocuments(ids, userId);

    if (files.length !== attachments.length) {
      throw new BadRequestError("Each attachment must be an uploaded document owned by your account");
    }

    const fileNames = new Map(files.map(file => [String(file._id), file.originalName]));

    return attachments.map(item => ({ fileId: new Types.ObjectId(item.fileId), fileName: fileNames.get(item.fileId)! }));
  }

  // Issues a signed attribution token so company websites can retain a referral code without trusting a client-supplied timestamp.
  async issueAttributionToken(companySlug: string, referralCode: string) {
    const company = await this.getAcceptingCompany({ slug: companySlug.toLowerCase() });
    const referrer = await referralRepository.findEligibleReferrerByCode(referralCode.toUpperCase());

    if (!referrer) {
      throw new NotFoundError("Referral code not found or inactive");
    }

    const platformSettings = await WithdrawalSettings.findOne({ key: "platform" }).lean();
    const configuredWindow = Number((company.configuration as any)?.attributionWindowDays);
    const attributionWindowDays = platformSettings?.referralLinkDurationDays || (Number.isInteger(configuredWindow) && configuredWindow > 0 ? configuredWindow : 90);
    const issuedAt = new Date();
    const expiresAt = new Date(issuedAt.getTime() + attributionWindowDays * 24 * 60 * 60 * 1000);
    const token = jwt.sign({ purpose: "referral-attribution", companyId: company.id, referrerId: referrer.id, referralCode: referrer.referralCode }, env.JWT_SECRET, { expiresIn: attributionWindowDays * 24 * 60 * 60 });

    return { token, companyId: company.id, companySlug: company.slug, referralCode: referrer.referralCode, capturedAt: issuedAt, expiresAt };
  }

  // Builds share links for every active company that accepts referrals using the referrer's single cross-company code.
  async getMyLinks(userId: string) {
    const referrer = await this.getApprovedReferrer(userId);
    const companies = await referralRepository.listAcceptingCompanies();

    return {
      referralCode: referrer.referralCode,
      links: companies.map(company => ({
        companyId: String(company._id),
        companyName: company.name,
        companySlug: company.slug,
        url: company.websiteUrl ? `${company.websiteUrl.replace(/\/$/, "")}/?ref=${encodeURIComponent(referrer.referralCode!)}` : undefined,
      })),
    };
  }

  // Creates a manual referral and preserves flagged or ineligible submissions for review instead of deleting them.
  async createManual(userId: string, input: ReferralSubmission, context: { ipAddress?: string; userAgent?: string }) {
    const referrer = await this.getApprovedReferrer(userId);
    const company = await this.getAcceptingCompany({ _id: input.companyId });
    const attachments = await this.validateAttachments(userId, input.attachments);

    return this.createReferral({
      input,
      referrer,
      company,
      source: ReferralSource.MANUAL,
      referralCode: referrer.referralCode!,
      attachments,
      actorId: userId,
      context,
    });
  }

  // Accepts a company enquiry carrying a previously signed referral attribution token and records its referral source.
  async createPublic(input: ReferralSubmission, context: { ipAddress?: string; userAgent?: string }) {
    if (!input.attributionToken) {
      throw new BadRequestError("A valid referral attribution token is required");
    }

    let attribution: { purpose?: string; companyId?: string; referrerId?: string; referralCode?: string; iat?: number; exp?: number };

    try {
      attribution = jwt.verify(input.attributionToken, env.JWT_SECRET) as typeof attribution;
    } catch {
      throw new BadRequestError("Referral attribution has expired or is invalid");
    }

    if (attribution.purpose !== "referral-attribution" || !attribution.companyId || !attribution.referrerId || !attribution.referralCode) {
      throw new BadRequestError("Referral attribution token is invalid");
    }

    const company = await this.getAcceptingCompany({ _id: attribution.companyId, slug: input.companySlug?.toLowerCase() });
    const referrer = await referralRepository.findUserById(attribution.referrerId);

    if (!referrer || referrer.referralCode !== attribution.referralCode || referrer.agentApprovalStatus !== AgentApprovalStatus.APPROVED || referrer.accountStatus !== AccountStatus.ACTIVE || !referrer.isEmailVerified) {
      throw new ForbiddenError("The referrer is no longer eligible to receive referrals");
    }

    return this.createReferral({
      input,
      referrer,
      company,
      source: ReferralSource.LINK,
      referralCode: attribution.referralCode,
      attachments: [],
      attributionCapturedAt: attribution.iat ? new Date(attribution.iat * 1000) : undefined,
      attributionExpiresAt: attribution.exp ? new Date(attribution.exp * 1000) : undefined,
      context,
    });
  }

  // Normalizes contact identity, checks self-referral and prior same-company referrals, then saves the referral and first lifecycle event.
  private async createReferral(args: {
    input: ReferralSubmission;
    referrer: IUser;
    company: any;
    source: ReferralSource;
    referralCode: string;
    attachments: Array<{ fileId: Types.ObjectId; fileName: string }>;
    actorId?: string;
    attributionCapturedAt?: Date;
    attributionExpiresAt?: Date;
    forcedDuplicateOf?: Types.ObjectId;
    context: { ipAddress?: string; userAgent?: string };
  }): Promise<Record<string, unknown>> {
    const { input, referrer, company } = args;
    const phoneNormalized = normalizePhone(input.clientPhone);
    const emailNormalized = normalizeEmail(input.clientEmail);
    const organisationNormalized = normalizeOrganisation(input.organisation);
    const reasons: string[] = [];
    let eligibility = ReferralEligibility.ELIGIBLE;
    let duplicateOf: Types.ObjectId | undefined = args.forcedDuplicateOf;

    // A referral matching the referrer's own phone or email is retained but marked ineligible.
    const isSelfReferral = phoneNormalized === normalizePhone(referrer.phoneNumber || "") || Boolean(emailNormalized && emailNormalized === normalizeEmail(referrer.email));

    if (isSelfReferral) {
      eligibility = ReferralEligibility.NOT_ELIGIBLE;
      reasons.push("SELF_REFERRAL");
    }

    // Earlier same-company referrals win; likely duplicates are retained and placed in the review queue.
    if (args.forcedDuplicateOf) {
      eligibility = ReferralEligibility.FLAGGED;
      reasons.push("POSSIBLE_DUPLICATE_FIRST_REFERRAL_RETAINED");
    } else if (!isSelfReferral) {
      const identityMatches: Record<string, unknown>[] = [{ clientPhoneNormalized: phoneNormalized }];

      if (emailNormalized) {
        identityMatches.push({ clientEmailNormalized: emailNormalized });
      }

      if (organisationNormalized) {
        identityMatches.push({ organisationNormalized });
      }

      const prior = await referralRepository.findPriorReferral(company._id, identityMatches);

      if (prior) {
        eligibility = ReferralEligibility.FLAGGED;
        duplicateOf = prior._id;
        reasons.push("POSSIBLE_DUPLICATE_FIRST_REFERRAL_RETAINED");
      }
    }

    // Current product databases have no company-scoped client registry, so existing-client checks remain explicitly unconfigured.
    const existingClientCheck = "NOT_CONFIGURED" as const;
    const status = eligibility === ReferralEligibility.NOT_ELIGIBLE ? ReferralStatus.NOT_ELIGIBLE : ReferralStatus.CHECKED;
    let created: any;

    try {
      const identityValues = [
        `PHONE:${phoneNormalized}`,
        ...(emailNormalized ? [`EMAIL:${emailNormalized}`] : []),
        ...(organisationNormalized ? [`ORG:${organisationNormalized}`] : []),
      ];
      const identityHashes = status === ReferralStatus.CHECKED && eligibility === ReferralEligibility.ELIGIBLE
        ? identityValues.map(identity => crypto.createHash("sha256").update(identity).digest("hex"))
        : [];
      const referralData = {
        companyId: company._id,
        referrerId: referrer._id,
        source: args.source,
        referralCode: args.referralCode,
        clientName: input.clientName.trim(),
        organisation: input.organisation?.trim(),
        organisationNormalized,
        clientPhone: input.clientPhone.trim(),
        clientPhoneNormalized: phoneNormalized,
        clientEmail: emailNormalized,
        clientEmailNormalized: emailNormalized,
        serviceInterest: input.serviceInterest.trim(),
        commissionRuleSnapshot: await earningsService.snapshotRule(company._id, input.serviceInterest),
        division: input.division?.trim(),
        estimatedValueKobo: input.estimatedValueNaira === undefined ? undefined : Math.round(input.estimatedValueNaira * 100),
        notes: input.notes.trim(),
        consentToContact: input.consentToContact,
        status,
        eligibility,
        eligibilityReasons: reasons,
        duplicateOf,
        existingClientCheck,
        attributionCapturedAt: args.attributionCapturedAt,
        attributionExpiresAt: args.attributionExpiresAt,
        attachments: args.attachments,
      };
      const eventData = [{
        actorId: args.actorId || referrer._id,
        eventType: ReferralEventType.SUBMITTED,
        toStatus: status,
        toEligibility: eligibility,
        note: reasons.length ? reasons.join(", ") : "Referral submitted",
        metadata: { source: args.source, companyId: String(company._id), existingClientCheck },
        visibleToReferrer: true,
      }];

      if (status === ReferralStatus.CHECKED) {
        eventData.push({
          actorId: args.actorId || referrer._id,
          eventType: ReferralEventType.STATUS_CHANGED,
          fromStatus: ReferralStatus.SUBMITTED,
          toStatus: ReferralStatus.CHECKED,
          note: "Automated eligibility checks completed",
          metadata: { eligibility, reasons },
          visibleToReferrer: true,
        } as any);
      }

      created = await referralRepository.createReferralTransaction(referralData, eventData, identityHashes);
    } catch (error) {
      // If another transaction claimed the client first, retry as a flagged referral tied to that winner.
      if ((error as { code?: number }).code === 11000 && !args.forcedDuplicateOf) {
        const identityValues = [
          `PHONE:${phoneNormalized}`,
          ...(emailNormalized ? [`EMAIL:${emailNormalized}`] : []),
          ...(organisationNormalized ? [`ORG:${organisationNormalized}`] : []),
        ];
        const identityHashes = identityValues.map(identity => crypto.createHash("sha256").update(identity).digest("hex"));
        const claim = await referralRepository.findIdentityClaim(company._id, identityHashes);

        if (claim) {
          return this.createReferral({ ...args, forcedDuplicateOf: claim.referralId });
        }
      }

      throw error;
    }

    await audit.record({ actorId: args.actorId || String(referrer._id), action: "REFERRAL_SUBMITTED", resourceType: "Referral", resourceId: String(created._id), metadata: { companyId: String(company._id), source: args.source, eligibility, reasons }, ...args.context });

    return serializeReferral(created.toObject());
  }

  // Lists the signed-in referrer's own referrals with optional company and lifecycle filters.
  async listMine(userId: string, options: PageOptions, filters: { companyId?: string; status?: ReferralStatus }) {
    await this.getApprovedReferrer(userId);
    const query: Record<string, unknown> = { referrerId: userId };

    if (filters.companyId) query.companyId = filters.companyId;
    if (filters.status) query.status = filters.status;

    const [items, total] = await referralRepository.listMine(query, options.skip, options.limit);

    return pageResult(items.map(item => serializeReferral(item)), total, options);
  }

  // Returns one referral only when it belongs to the requesting approved referrer, with referrer-visible event history.
  async getMine(userId: string, referralId: string) {
    await this.getApprovedReferrer(userId);
    const referral = await referralRepository.findMine(referralId, userId);

    if (!referral) throw new NotFoundError("Referral not found");

    const events = await referralRepository.listVisibleEvents(referralId);

    return serializeReferral(referral, events);
  }

  // Searches referrals for authorized reviewers by company, referrer, state, eligibility and client text.
  async listForReview(options: PageOptions, filters: { companyId?: string; referrerId?: string; status?: ReferralStatus; eligibility?: ReferralEligibility; search?: string }) {
    const query: Record<string, unknown> = {};

    if (filters.companyId) query.companyId = filters.companyId;
    if (filters.referrerId) query.referrerId = filters.referrerId;
    if (filters.status) query.status = filters.status;
    if (filters.eligibility) query.eligibility = filters.eligibility;

    if (filters.search) {
      const search = escapeRegex(filters.search.trim());
      query.$or = [
        { clientName: { $regex: search, $options: "i" } },
        { organisation: { $regex: search, $options: "i" } },
        { clientPhone: { $regex: search, $options: "i" } },
        { clientEmail: { $regex: search, $options: "i" } },
      ];
    }

    const [items, total] = await referralRepository.listForReview(query, options.skip, options.limit);

    return pageResult(items.map(item => serializeReferral(item)), total, options);
  }

  // Returns the complete referral and event history for an authorized reviewer.
  async getForReview(referralId: string) {
    const referral = await referralRepository.findForReview(referralId);

    if (!referral) throw new NotFoundError("Referral not found");

    const events = await referralRepository.listEvents(referralId);

    return serializeReferral(referral, events);
  }

  // Applies an explicit eligibility decision and stores the review reason as a visible lifecycle event.
  async reviewEligibility(referralId: string, decision: "APPROVE" | "REJECT", reason: string | undefined, actorId: string, context: { ipAddress?: string; userAgent?: string }) {
    const referral = await referralRepository.findReferralDocument(referralId);

    if (!referral) throw new NotFoundError("Referral not found");

    const fromEligibility = referral.eligibility;
    const fromStatus = referral.status;
    referral.eligibility = decision === "APPROVE" ? ReferralEligibility.ELIGIBLE : ReferralEligibility.NOT_ELIGIBLE;
    referral.eligibilityReasons = decision === "APPROVE" ? [] : [reason || "REJECTED_BY_REVIEWER"];

    if (decision === "REJECT") referral.status = ReferralStatus.NOT_ELIGIBLE;
    else if (referral.status === ReferralStatus.NOT_ELIGIBLE) referral.status = ReferralStatus.CHECKED;

    await referralRepository.saveReferral(referral);
    await referralRepository.createEvent({ referralId: referral._id, actorId, eventType: ReferralEventType.ELIGIBILITY_REVIEWED, fromEligibility, toEligibility: referral.eligibility, fromStatus, toStatus: referral.status, note: reason, metadata: { decision }, visibleToReferrer: true });
    await audit.record({ actorId, action: `REFERRAL_${decision === "APPROVE" ? "APPROVED" : "REJECTED"}`, resourceType: "Referral", resourceId: referralId, metadata: { reason, eligibility: referral.eligibility }, ...context });

    return this.getForReview(referralId);
  }

  // Updates a referral's pipeline stage and records the old and new status for referrers and admins.
  async updateStatus(referralId: string, status: ReferralStatus, reason: string | undefined, actorId: string, context: { ipAddress?: string; userAgent?: string }, externalLeadId?: string) {
    const referral = await referralRepository.findReferralDocument(referralId);

    if (!referral) throw new NotFoundError("Referral not found");
    if (referral.status === status) throw new ConflictError("Referral is already in that status");
    if (status === ReferralStatus.PART_PAID && referral.status !== ReferralStatus.WON) throw new BadRequestError("A referral must be marked won before it can be marked part paid");
    if (status === ReferralStatus.PAID && referral.status !== ReferralStatus.WON && referral.status !== ReferralStatus.PART_PAID) throw new BadRequestError("A referral must be marked won or part paid before finance marks it paid");
    if (status === ReferralStatus.REVERSED && referral.status !== ReferralStatus.PAID) throw new BadRequestError("Only a paid referral can be reversed");

    const fromStatus = referral.status;
    referral.status = status;
    if (externalLeadId !== undefined) referral.externalLeadId = externalLeadId;

    if (status === ReferralStatus.NOT_ELIGIBLE) {
      referral.eligibility = ReferralEligibility.NOT_ELIGIBLE;
      referral.eligibilityReasons = [reason || "MARKED_NOT_ELIGIBLE_BY_REVIEWER"];
    }

    await referralRepository.saveReferral(referral);
    await referralRepository.createEvent({ referralId: referral._id, actorId, eventType: ReferralEventType.STATUS_CHANGED, fromStatus, toStatus: status, note: reason, metadata: { externalLeadId }, visibleToReferrer: true });
    await audit.record({ actorId, action: "REFERRAL_STATUS_CHANGED", resourceType: "Referral", resourceId: referralId, metadata: { fromStatus, toStatus: status, reason, externalLeadId }, ...context });

    return this.getForReview(referralId);
  }

  // Moves a referral to another active company accepting referrals and records the reassignment in its history.
  async reassignCompany(referralId: string, companyId: string, reason: string | undefined, actorId: string, context: { ipAddress?: string; userAgent?: string }) {
    const [referral, company] = await Promise.all([
      referralRepository.findReferralDocument(referralId),
      this.getAcceptingCompany({ _id: companyId }),
    ]);

    if (!referral) throw new NotFoundError("Referral not found");

    const previousCompanyId = String(referral.companyId);
    referral.companyId = company._id;
    await referralRepository.saveReferral(referral);
    await referralRepository.createEvent({ referralId: referral._id, actorId, eventType: ReferralEventType.COMPANY_REASSIGNED, note: reason, metadata: { fromCompanyId: previousCompanyId, toCompanyId: String(company._id) }, visibleToReferrer: true });
    await audit.record({ actorId, action: "REFERRAL_COMPANY_REASSIGNED", resourceType: "Referral", resourceId: referralId, metadata: { fromCompanyId: previousCompanyId, toCompanyId: String(company._id), reason }, ...context });

    return this.getForReview(referralId);
  }

  // Adds a reviewer note, allowing internal dispute notes to stay hidden from the referrer when requested.
  async addNote(referralId: string, note: string, visibleToReferrer: boolean, actorId: string, context: { ipAddress?: string; userAgent?: string }) {
    if (!await referralRepository.referralExists(referralId)) throw new NotFoundError("Referral not found");

    await referralRepository.createEvent({ referralId, actorId, eventType: ReferralEventType.NOTE_ADDED, note, metadata: {}, visibleToReferrer });
    await audit.record({ actorId, action: "REFERRAL_NOTE_ADDED", resourceType: "Referral", resourceId: referralId, metadata: { visibleToReferrer }, ...context });

    return this.getForReview(referralId);
  }
}
