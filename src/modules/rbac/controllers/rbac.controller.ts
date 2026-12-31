import { Request, Response, NextFunction } from "express";
import { successResponse } from "../../../common/response/success-response";
import { BadRequestError } from "../../../common/errors/BadRequestError";
import { ForbiddenError } from "../../../common/errors/ForbiddenError";
import { RbacService } from "../services/rbac.service";
import { AccountStatus, AgentApprovalStatus, ReferrerCategory } from "../../auth/models/auth.model";

const context = (req: Request) => ({ ipAddress: req.ip, userAgent: req.get("user-agent") });
export class RbacController {
  private service = new RbacService();
  permissions = async (_req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Permission catalogue retrieved", await this.service.listPermissions()); } catch (e) { next(e); } };
  roles = async (_req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Roles retrieved", await this.service.listRoles()); } catch (e) { next(e); } };
  role = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Role retrieved", await this.service.getRole(String(req.params.id))); } catch (e) { next(e); } };
  createRole = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Role created", await this.service.createRole(req.body, req.user!.userId, context(req)), 201); } catch (e) { next(e); } };
  updateRole = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Role updated", await this.service.updateRole(String(req.params.id), req.body, req.user!.userId, context(req))); } catch (e) { next(e); } };
  assignRole = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Role assigned", await this.service.assignRole(String(req.params.userId), String(req.params.roleId), req.user!.userId, context(req))); } catch (e) { next(e); } };
  revokeRole = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Role revoked", await this.service.revokeRole(String(req.params.userId), String(req.params.roleId), req.user!.userId, context(req))); } catch (e) { next(e); } };
  userRoles = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "User roles retrieved", await this.service.listUserRoles(String(req.params.userId))); } catch (e) { next(e); } };
  roleUsers = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Role users retrieved", await this.service.listRoleUsers(String(req.params.id))); } catch (e) { next(e); } };
  userSessions = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "User sessions retrieved", await this.service.listUserSessions(String(req.params.userId))); } catch (e) { next(e); } };
  revokeUserSession = async (req: Request, res: Response, next: NextFunction) => { try { successResponse(res, "Session revoked", await this.service.revokeUserSession(String(req.params.userId), String(req.params.sessionId), req.user!.userId, context(req))); } catch (e) { next(e); } };
  accountStatus = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = String(req.params.userId); const { status, reason } = req.body as { status: AccountStatus; reason?: string };
      if (!Object.values(AccountStatus).includes(status)) throw new BadRequestError("Invalid account status");
      if (userId === req.user!.userId && status === AccountStatus.SUSPENDED) throw new ForbiddenError("You cannot suspend your own account");
      successResponse(res, "Account status updated", await this.service.setAccountStatus(userId, status, reason, req.user!.userId, context(req)));
    } catch (e) { next(e); }
  };
  agentApproval = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = String(req.params.userId); const { status, reason } = req.body as { status: AgentApprovalStatus; reason?: string };
      if (![AgentApprovalStatus.APPROVED, AgentApprovalStatus.REJECTED, AgentApprovalStatus.SUSPENDED].includes(status)) throw new BadRequestError("Invalid agent approval status");
      successResponse(res, "Agent/referrer status updated", await this.service.setAgentStatus(userId, status, reason, req.user!.userId, context(req)));
    } catch (e) { next(e); }
  };

  // Sets an approved profile's public, agent, or staff classification for policy and reporting.
  agentCategory = async (req: Request, res: Response, next: NextFunction) => {
    try {
      successResponse(res, "Agent/referrer category updated", await this.service.setAgentCategory(String(req.params.userId), req.body.category as ReferrerCategory, req.user!.userId, context(req)));
    } catch (error) {
      next(error);
    }
  };
}
