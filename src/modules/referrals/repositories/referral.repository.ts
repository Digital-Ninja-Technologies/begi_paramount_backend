import mongoose, { Types } from "mongoose";
import { User } from "../../auth/models/auth.model";
import { Company } from "../../companies/models/company.model";
import { FileModel, FilePurpose, FileStatus } from "../../file/models/file.model";
import { Referral, ReferralEligibility, ReferralStatus } from "../models/referral.model";
import { ReferralEvent } from "../models/referral-event.model";
import { ReferralIdentityClaim } from "../models/referral-identity-claim.model";

export class ReferralRepository {
  // Loads an account by ID for referrer eligibility checks.
  async findUserById(id: string) { return User.findById(id); }

  // Finds an approved, verified referrer by their public referral code.
  async findEligibleReferrerByCode(code: string) {
    return User.findOne({ referralCode: code, registrationType: { $exists: true }, agentApprovalStatus: "APPROVED", accountStatus: "ACTIVE", isEmailVerified: true });
  }

  // Checks whether a generated referral code is already in use.
  async referralCodeExists(code: string) { return User.exists({ referralCode: code }); }

  // Saves generated referral profile fields.
  async saveUser(user: any) { return user.save(); }

  // Finds an active company currently accepting referrals.
  async findAcceptingCompany(filter: Record<string, unknown>) { return Company.findOne({ ...filter, isActive: true, acceptsReferrals: true }); }

  // Lists active companies currently accepting referrals.
  async listAcceptingCompanies() { return Company.find({ isActive: true, acceptsReferrals: true }).sort({ name: 1 }).lean(); }

  // Loads uploaded document records owned by the submitting referrer.
  async findOwnedUploadedDocuments(ids: string[], userId: string) {
    return FileModel.find({ _id: { $in: ids }, owner: userId, purpose: FilePurpose.DOCUMENT, status: FileStatus.UPLOADED }).select("_id originalName").lean();
  }

  // Finds the earliest eligible same-company referral matching supplied client identities.
  async findPriorReferral(companyId: Types.ObjectId, identityMatches: Record<string, unknown>[]) {
    return Referral.findOne({ companyId, eligibility: { $ne: ReferralEligibility.NOT_ELIGIBLE }, $or: identityMatches }).sort({ createdAt: 1 });
  }

  // Creates a referral, its initial events, and eligible identity reservations atomically.
  async createReferralTransaction(data: Record<string, any>, eventData: Record<string, any>[], identities: string[]) {
    const session = await mongoose.startSession();
    let created: any;

    try {
      await session.withTransaction(async () => {
        const [referral] = await Referral.create([data], { session });
        created = referral;

        if (eventData.length) await ReferralEvent.create(eventData.map(event => ({ ...event, referralId: referral._id })), { session });

        if (identities.length) {
          const claims = identities.map(identityHash => ({ companyId: data.companyId, identityHash, referralId: referral._id }));
          await ReferralIdentityClaim.create(claims, { session });
        }
      });

      return created;
    } finally {
      await session.endSession();
    }
  }

  // Finds and updates a reviewer referral in one database operation.
  async updateReferral(id: string, data: Record<string, unknown>) {
    return Referral.findByIdAndUpdate(id, { $set: data }, { new: true, runValidators: true });
  }

  // Finds the earliest competing identity reservation after a transaction collision.
  async findIdentityClaim(companyId: Types.ObjectId, identityHashes: string[]) {
    return ReferralIdentityClaim.findOne({ companyId, identityHash: { $in: identityHashes } }).sort({ createdAt: 1 });
  }

  // Lists a referrer's referrals and total count for pagination.
  async listMine(query: Record<string, unknown>, skip: number, limit: number) {
    return Promise.all([Referral.find(query).populate("companyId", "name slug").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Referral.countDocuments(query)] as const);
  }

  // Finds a referral owned by a particular referrer with company display fields.
  async findMine(referralId: string, userId: string) { return Referral.findOne({ _id: referralId, referrerId: userId }).populate("companyId", "name slug").lean(); }

  // Lists events visible to the referrer in chronological order.
  async listVisibleEvents(referralId: string) { return ReferralEvent.find({ referralId, visibleToReferrer: true }).sort({ createdAt: 1 }).lean(); }

  // Lists reviewer referrals and total count for pagination.
  async listForReview(query: Record<string, unknown>, skip: number, limit: number) {
    return Promise.all([Referral.find(query).populate("companyId", "name slug").populate("referrerId", "name email registrationType").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Referral.countDocuments(query)] as const);
  }

  // Loads a referral for reviewer display.
  async findForReview(id: string) { return Referral.findById(id).populate("companyId", "name slug").populate("referrerId", "name email registrationType").lean(); }

  // Lists all lifecycle events with actor display fields.
  async listEvents(referralId: string) { return ReferralEvent.find({ referralId }).populate("actorId", "name email").sort({ createdAt: 1 }).lean(); }

  // Loads a mutable referral document for a reviewer action.
  async findReferralDocument(id: string) { return Referral.findById(id); }

  // Persists a changed referral document.
  async saveReferral(referral: any) { return referral.save(); }

  // Adds a lifecycle event for a reviewer action.
  async createEvent(data: Record<string, unknown>) { return ReferralEvent.create(data); }

  // Checks whether a referral exists before adding a reviewer note.
  async referralExists(id: string) { return Referral.exists({ _id: id }); }
}
