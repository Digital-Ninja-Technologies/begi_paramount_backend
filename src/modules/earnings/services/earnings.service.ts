import crypto from "crypto";
import mongoose, { Types } from "mongoose";
import { BadRequestError } from "../../../common/errors/BadRequestError";
import { ConflictError } from "../../../common/errors/ConflictError";
import { NotFoundError } from "../../../common/errors/NotFoundError";
import { AuditLogService } from "../../audit/services/audit-log.service";
import { AccountStatus, AgentApprovalStatus, User } from "../../auth/models/auth.model";
import { Company } from "../../companies/models/company.model";
import { Referral, ReferralEligibility } from "../../referrals/models/referral.model";
import { CommissionFrequency, CommissionRule, CommissionType } from "../models/commission-rule.model";
import { Earning, LedgerBucket, LedgerEventType } from "../models/earning.model";
import { WithdrawalSettings } from "../../withdrawals/models/withdrawal-settings.model";

type Context = { ipAddress?: string; userAgent?: string };
type RuleInput = { companyId: string; service?: string; type: CommissionType; value: number; capPerInvoiceNaira?: number; capTotalNaira?: number; frequency: CommissionFrequency; durationMonths?: number; holdingPeriodDays?: number };
const audit = new AuditLogService();

function serviceKey(value?: string) { return value?.trim().toLocaleLowerCase("en-NG") || undefined; }
function nairaToKobo(value: number) { return Math.round(value * 100); }

export class EarningsService {
  // Rejects accounts that are not approved and active referrers before exposing private earnings history.
  private async ensureReferrer(referrerId: string) {
    const user = await User.findById(referrerId).select("registrationType accountStatus agentApprovalStatus isEmailVerified").lean();
    if (!user?.registrationType || user.accountStatus === AccountStatus.SUSPENDED || user.agentApprovalStatus !== AgentApprovalStatus.APPROVED || !user.isEmailVerified) throw new NotFoundError("Approved referrer not found");
  }

  // Wraps related finance writes in a MongoDB transaction so ledger totals never observe a partial operation.
  private async transaction<T>(work: (session: mongoose.ClientSession) => Promise<T>): Promise<T> {
    const session = await mongoose.startSession();
    try { let result!: T; await session.withTransaction(async () => { result = await work(session); }); return result; }
    finally { await session.endSession(); }
  }

  // Serializes a commission rule while preserving its version and optional company service scope.
  private serializeRule(rule: any) {
    return { id: String(rule._id), companyId: String(rule.companyId?._id || rule.companyId), company: rule.companyId?.name, service: rule.service || null, version: rule.version, type: rule.type, value: rule.value, valueNaira: rule.type === CommissionType.FIXED ? rule.value / 100 : undefined, capPerInvoiceKobo: rule.capPerInvoiceKobo, capTotalKobo: rule.capTotalKobo, frequency: rule.frequency, durationMonths: rule.durationMonths, holdingPeriodDays: rule.holdingPeriodDays, active: rule.active, createdAt: rule.createdAt, endedAt: rule.endedAt };
  }

  // Lists current and historical rules, optionally limiting the result to active rules for selectors.
  async listRules(activeOnly = false) {
    const filter = activeOnly ? { active: true } : {};
    return (await CommissionRule.find(filter).populate("companyId", "name slug").sort({ companyId: 1, service: 1, version: -1 }).lean()).map(rule => this.serializeRule(rule));
  }

  // Lists participating companies and any configured service names for commission rule form selectors.
  async ruleOptions() {
    const companies = await Company.find({ isActive: true, acceptsReferrals: true }).sort({ name: 1 }).lean();
    return companies.map(company => ({ id: String(company._id), name: company.name, slug: company.slug, services: Array.isArray((company.configuration as any)?.services) ? (company.configuration as any).services.filter((service: unknown) => typeof service === "string") : [] }));
  }

  // Creates a new rule version and ends the prior active rule for the same company and normalized service.
  async createRule(input: RuleInput, actorId: string, context: Context) {
    if (!Types.ObjectId.isValid(input.companyId)) throw new BadRequestError("Invalid companyId");
    const company = await Company.findOne({ _id: input.companyId, isActive: true, acceptsReferrals: true });
    if (!company) throw new NotFoundError("Active participating company not found");
    if (input.type === CommissionType.PERCENTAGE && input.value > 100) throw new BadRequestError("Percentage commission cannot exceed 100");
    const service = serviceKey(input.service);
    const scope = { companyId: company._id, service: service || { $exists: false } };
    const rule = await this.transaction(async session => {
      const latest = await CommissionRule.findOne(scope).sort({ version: -1 }).session(session);
      await CommissionRule.updateMany({ ...scope, active: true }, { $set: { active: false, endedAt: new Date() } }, { session });
      return CommissionRule.create([{
        companyId: company._id, service, version: (latest?.version || 0) + 1, type: input.type,
        value: input.type === CommissionType.FIXED ? nairaToKobo(input.value) : input.value,
        capPerInvoiceKobo: input.capPerInvoiceNaira === undefined ? undefined : nairaToKobo(input.capPerInvoiceNaira),
        capTotalKobo: input.capTotalNaira === undefined ? undefined : nairaToKobo(input.capTotalNaira),
        frequency: input.frequency, durationMonths: input.durationMonths,
        holdingPeriodDays: input.holdingPeriodDays ?? 30, active: true, createdBy: new Types.ObjectId(actorId),
      }], { session }).then(rows => rows[0]);
    });
    await audit.record({ actorId, action: "COMMISSION_RULE_CREATED", resourceType: "CommissionRule", resourceId: String(rule._id), metadata: { companyId: String(company._id), service, version: rule.version }, ...context });
    return this.serializeRule(rule);
  }

  // Ends an active rule without changing its terms or any referral snapshot already using it.
  async endRule(ruleId: string, actorId: string, context: Context) {
    const rule = await CommissionRule.findOneAndUpdate({ _id: ruleId, active: true }, { $set: { active: false, endedAt: new Date() } }, { new: true });
    if (!rule) throw new NotFoundError("Active commission rule not found");
    await audit.record({ actorId, action: "COMMISSION_RULE_ENDED", resourceType: "CommissionRule", resourceId: ruleId, metadata: { version: rule.version }, ...context });
    return this.serializeRule(rule);
  }

  // Finds the service-specific rule before the company-wide rule and stores a fixed snapshot on a new referral.
  async snapshotRule(companyId: Types.ObjectId, service: string) {
    const normalizedService = serviceKey(service);
    const rule = await CommissionRule.findOne({ companyId, service: normalizedService, active: true }).sort({ version: -1 })
      || await CommissionRule.findOne({ companyId, service: { $exists: false }, active: true }).sort({ version: -1 });
    if (!rule) return undefined;
    const settings = await WithdrawalSettings.findOne({ key: "platform" }).lean();
    return { ruleId: rule._id, version: rule.version, type: rule.type, value: rule.value, capPerInvoiceKobo: rule.capPerInvoiceKobo, capTotalKobo: rule.capTotalKobo, frequency: rule.frequency, durationMonths: rule.durationMonths, holdingPeriodDays: settings?.holdingPeriodDays ?? 14, service: rule.service };
  }

  // Calculates a deterministic commission in kobo using the immutable terms captured by the referral.
  private calculateCommission(snapshot: any, invoiceAmountKobo: number) {
    const raw = snapshot.type === CommissionType.FIXED ? snapshot.value : Math.round(invoiceAmountKobo * snapshot.value / 100);
    return Math.min(raw, snapshot.capPerInvoiceKobo ?? Number.MAX_SAFE_INTEGER);
  }

  // Confirms a paid referred invoice once, enforcing the referral snapshot and invoice frequency before ledger creation.
  async confirmPayment(referralId: string, input: { source: string; invoiceReference: string; invoiceAmountNaira: number; paidAt: string; evidenceReference: string }, actorId: string, context: Context) {
    if (!Types.ObjectId.isValid(referralId)) throw new NotFoundError("Referral not found");
    const referral = await Referral.findById(referralId);
    if (!referral) throw new NotFoundError("Referral not found");
    if (referral.eligibility !== ReferralEligibility.ELIGIBLE) throw new BadRequestError("Only eligible referrals can earn commission");
    const referralSnapshot: any = referral.commissionRuleSnapshot;
    if (!referralSnapshot) throw new BadRequestError("This referral has no commission terms; contact finance");
    const snapshot = { ...referralSnapshot, holdingPeriodDays: referralSnapshot.holdingPeriodDays ?? 14 };
    const paidAt = new Date(input.paidAt);
    const invoiceAmountKobo = nairaToKobo(input.invoiceAmountNaira);
    const key = crypto.createHash("sha256").update(`${referralId}:${input.invoiceReference.trim().toLowerCase()}`).digest("hex");
    const prior = await Earning.findOne({ paymentKey: key });
    if (prior) {
      if (prior.invoiceAmountKobo !== invoiceAmountKobo || prior.paidAt?.getTime() !== paidAt.getTime() || prior.source !== input.source.trim() || prior.evidenceReference !== input.evidenceReference.trim()) throw new ConflictError("Invoice reference was already confirmed with different payment details");
      return { earningId: String(prior._id), amountKobo: prior.amountKobo, duplicate: true };
    }
    const result = await this.transaction(async session => {
      const existing = await Earning.findOne({ paymentKey: key }).session(session);
      if (existing) {
        if (existing.invoiceAmountKobo !== invoiceAmountKobo || existing.paidAt?.getTime() !== paidAt.getTime() || existing.source !== input.source.trim() || existing.evidenceReference !== input.evidenceReference.trim()) throw new ConflictError("Invoice reference was already confirmed with different payment details");
        return { row: existing, duplicate: true };
      }
      await Referral.updateOne({ _id: referral._id }, { $inc: { commissionPaymentSequence: 1 } }, { session });
      const priorPayments = await Earning.find({ referralId, eventType: LedgerEventType.PAYMENT_CONFIRMED }).session(session).sort({ paidAt: 1 });
      if (snapshot.frequency === CommissionFrequency.FIRST_INVOICE && priorPayments.length) throw new ConflictError("This commission rule pays the first invoice only");
      if (snapshot.frequency === CommissionFrequency.RECURRING && snapshot.durationMonths && priorPayments.length) {
        const firstPaidAt = priorPayments[0].paidAt!;
        if (paidAt.getTime() > new Date(firstPaidAt).setUTCMonth(firstPaidAt.getUTCMonth() + snapshot.durationMonths)) throw new BadRequestError("This invoice falls outside the recurring commission period");
      }
      let amountKobo = this.calculateCommission(snapshot, invoiceAmountKobo);
      if (snapshot.capTotalKobo !== undefined) {
        const earned = priorPayments.reduce((total, item) => total + item.amountKobo, 0);
        amountKobo = Math.min(amountKobo, Math.max(0, snapshot.capTotalKobo - earned));
      }
      if (amountKobo < 1) throw new BadRequestError("Commission cap has already been reached");
      const [row] = await Earning.create([{
        eventType: LedgerEventType.PAYMENT_CONFIRMED, bucket: LedgerBucket.PENDING, amountKobo,
        referralId: referral._id, referrerId: referral.referrerId, companyId: referral.companyId,
        invoiceReference: input.invoiceReference.trim(), paymentKey: key, invoiceAmountKobo, paidAt,
        availableAt: new Date(paidAt.getTime() + snapshot.holdingPeriodDays * 86_400_000), source: input.source.trim(),
        evidenceReference: input.evidenceReference.trim(), ruleSnapshot: snapshot, actorId: new Types.ObjectId(actorId),
      }], { session });
      return { row, duplicate: false };
    });
    if (!result.duplicate) await audit.record({ actorId, action: "EARNING_PAYMENT_CONFIRMED", resourceType: "Earning", resourceId: String(result.row._id), metadata: { referralId, invoiceReference: input.invoiceReference, amountKobo: result.row.amountKobo }, ...context });
    return { earningId: String(result.row._id), amountKobo: result.row.amountKobo, availableAt: result.row.availableAt, duplicate: result.duplicate };
  }

  // Appends release events for pending credits whose holding period has elapsed, using a unique event key for retry safety.
  async releaseDue(actorId?: string, context: Context = {}) {
    const [credits, reversals] = await Promise.all([
      Earning.find({ eventType: LedgerEventType.PAYMENT_CONFIRMED, availableAt: { $lte: new Date() } }).lean(),
      Earning.find({ eventType: LedgerEventType.REVERSED }).select("relatedEarningId").lean(),
    ]);
    const reversedIds = new Set(reversals.map(entry => String(entry.relatedEarningId)));
    let released = 0;
    for (const credit of credits) {
      if (reversedIds.has(String(credit._id))) continue;
      const key = `release:${credit._id}`;
      try {
        await Earning.create({ eventType: LedgerEventType.RELEASED, bucket: LedgerBucket.AVAILABLE, amountKobo: credit.amountKobo, referralId: credit.referralId, referrerId: credit.referrerId, companyId: credit.companyId, relatedEarningId: credit._id, idempotencyKey: key, actorId: actorId ? new Types.ObjectId(actorId) : undefined });
        released += 1;
      } catch (error) { if ((error as any).code !== 11000) throw error; }
    }
    await audit.record({ actorId, action: "EARNINGS_RELEASED", resourceType: "Earning", resourceId: "batch", metadata: { released }, ...context });
    return { released };
  }

  // Appends a reversal event for a confirmed payment and prevents a second reversal of the same earning.
  async reversePayment(earningId: string, reason: string, actorId: string, context: Context) {
    const credit = await Earning.findOne({ _id: earningId, eventType: LedgerEventType.PAYMENT_CONFIRMED });
    if (!credit) throw new NotFoundError("Confirmed earning not found");
    const [alreadyReversed, released] = await Promise.all([
      Earning.exists({ idempotencyKey: `reversal:${credit._id}` }),
      Earning.exists({ eventType: LedgerEventType.RELEASED, relatedEarningId: credit._id }),
    ]);
    if (alreadyReversed) throw new ConflictError("This earning has already been reversed");
    try {
      await Earning.create({ eventType: LedgerEventType.REVERSED, bucket: released ? LedgerBucket.AVAILABLE : LedgerBucket.PENDING, amountKobo: credit.amountKobo, referralId: credit.referralId, referrerId: credit.referrerId, companyId: credit.companyId, relatedEarningId: credit._id, idempotencyKey: `reversal:${credit._id}`, reason: reason.trim(), actorId: new Types.ObjectId(actorId) });
    } catch (error) { if ((error as any).code === 11000) throw new ConflictError("This earning has already been reversed"); throw error; }
    await audit.record({ actorId, action: "EARNING_REVERSED", resourceType: "Earning", resourceId: earningId, metadata: { reason: reason.trim(), amountKobo: credit.amountKobo }, ...context });
    return { reversedEarningId: earningId, amountKobo: credit.amountKobo };
  }

  // Rebuilds every money total from append-only ledger events rather than storing a mutable balance.
  async summary(referrerId: string) {
    const entries = await Earning.find({ referrerId }).sort({ createdAt: 1 }).lean();
    const totals = { pendingKobo: 0, availableKobo: 0, reservedKobo: 0, withdrawnKobo: 0, reversedKobo: 0 };
    for (const entry of entries) {
      const amount = entry.amountKobo;
      if (entry.eventType === LedgerEventType.PAYMENT_CONFIRMED) totals.pendingKobo += amount;
      if (entry.eventType === LedgerEventType.RELEASED) { totals.pendingKobo -= amount; totals.availableKobo += amount; }
      if (entry.eventType === LedgerEventType.REVERSED) { totals[entry.bucket === LedgerBucket.AVAILABLE ? "availableKobo" : "pendingKobo"] -= amount; totals.reversedKobo += amount; }
      if (entry.eventType === LedgerEventType.WITHDRAWAL_RESERVED) { totals.availableKobo -= amount; totals.reservedKobo += amount; }
      if (entry.eventType === LedgerEventType.WITHDRAWAL_RETURNED) { totals.reservedKobo -= amount; totals.availableKobo += amount; }
      if (entry.eventType === LedgerEventType.WITHDRAWAL_PAID) { totals.reservedKobo -= amount; totals.withdrawnKobo += amount; }
    }
    return { ...totals, pendingNaira: totals.pendingKobo / 100, availableNaira: totals.availableKobo / 100, reservedNaira: totals.reservedKobo / 100, withdrawnNaira: totals.withdrawnKobo / 100, reversedNaira: totals.reversedKobo / 100 };
  }

  // Returns a referrer's rebuilt balance and chronological immutable transaction history.
  async history(referrerId: string) {
    await this.ensureReferrer(referrerId);
    const [summary, entries] = await Promise.all([this.summary(referrerId), Earning.find({ referrerId }).populate("companyId", "name").sort({ createdAt: -1 }).lean()]);
    return { summary, entries };
  }

}
