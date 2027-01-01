import mongoose, { Types } from "mongoose";
import { BadRequestError } from "../../../common/errors/BadRequestError";
import { ConflictError } from "../../../common/errors/ConflictError";
import { NotFoundError } from "../../../common/errors/NotFoundError";
import { AuditLogService } from "../../audit/services/audit-log.service";
import { AccountStatus, AgentApprovalStatus, User } from "../../auth/models/auth.model";
import { Earning, LedgerBucket, LedgerEventType } from "../../earnings/models/earning.model";
import { Withdrawal, WithdrawalStatus } from "../models/withdrawal.model";
import { WithdrawalSettings } from "../models/withdrawal-settings.model";
import { PayoutAccount } from "../models/payout-account.model";
import { decryptPayoutDetails, encryptPayoutDetails, maskAccountNumber, PayoutDetails } from "./payout-account-crypto";
import { NotificationService } from "../../notifications/services/notification.service";
import { NotificationEvent } from "../../notifications/models/notification.model";

type Context = { ipAddress?: string; userAgent?: string };
const audit = new AuditLogService();
const notifications = new NotificationService();

function nairaToKobo(value: number) { return Math.round(value * 100); }

export class WithdrawalService {
  // Loads or creates the singleton finance settings record used by payout and earning-release rules.
  async getSettings() {
    const settings = await WithdrawalSettings.findOneAndUpdate({ key: "platform" }, { $setOnInsert: { key: "platform", minimumWithdrawalNaira: 20_000, holdingPeriodDays: 14, referralLinkDurationDays: 90, payoutAccountChangePauseHours: 48 } }, { new: true, upsert: true, setDefaultsOnInsert: true }).lean();
    return { minimumWithdrawalNaira: settings.minimumWithdrawalNaira, holdingPeriodDays: settings.holdingPeriodDays, referralLinkDurationDays: settings.referralLinkDurationDays, payoutAccountChangePauseHours: settings.payoutAccountChangePauseHours, updatedAt: settings.updatedAt };
  }

  // Saves the super-admin-managed withdrawal minimum, commission holding period, and account-change pause.
  async updateSettings(input: { minimumWithdrawalNaira: number; holdingPeriodDays: number; referralLinkDurationDays: number; payoutAccountChangePauseHours: number }, actorId: string, context: Context) {
    await this.transaction(async session => {
      const settings = await WithdrawalSettings.findOneAndUpdate({ key: "platform" }, { $set: { ...input, updatedBy: new Types.ObjectId(actorId) }, $setOnInsert: { key: "platform" } }, { new: true, upsert: true, runValidators: true, session });
      await audit.record({ actorId, action: "WITHDRAWAL_SETTINGS_UPDATED", resourceType: "WithdrawalSettings", resourceId: String(settings._id), metadata: { ...input }, ...context, session });
    });
    return this.getSettings();
  }

  // Wraps the withdrawal state change and its matching ledger event in one MongoDB transaction.
  private async transaction<T>(work: (session: mongoose.ClientSession) => Promise<T>): Promise<T> {
    const session = await mongoose.startSession();
    try { let result!: T; await session.withTransaction(async () => { result = await work(session); }); return result; }
    finally { await session.endSession(); }
  }

  // Rejects accounts that are not approved, active, verified referrers before exposing payout operations.
  private async ensureReferrer(referrerId: string) {
    const user = await User.findById(referrerId).select("registrationType accountStatus agentApprovalStatus isEmailVerified").lean();
    if (!user?.registrationType || user.accountStatus === AccountStatus.SUSPENDED || user.agentApprovalStatus !== AgentApprovalStatus.APPROVED || !user.isEmailVerified) throw new NotFoundError("Approved referrer not found");
  }

  // Returns payout-account information with the account number masked in all ordinary referrer screens.
  async getPayoutAccount(referrerId: string) {
    await this.ensureReferrer(referrerId);
    const account = await PayoutAccount.findOne({ userId: referrerId }).select("+encryptedDetails +iv +authTag");
    if (!account) return null;
    const details = decryptPayoutDetails(account);
    const settings = await this.getSettings();
    const availableAfter = new Date(account.changedAt.getTime() + settings.payoutAccountChangePauseHours * 3_600_000);
    return { bankCode: details.bankCode, bankName: details.bankName, accountName: details.accountName, maskedAccountNumber: maskAccountNumber(details.accountNumber), changedAt: account.changedAt, withdrawalPauseUntil: availableAfter, withdrawalsPaused: availableAfter > new Date() };
  }

  // Encrypts and saves a single payout account, pauses withdrawals, and notifies the referrer after a real change.
  async savePayoutAccount(referrerId: string, details: PayoutDetails, actorId: string, context: Context) {
    await this.ensureReferrer(referrerId);
    const encrypted = encryptPayoutDetails(details);
    const changedAt = new Date();
    const result = await this.transaction(async session => {
      const existing = await PayoutAccount.findOne({ userId: referrerId }).select("+encryptedDetails +iv +authTag").session(session);
      if (existing) {
        const current = decryptPayoutDetails(existing);
        if (current.bankCode === details.bankCode && current.bankName === details.bankName && current.accountName === details.accountName && current.accountNumber === details.accountNumber) return { account: existing, changed: false };
        if (await Withdrawal.exists({ referrerId, status: { $in: [WithdrawalStatus.REQUESTED, WithdrawalStatus.APPROVED] } }).session(session)) throw new ConflictError("Resolve the open withdrawal before changing your payout account");
      }
      const account = await PayoutAccount.findOneAndUpdate({ userId: referrerId }, { $set: { ...encrypted, changedAt } }, { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true, session });
      await audit.record({ actorId, action: "PAYOUT_ACCOUNT_CHANGED", resourceType: "PayoutAccount", resourceId: String(account._id), metadata: { bankCode: details.bankCode, bankName: details.bankName, maskedAccountNumber: maskAccountNumber(details.accountNumber) }, ...context, session });
      return { account, changed: true };
    });
    if (!result.changed) return this.getPayoutAccount(referrerId);
    const account = result.account;
    await notifications.notifyUser({ userId: referrerId, event: NotificationEvent.PAYOUT_ACCOUNT_CHANGED, dedupeKey: `payout-account-changed:${account._id}:${changedAt.getTime()}`, actionUrl: "/withdrawals/mine/account" });
    return this.getPayoutAccount(referrerId);
  }

  // Builds FIFO source-credit allocations that explain which released referral earnings fund a payout request.
  private buildAvailableAllocations(entries: any[], requestedKobo: number) {
    const available = new Map<string, { earningId: Types.ObjectId; referralId?: Types.ObjectId; companyId?: Types.ObjectId; invoiceReference?: string; amountKobo: number }>();
    for (const entry of entries) {
      if (entry.eventType === LedgerEventType.RELEASED && entry.relatedEarningId) {
        const credit = entries.find(candidate => String(candidate._id) === String(entry.relatedEarningId));
        if (credit) available.set(String(credit._id), { earningId: credit._id, referralId: credit.referralId, companyId: credit.companyId, invoiceReference: credit.invoiceReference, amountKobo: entry.amountKobo });
      }
    }
    for (const entry of entries) {
      if (entry.eventType === LedgerEventType.REVERSED && entry.relatedEarningId) {
        const allocation = available.get(String(entry.relatedEarningId));
        if (allocation) allocation.amountKobo -= entry.amountKobo;
      }
      if ([LedgerEventType.WITHDRAWAL_RESERVED, LedgerEventType.WITHDRAWAL_RETURNED].includes(entry.eventType) && entry.earningBreakdown?.length) {
        const direction = entry.eventType === LedgerEventType.WITHDRAWAL_RESERVED ? -1 : 1;
        for (const part of entry.earningBreakdown) {
          const allocation = available.get(String(part.earningId));
          if (allocation) allocation.amountKobo += direction * part.amountKobo;
        }
      }
    }
    let remaining = requestedKobo;
    const result: NonNullable<import("../../earnings/models/earning.model").IEarning["earningBreakdown"]> = [];
    for (const allocation of available.values()) {
      const amountKobo = Math.min(Math.max(0, allocation.amountKobo), remaining);
      if (amountKobo > 0) result.push({ ...allocation, amountKobo });
      remaining -= amountKobo;
      if (remaining === 0) break;
    }
    if (remaining > 0) throw new BadRequestError("Available earning breakdown could not cover this withdrawal request");
    return result;
  }

  // Rebuilds the spendable amount from immutable earning ledger events.
  private calculateAvailable(entries: any[]) {
    let available = 0;
    for (const entry of entries) {
      if (entry.eventType === LedgerEventType.RELEASED) available += entry.amountKobo;
      if (entry.eventType === LedgerEventType.REVERSED && entry.bucket === LedgerBucket.AVAILABLE) available -= entry.amountKobo;
      if (entry.eventType === LedgerEventType.WITHDRAWAL_RESERVED) available -= entry.amountKobo;
      if (entry.eventType === LedgerEventType.WITHDRAWAL_RETURNED) available += entry.amountKobo;
    }
    return available;
  }

  // Creates one withdrawal request after reserving no more than the referrer's available ledger balance.
  async requestWithdrawal(referrerId: string, amountNaira: number, actorId: string, context: Context) {
    const amountKobo = nairaToKobo(amountNaira);
    await this.ensureReferrer(referrerId);
    const [settings, payoutAccount] = await Promise.all([
      this.getSettings(),
      PayoutAccount.findOne({ userId: referrerId }).select("+encryptedDetails +iv +authTag"),
    ]);
    if (!payoutAccount) throw new BadRequestError("Add a payout account before requesting a withdrawal");
    const pauseUntil = new Date(payoutAccount.changedAt.getTime() + settings.payoutAccountChangePauseHours * 3_600_000);
    if (pauseUntil > new Date()) throw new BadRequestError(`Withdrawals are paused until ${pauseUntil.toISOString()} after the payout account change`);
    const payoutDetails = decryptPayoutDetails(payoutAccount);
    const payoutSnapshot = { bankCode: payoutDetails.bankCode, bankName: payoutDetails.bankName, accountName: payoutDetails.accountName, maskedAccountNumber: maskAccountNumber(payoutDetails.accountNumber) };
    const minimumKobo = settings.minimumWithdrawalNaira * 100;
    if (amountKobo < minimumKobo) throw new BadRequestError(`Withdrawal minimum is ${minimumKobo / 100} naira`);
    const result = await this.transaction(async session => {
      const open = await Withdrawal.exists({ referrerId, status: { $in: [WithdrawalStatus.REQUESTED, WithdrawalStatus.APPROVED] } }).session(session);
      if (open) throw new ConflictError("You already have an open withdrawal request");
      const lockedAccount = await PayoutAccount.findOneAndUpdate({ _id: payoutAccount._id, changedAt: payoutAccount.changedAt }, { $set: { lastUsedAt: new Date() } }, { new: true, session });
      if (!lockedAccount) throw new ConflictError("Payout account changed while the withdrawal was being created");
      const entries = await Earning.find({ referrerId }).session(session).sort({ createdAt: 1 }).lean();
      const availableKobo = this.calculateAvailable(entries);
      if (amountKobo > availableKobo) throw new BadRequestError("Withdrawal amount exceeds available earnings");
      const earningBreakdown = this.buildAvailableAllocations(entries, amountKobo);
      const [withdrawal] = await Withdrawal.create([{ referrerId: new Types.ObjectId(referrerId), amountKobo, payoutAccount: payoutSnapshot, earningBreakdown }], { session });
      await Earning.create([{ eventType: LedgerEventType.WITHDRAWAL_RESERVED, bucket: LedgerBucket.RESERVED, amountKobo, referrerId: new Types.ObjectId(referrerId), withdrawalId: withdrawal._id, earningBreakdown, idempotencyKey: `withdrawal-reserve:${withdrawal._id}`, actorId: new Types.ObjectId(actorId) }], { session });
      await audit.record({ actorId, action: "WITHDRAWAL_REQUESTED", resourceType: "Withdrawal", resourceId: String(withdrawal._id), metadata: { amountKobo }, ...context, session });
      return withdrawal;
    });
    return result;
  }

  // Lists all withdrawal requests for finance or the signed-in referrer's own payout history.
  async listWithdrawals(referrerId?: string) {
    if (referrerId) await this.ensureReferrer(referrerId);
    return Withdrawal.find(referrerId ? { referrerId } : {}).populate("referrerId", "name email").populate("earningBreakdown.companyId", "name").sort({ requestedAt: -1 }).lean();
  }

  // Exports approved requests with decrypted account details for finance, and audits the sensitive batch access.
  async exportPayoutBatch(actorId: string, context: Context) {
    const withdrawals = await Withdrawal.find({ status: WithdrawalStatus.APPROVED }).populate("referrerId", "name email").sort({ requestedAt: 1 }).lean();
    const userIds = withdrawals.map(item => new Types.ObjectId((item.referrerId as any)._id || item.referrerId));
    const accounts = await PayoutAccount.find({ userId: { $in: userIds } }).select("+encryptedDetails +iv +authTag").lean();
    const accountMap = new Map(accounts.map(account => [String(account.userId), decryptPayoutDetails(account)]));
    const rows = withdrawals.map(item => {
      const referrer: any = item.referrerId;
      const payoutAccount = accountMap.get(String(referrer._id));
      if (!payoutAccount) throw new NotFoundError(`Payout account missing for withdrawal ${item._id}`);
      return { withdrawalId: String(item._id), referrerName: referrer.name, referrerEmail: referrer.email, amountKobo: item.amountKobo, amountNaira: item.amountKobo / 100, bankCode: payoutAccount.bankCode, bankName: payoutAccount.bankName, accountName: payoutAccount.accountName, accountNumber: payoutAccount.accountNumber, requestedAt: item.requestedAt, earningBreakdown: item.earningBreakdown };
    });
    await audit.record({ actorId, action: "WITHDRAWAL_PAYOUT_BATCH_EXPORTED", resourceType: "Withdrawal", resourceId: "approved-batch", metadata: { count: rows.length, withdrawalIds: rows.map(row => row.withdrawalId) }, ...context });
    return rows;
  }

  // Approves a request or rejects it and appends an immutable ledger event returning reserved funds.
  async reviewWithdrawal(withdrawalId: string, approved: boolean, reason: string | undefined, actorId: string, context: Context) {
    if (!approved && !reason?.trim()) throw new BadRequestError("A rejection reason is required");
    const withdrawal = await this.transaction(async session => {
      const item = await Withdrawal.findOne({ _id: withdrawalId, status: WithdrawalStatus.REQUESTED }).session(session);
      if (!item) throw new NotFoundError("Pending withdrawal not found");
      item.status = approved ? WithdrawalStatus.APPROVED : WithdrawalStatus.REJECTED;
      item.rejectionReason = approved ? undefined : reason!.trim();
      item.reviewedBy = new Types.ObjectId(actorId);
      item.reviewedAt = new Date();
      await item.save({ session });
      if (!approved) await Earning.create([{ eventType: LedgerEventType.WITHDRAWAL_RETURNED, bucket: LedgerBucket.AVAILABLE, amountKobo: item.amountKobo, referrerId: item.referrerId, withdrawalId: item._id, earningBreakdown: item.earningBreakdown, idempotencyKey: `withdrawal-return:${item._id}`, actorId: new Types.ObjectId(actorId) }], { session });
      await audit.record({ actorId, action: approved ? "WITHDRAWAL_APPROVED" : "WITHDRAWAL_REJECTED", resourceType: "Withdrawal", resourceId: withdrawalId, metadata: { reason, amountKobo: item.amountKobo }, ...context, session });
      return item;
    });
    return withdrawal;
  }

  // Marks an approved withdrawal paid after an external transfer and records its payment reference in the ledger.
  async markWithdrawalPaid(withdrawalId: string, paymentReference: string, paidAtInput: string | undefined, actorId: string, context: Context) {
    const withdrawal = await this.transaction(async session => {
      const item = await Withdrawal.findOne({ _id: withdrawalId, status: WithdrawalStatus.APPROVED }).session(session);
      if (!item) throw new NotFoundError("Approved withdrawal not found");
      item.status = WithdrawalStatus.PAID;
      item.paymentReference = paymentReference.trim();
      item.paidAt = paidAtInput ? new Date(paidAtInput) : new Date();
      item.paidBy = new Types.ObjectId(actorId);
      await item.save({ session });
      await Earning.create([{ eventType: LedgerEventType.WITHDRAWAL_PAID, bucket: LedgerBucket.WITHDRAWN, amountKobo: item.amountKobo, referrerId: item.referrerId, withdrawalId: item._id, evidenceReference: paymentReference.trim(), idempotencyKey: `withdrawal-paid:${item._id}`, actorId: new Types.ObjectId(actorId) }], { session });
      await audit.record({ actorId, action: "WITHDRAWAL_PAID", resourceType: "Withdrawal", resourceId: withdrawalId, metadata: { paymentReference: paymentReference.trim(), amountKobo: item.amountKobo }, ...context, session });
      return item;
    });
    return withdrawal;
  }
}
