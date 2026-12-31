import { Request, Response, NextFunction } from "express";
import { successResponse } from "../../../common/response/success-response";
import { CompanyService } from "../services/company.service";

const context = (req: Request) => ({ ipAddress: req.ip, userAgent: req.get("user-agent") });

export class CompanyController {
  private service = new CompanyService();

  list = async (_req: Request, res: Response, next: NextFunction) => {
    try { successResponse(res, "Companies retrieved successfully", await this.service.list()); }
    catch (error) { next(error); }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    try { successResponse(res, "Company created successfully", await this.service.create(req.body, req.user!.userId, context(req)), 201); }
    catch (error) { next(error); }
  };

  update = async (req: Request, res: Response, next: NextFunction) => {
    try { successResponse(res, "Company updated successfully", await this.service.update(String(req.params.companyId), req.body, req.user!.userId, context(req))); }
    catch (error) { next(error); }
  };

  referralStatus = async (req: Request, res: Response, next: NextFunction) => {
    try { successResponse(res, "Company referral availability updated", await this.service.setAcceptsReferrals(String(req.params.companyId), req.body.acceptsReferrals, req.user!.userId, context(req))); }
    catch (error) { next(error); }
  };
}
