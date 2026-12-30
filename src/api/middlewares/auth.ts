import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { Types } from "mongoose";
import { env } from "../../config/application";
import { User } from "../../modules/auth/models/auth.model";
import { UserRole } from "../../modules/auth/models/auth.model";
import { logger } from "../../common/logger/logger";
import { UserSession } from "../../modules/auth/models/session.model";
import { AccountStatus } from "../../modules/auth/models/auth.model";

// Extend Express Request to include user
declare global {
  namespace Express {
    interface Request {
      user?: {
        userId: string;
        email: string;
        role: UserRole;
        isSuperAdmin?: boolean;
        sessionId?: string;
      };
    }
  }
}

export interface TokenPayload {
  userId: string;
  email: string;
  role: UserRole;
  isSuperAdmin?: boolean;
  tokenVersion?: number;
  sessionId?: string;
}

interface AuthenticatedUser {
  _id: Types.ObjectId;
  role: UserRole;
  email: string;
  isSuperAdmin: boolean;
  isEmailVerified: boolean;
  accountStatus: AccountStatus;
  tokenVersion?: number;
}

export async function authRequired(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    res.status(401).json({ success: false, message: "Token not found" });
    return;
  }

  if (!authHeader.startsWith("Bearer ")) {
    res
      .status(401)
      .json({ success: false, message: "Invalid authorization format" });
    return;
  }

  const token = authHeader.substring(7);
  if (!token) {
    res.status(401).json({ success: false, message: "Token not found" });
    return;
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as TokenPayload;
    const user: AuthenticatedUser | null = await User.findById(decoded.userId)
      .select("_id role email isSuperAdmin isEmailVerified tokenVersion accountStatus")
      .lean();

    if (!user) {
      res.status(401).json({ success: false, message: "User not found" });
      return;
    }
    if (user.accountStatus === AccountStatus.SUSPENDED) {
      res.status(403).json({ success: false, message: "Account is suspended" });
      return;
    }
    if ((decoded.tokenVersion ?? 0) !== (user.tokenVersion || 0)) {
      res.status(401).json({ success: false, message: "Session expired; please log in again" });
      return;
    }
    if (user.isEmailVerified === false) {
      res.status(403).json({ success: false, message: "Verify your email before accessing protected resources" });
      return;
    }
    if (decoded.sessionId) {
      const session = await UserSession.exists({ _id: decoded.sessionId, userId: user._id, revokedAt: { $exists: false }, expiresAt: { $gt: new Date() } });
      if (!session) { res.status(401).json({ success: false, message: "Session expired or revoked" }); return; }
      await UserSession.updateOne({ _id: decoded.sessionId }, { $set: { lastActivityAt: new Date() } });
    }

    req.user = {
      userId: decoded.userId,
      email: user.email,
      role: user.role,
      isSuperAdmin: Boolean(user.isSuperAdmin || user.role === UserRole.SUPER_ADMIN),
      sessionId: decoded.sessionId,
    };
    next();
  } catch (error) {
    logger.warn({ err: error }, "JWT verification failed");
    res.status(401).json({ success: false, message: "Invalid token" });
  }
}

export function authorize(permission: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) { res.status(401).json({ success: false, message: "Unauthorized" }); return; }
    try {
      const { RbacService } = await import("../../modules/rbac/services/rbac.service");
      const permissions = await new RbacService().resolvePermissions(req.user.userId);
      if (!permissions.has(permission)) { res.status(403).json({ success: false, message: "Insufficient permissions" }); return; }
      next();
    } catch (error) { next(error); }
  };
}

export function requireRole(roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }
    const hasPermission =
      roles.includes(req.user.role) ||
      req.user.isSuperAdmin ||
      req.user.role === UserRole.SUPER_ADMIN;
    if (!hasPermission) {
      res
        .status(403)
        .json({ success: false, message: "Insufficient permissions" });
      return;
    }
    next();
  };
}

export function requireSuperAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    res.status(401).json({ success: false, message: "Unauthorized" });
    return;
  }
  if (!req.user.isSuperAdmin && req.user.role !== UserRole.SUPER_ADMIN) {
    res
      .status(403)
      .json({ success: false, message: "Unauthorized to perform action" });
    return;
  }
  next();
}

export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    res.status(401).json({ success: false, message: "Unauthorized" });
    return;
  }
  if (req.user.role !== UserRole.ADMIN && req.user.role !== UserRole.SUPER_ADMIN) {
    res
      .status(403)
      .json({ success: false, message: "Unauthorized to perform action" });
    return;
  }
  next();
}
