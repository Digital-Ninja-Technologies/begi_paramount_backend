import mongoose, { Types } from "mongoose";
import { BadRequestError } from "../../../common/errors/BadRequestError";
import { ConflictError } from "../../../common/errors/ConflictError";
import { NotFoundError } from "../../../common/errors/NotFoundError";
import { AuditLogService } from "../../audit/services/audit-log.service";
import { AccountStatus, AgentApprovalStatus, User } from "../../auth/models/auth.model";
import { env } from "../../../config/application";
import { Earning, LedgerBucket, LedgerEventType } from "../../earnings/models/earning.model";
import { Withdrawal, WithdrawalStatus } from "../models/withdrawal.model";

type Context = { ipAddress?: string; userAgent?: string };
const audit = new AuditLogService();

function nairaToKobo(value: number) { return Math.round(value * 100); }

export class WithdrawalService {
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
    const minimumKobo = env.MIN_WITHDRAWAL_NAIRA * 100;
    if (amountKobo < minimumKobo) throw new BadRequestError(`Withdrawal minimum is ${minimumKobo / 100} naira`);
    const result = await this.transaction(async session => {
      const open = await Withdrawal.exists({ referrerId, status: { $in: [WithdrawalStatus.REQUESTED, WithdrawalStatus.APPROVED] } }).session(session);
      if (open) throw new ConflictError("You already have an open withdrawal request");
      const entries = await Earning.find({ referrerId }).session(session).lean();
      const availableKobo = this.calculateAvailable(entries);
      if (amountKobo > availableKobo) throw new BadRequestError("Withdrawal amount exceeds available earnings");
      const [withdrawal] = await Withdrawal.create([{ referrerId: new Types.ObjectId(referrerId), amountKobo }], { session });
      await Earning.create([{ eventType: LedgerEventType.WITHDRAWAL_RESERVED, bucket: LedgerBucket.RESERVED, amountKobo, referrerId: new Types.ObjectId(referrerId), withdrawalId: withdrawal._id, idempotencyKey: `withdrawal-reserve:${withdrawal._id}`, actorId: new Types.ObjectId(actorId) }], { session });
      return withdrawal;
    });
    await audit.record({ actorId, action: "WITHDRAWAL_REQUESTED", resourceType: "Withdrawal", resourceId: String(result._id), metadata: { amountKobo }, ...context });
    return result;
  }

  // Lists all withdrawal requests for finance or the signed-in referrer's own payout history.
  async listWithdrawals(referrerId?: string) {
    if (referrerId) await this.ensureReferrer(referrerId);
    return Withdrawal.find(referrerId ? { referrerId } : {}).populate("referrerId", "name email").sort({ requestedAt: -1 }).lean();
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
      if (!approved) await Earning.create([{ eventType: LedgerEventType.WITHDRAWAL_RETURNED, bucket: LedgerBucket.AVAILABLE, amountKobo: item.amountKobo, referrerId: item.referrerId, withdrawalId: item._id, idempotencyKey: `withdrawal-return:${item._id}`, actorId: new Types.ObjectId(actorId) }], { session });
      return item;
    });
    await audit.record({ actorId, action: approved ? "WITHDRAWAL_APPROVED" : "WITHDRAWAL_REJECTED", resourceType: "Withdrawal", resourceId: withdrawalId, metadata: { reason, amountKobo: withdrawal.amountKobo }, ...context });
    return withdrawal;
  }

  // Marks an approved withdrawal paid after an external transfer and records its payment reference in the ledger.
  async markWithdrawalPaid(withdrawalId: string, paymentReference: string, actorId: string, context: Context) {
    const withdrawal = await this.transaction(async session => {
      const item = await Withdrawal.findOne({ _id: withdrawalId, status: WithdrawalStatus.APPROVED }).session(session);
      if (!item) throw new NotFoundError("Approved withdrawal not found");
      item.status = WithdrawalStatus.PAID;
      item.paymentReference = paymentReference.trim();
      item.paidAt = new Date();
      item.paidBy = new Types.ObjectId(actorId);
      await item.save({ session });
      await Earning.create([{ eventType: LedgerEventType.WITHDRAWAL_PAID, bucket: LedgerBucket.WITHDRAWN, amountKobo: item.amountKobo, referrerId: item.referrerId, withdrawalId: item._id, evidenceReference: paymentReference.trim(), idempotencyKey: `withdrawal-paid:${item._id}`, actorId: new Types.ObjectId(actorId) }], { session });
      return item;
    });
    await audit.record({ actorId, action: "WITHDRAWAL_PAID", resourceType: "Withdrawal", resourceId: withdrawalId, metadata: { paymentReference, amountKobo: withdrawal.amountKobo }, ...context });
    return withdrawal;
  }
}
