import { Types } from "mongoose";
import { Company } from "../models/company.model";

export class CompanyRepository {
  // Seeds configured launch companies without replacing existing company settings.
  async seed(company: { name: string; slug: string; acceptsReferrals: boolean }) {
    return Company.updateOne({ slug: company.slug }, { $setOnInsert: { ...company, isActive: true, configuration: {}, integration: {} } }, { upsert: true });
  }

  // Lists companies in display order.
  async list() {
    return Company.find().sort({ name: 1 }).lean();
  }

  // Creates a company from validated persistence data.
  async create(data: Record<string, unknown>) {
    return Company.create(data);
  }

  // Updates company fields and returns the saved document.
  async update(id: string, data: Record<string, unknown>) {
    return Company.findByIdAndUpdate(id, { $set: data }, { new: true, runValidators: true }).lean();
  }

  // Finds an active company accepting referrals by the supplied filter.
  async findAccepting(filter: Record<string, unknown>) {
    return Company.findOne({ ...filter, isActive: true, acceptsReferrals: true });
  }

  // Lists companies currently accepting referrals.
  async listAccepting() {
    return Company.find({ isActive: true, acceptsReferrals: true }).sort({ name: 1 }).lean();
  }
}
