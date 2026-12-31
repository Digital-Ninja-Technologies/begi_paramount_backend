import { UserRepository } from "../repositories/auth.repository";
import {
  AddAdminDto,
  AdminResponseDto,
  AuthResponseDto,
  ChangePasswordDto,
  ChangePasswordResponse,
  LoginDto,
  SignupDto,
} from "../dto/auth.dto";
import type { UpdateProfileDto } from "../validators/auth.validator";
import { UnauthorizedError } from "../../../common/errors/UnauthorizedError";
import { NotFoundError } from "../../../common/errors/NotFoundError";
import { ConflictError } from "../../../common/errors/ConflictError";
import { ForbiddenError } from "../../../common/errors/ForbiddenError";
import { BadRequestError } from "../../../common/errors/BadRequestError";
import { comparePassword, hashPassword } from "../../../common/utils/password";
import { generateAccessToken, generateRefreshToken } from "../../../common/utils/jwt";
import { AccountStatus, AgentApprovalStatus, IUser, PartnerCompany, ReferrerCategory, User, UserRole } from "../models/auth.model";
import { UserSession } from "../models/session.model";
import { createHash, randomBytes } from "crypto";
import { env } from "../../../config/application";
import jwt from "jsonwebtoken";
import mongoose, { Types } from "mongoose";
import { SignupResponseDto } from "../dto/auth.dto";
import { emailVerificationTemplate } from "../templates/email-verification.template";
import { passwordResetTemplate } from "../templates/password-reset.template";
import { EmailService } from "../../../common/services/email.service";
import {
  PageOptions,
  pageResult,
  PaginatedResult,
} from "../../../common/utils/pagination";

export class AuthService {
  private userRepo: UserRepository;

  constructor() {
    this.userRepo = new UserRepository();
  }

  // Build the requested result.
  private async buildAuthResponse(user: IUser, sessionId: string, refreshToken: string): Promise<AuthResponseDto> {
    const isSuperAdmin = Boolean(
      user.isSuperAdmin || user.role === UserRole.SUPER_ADMIN,
    );
    // Stores the result of generateAccessToken in token.
    const token = generateAccessToken({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      isSuperAdmin,
      tokenVersion: user.tokenVersion || 0,
      sessionId,
    });

    return {
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        role: user.role,
        isSuperAdmin,
        organization: user.organization,
        phoneNumber: user.phoneNumber,
        registrationType: user.registrationType,
        referrerCategory: user.referrerCategory,
        referralCode: user.referralCode,
        companyAccess: user.companyAccess,
      },
      token,
      refreshToken,
      sessionId,
    };
  }

  // Registers a new user
  async signup(dto: SignupDto): Promise<SignupResponseDto> {
    // check if user exists
    const existing = await this.userRepo.findByEmail(dto.email);
    if (existing) {
      throw new ConflictError("User with this email already exists");
    }

    // Password is optional in the signup form. When omitted, keep a secure
    // unexposed credential until the user sets one through password reset.
    const passwordHash = await hashPassword(dto.password || randomBytes(32).toString("hex"));

    // Assign each agent/referrer a portable code that works across company websites.
    let referralCode = `BEGI${randomBytes(6).toString("hex").toUpperCase()}`;
    while (await User.exists({ referralCode })) {
      referralCode = `BEGI${randomBytes(6).toString("hex").toUpperCase()}`;
    }
    // Customers and covered persons can sign up; administrative roles cannot be self-assigned
    const safeRole =
      dto.role === UserRole.COVERED_PERSON
        ? UserRole.COVERED_PERSON
        : UserRole.CUSTOMER;

    // create the user
    const user = await this.userRepo.create({
      email: dto.email.toLowerCase(),
      passwordHash,
      role: safeRole,
      isSuperAdmin: false,
      name: dto.name.trim(),
      phoneNumber: dto.phoneNumber.trim(),
      organization: dto.organization?.trim() || undefined,
      registrationType: dto.registrationType,
      referrerCategory: dto.registrationType === "AGENT" ? ReferrerCategory.AGENT : ReferrerCategory.PUBLIC,
      agentApprovalStatus: AgentApprovalStatus.PENDING,
      companyAccess: Object.values(PartnerCompany),
      referralTermsAcceptedAt: new Date(),
      referralCode,
      isEmailVerified: false,
    });

    // Send the required email verification link; the account stays unable to use protected APIs until verified.
    await this.sendEmailVerification(user);

    return {
      message: "Account created. Verify your email and wait for admin approval before submitting referrals.",
      email: user.email,
    };
  }

  // Authenticates a user and returns the  session data.
  async login(loginData: LoginDto, metadata: { ipAddress?: string; userAgent?: string; deviceInfo?: string } = {}): Promise<AuthResponseDto> {
    const user = await this.userRepo.findByEmail(loginData.email);

    if (!user || !user.passwordHash) {
      throw new UnauthorizedError("Invalid email or password");
    }

    const isMatch = await comparePassword(
      loginData.password,
      user.passwordHash,
    );
    if (!isMatch) {
      throw new UnauthorizedError("Invalid email or password");
    }
    if (user.isEmailVerified === false)
      throw new UnauthorizedError("Verify your email before logging in");
    if (user.accountStatus === AccountStatus.SUSPENDED) throw new ForbiddenError("Account is suspended");

    const sessionId = new Types.ObjectId().toString();
    const refreshToken = generateRefreshToken(sessionId);
    await UserSession.create({ _id: sessionId, userId: user._id, tokenHash: this.hashToken(refreshToken), expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), lastActivityAt: new Date(), ...metadata });
    return this.buildAuthResponse(user, sessionId, refreshToken);
  }

  async refresh(refreshToken: string): Promise<AuthResponseDto> {
    let payload: { sessionId?: string; type?: string };
    try { payload = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as typeof payload; }
    catch { throw new UnauthorizedError("Invalid or expired refresh token"); }
    if (!payload.sessionId || payload.type !== "refresh") throw new UnauthorizedError("Invalid refresh token");
    const session = await UserSession.findById(payload.sessionId).select("+tokenHash +previousTokenHashes");
    if (!session || session.revokedAt || session.expiresAt <= new Date()) throw new UnauthorizedError("Session expired or revoked");
    const presentedHash = this.hashToken(refreshToken);
    if (session.tokenHash !== presentedHash) {
      if (session.previousTokenHashes.includes(presentedHash)) {
        session.revokedAt = new Date(); await session.save();
        throw new UnauthorizedError("Refresh token reuse detected; session revoked");
      }
      throw new UnauthorizedError("Invalid refresh token");
    }
    const user = await this.userRepo.findById(session.userId.toString());
    if (!user || user.accountStatus === AccountStatus.SUSPENDED || user.isEmailVerified === false) throw new UnauthorizedError("Account is not eligible to refresh");
    const nextRefresh = generateRefreshToken(session.id);
    const rotated = await UserSession.findOneAndUpdate({ _id: session._id, tokenHash: presentedHash, revokedAt: { $exists: false }, expiresAt: { $gt: new Date() } }, { $addToSet: { previousTokenHashes: presentedHash }, $set: { tokenHash: this.hashToken(nextRefresh), lastActivityAt: new Date() } }, { new: true });
    if (!rotated) {
      await UserSession.updateOne({ _id: session._id, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
      throw new UnauthorizedError("Refresh token has already been used; session revoked");
    }
    const token = generateAccessToken({ userId: user._id.toString(), email: user.email, role: user.role, isSuperAdmin: Boolean(user.isSuperAdmin || user.role === UserRole.SUPER_ADMIN), tokenVersion: user.tokenVersion || 0, sessionId: session.id });
    return { user: { id: user._id, email: user.email, name: user.name, role: user.role, isSuperAdmin: Boolean(user.isSuperAdmin || user.role === UserRole.SUPER_ADMIN), organization: user.organization, phoneNumber: user.phoneNumber, registrationType: user.registrationType, referrerCategory: user.referrerCategory, referralCode: user.referralCode, companyAccess: user.companyAccess }, token, refreshToken: nextRefresh, sessionId: session.id };
  }

  async listSessions(userId: string) {
    return UserSession.find({ userId, revokedAt: { $exists: false }, expiresAt: { $gt: new Date() } }).select("createdAt lastActivityAt expiresAt ipAddress userAgent deviceInfo").sort({ lastActivityAt: -1 }).lean();
  }
  async revokeSession(userId: string, sessionId: string, actorId = userId, context: { ipAddress?: string; userAgent?: string } = {}) {
    const session = await UserSession.findOneAndUpdate({ _id: sessionId, userId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } }, { new: true });
    if (!session) throw new NotFoundError("Active session not found");
    await new (await import("../../audit/services/audit-log.service")).AuditLogService().record({ actorId, action: "SESSION_REVOKED", resourceType: "UserSession", resourceId: sessionId, metadata: { userId }, ...context });
    return { sessionId, revoked: true };
  }
  async revokeAllSessions(userId: string, actorId = userId, context: { ipAddress?: string; userAgent?: string } = {}) {
    const result = await UserSession.updateMany({ userId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
    await new (await import("../../audit/services/audit-log.service")).AuditLogService().record({ actorId, action: "SESSIONS_REVOKED", resourceType: "User", resourceId: userId, metadata: { revokedCount: result.modifiedCount }, ...context });
    return { revokedCount: result.modifiedCount };
  }
  async logout(userId: string, sessionId?: string, context: { ipAddress?: string; userAgent?: string } = {}) {
    if (sessionId) {
      const result = await UserSession.updateOne({ _id: sessionId, userId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
      if (result.modifiedCount) await new (await import("../../audit/services/audit-log.service")).AuditLogService().record({ actorId: userId, action: "SESSION_REVOKED", resourceType: "UserSession", resourceId: sessionId, metadata: { userId, reason: "logout" }, ...context });
    }
    return { message: "Logged out successfully" };
  }

  // Creates an administrator account
  async addAdmin(dto: AddAdminDto): Promise<AdminResponseDto> {
    const existing = await this.userRepo.findByEmail(dto.email);
    if (existing) {
      throw new ConflictError("Admin with this email already exists");
    }

    const passwordHash = await hashPassword(dto.password);
    const name =
      dto.name && dto.name.trim().length > 0
        ? dto.name.trim()
        : dto.email.split("@")[0];

    const newAdmin = await this.userRepo.create({
      email: dto.email.toLowerCase(),
      passwordHash,
      role: UserRole.ADMIN,
      isSuperAdmin: false,
      name,
    });

    return {
      id: newAdmin._id,
      email: newAdmin.email,
      name: newAdmin.name,
      role: newAdmin.role,
      isSuperAdmin: newAdmin.isSuperAdmin,
      createdAt: newAdmin.createdAt,
    };
  }

  // Removes the selected administrator account.
  async deleteAdmin(
    adminId: string,
    requesterId: string,
  ): Promise<{ id: string; email: string }> {
    // check if the person is trying to delete their account
    if (adminId === requesterId) {
      throw new ForbiddenError("You cannot delete your own account");
    }

    const targetAdmin = await this.userRepo.findById(adminId);
    if (!targetAdmin) {
      throw new NotFoundError("Admin not found");
    }

    // prevenets super admin from being deleted
    if (targetAdmin.isSuperAdmin || targetAdmin.role === UserRole.SUPER_ADMIN) {
      throw new ForbiddenError("Super Admin account cannot be deleted");
    }

    await this.userRepo.deleteById(adminId);

    return {
      id: targetAdmin._id.toString(),
      email: targetAdmin.email,
    };
  }

  // Validates the password change and saves the new password.
  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<ChangePasswordResponse> {
    const user = await this.userRepo.findById(userId);

    if (!user) {
      throw new NotFoundError("User not found");
    }

    const correctPasswrd = await comparePassword(
      dto.currentPassword,
      user.passwordHash,
    );

    if (!correctPasswrd) {
      throw new BadRequestError("Current password is incorrect");
    }

    const newPasswordHash = await hashPassword(dto.newPassword);

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        user.passwordHash = newPasswordHash;
        user.tokenVersion = (user.tokenVersion || 0) + 1;
        await user.save({ session });
        await UserSession.updateMany({ userId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } }, { session });
      });
    } finally { await session.endSession(); }

    return {
      message: "Password changed successfully",
    };
  }

  // Returns the administrator accounts.
  async getAdmins(): Promise<AdminResponseDto[]> {
    const admins = await this.userRepo.findAllAdmins();

    return admins.map((admin) => ({
      id: admin._id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
      isSuperAdmin: Boolean(
        admin.isSuperAdmin || admin.role === UserRole.SUPER_ADMIN,
      ),
      createdAt: admin.createdAt,
    }));
  }

  // Returns the customer accounts.
  async getCustomers(
    options: PageOptions,
    filters: { search?: string; emailVerified?: boolean },
  ): Promise<PaginatedResult<IUser>> {
    const [items, total] = await this.userRepo.findAllCustomers(
      options,
      filters,
    );
    return pageResult(items, total, options);
  }

  async getProfile(userId: string) {
    const user = await this.userRepo.findById(userId);
    if (!user) throw new NotFoundError("User not found");
    return {
      id: user._id,
      email: user.email,
      name: user.name,
      phoneNumber: user.phoneNumber,
      role: user.role,
      isSuperAdmin: user.isSuperAdmin,
      isEmailVerified: user.isEmailVerified,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      notificationPreferences: user.notificationPreferences,
      organization: user.organization,
      companyAccess: user.companyAccess,
      accountStatus: user.accountStatus,
      registrationType: user.registrationType,
      referrerCategory: user.referrerCategory,
      referralCode: user.referralCode,
      agentApprovalStatus: user.agentApprovalStatus,
    };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const updates: Partial<IUser> = {};
    if (dto.name !== undefined) updates.name = dto.name;
    if (dto.phoneNumber !== undefined) updates.phoneNumber = dto.phoneNumber;
    const user = await this.userRepo.update(userId, updates);
    if (!user) throw new NotFoundError("User not found");
    return this.getProfile(userId);
  }

  async updateNotificationPreferences(userId: string, preferences: IUser["notificationPreferences"]) {
    const user = await this.userRepo.update(userId, { notificationPreferences: preferences });
    if (!user) throw new NotFoundError("User not found");
    return user.notificationPreferences;
  }

  async closeAccount(userId: string, password: string) {
    const user = await this.userRepo.findById(userId);
    if (!user || !(await comparePassword(password, user.passwordHash))) throw new BadRequestError("Password is incorrect");
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await UserSession.updateMany({ userId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } }, { session });
        await User.deleteOne({ _id: userId }, { session });
      });
    } finally { await session.endSession(); }
    return { message: "Account deleted successfully" };
  }

  async verifyEmail(token: string): Promise<{ message: string }> {
    const user = await this.userRepo.findEmailVerificationToken(
      this.hashToken(token),
    );
    if (!user)
      throw new BadRequestError("Verification link is invalid or expired");
    user.isEmailVerified = true;
    user.emailVerificationTokenHash = undefined;
    user.emailVerificationExpiresAt = undefined;
    await user.save();
    return { message: "Email verified successfully" };
  }

  async resendVerification(email: string): Promise<{ message: string }> {
    const user = await this.userRepo.findByEmail(email);
    if (user && user.isEmailVerified === false)
      await this.sendEmailVerification(user);
    return {
      message: "If the account needs verification, a new link has been sent",
    };
  }

  async requestPasswordReset(email: string): Promise<{ message: string }> {
    const user = await this.userRepo.findByEmail(email);

    if (user) {
      const token = randomBytes(32).toString("hex");

      user.passwordResetTokenHash = this.hashToken(token);

      user.passwordResetExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
      await user.save();

      const url = `${env.FRONTEND_URL.replace(/\/$/, "")}/reset-password?token=${encodeURIComponent(token)}`;

      await new EmailService().sendEmail(
        user.email,
        "Reset your Journey Home password",
        passwordResetTemplate(user.name, url),
      );
    }
    return {
      message:
        "If an account exists for that email, password reset instructions have been sent",
    };
  }

  async resetPassword(
    token: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    const user = await this.userRepo.findPasswordResetToken(
      this.hashToken(token),
    );
    if (!user)
      throw new BadRequestError("Password reset link is invalid or expired");
    user.passwordHash = await hashPassword(newPassword);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpiresAt = undefined;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await user.save({ session });
        await UserSession.updateMany({ userId: user._id, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } }, { session });
      });
    } finally { await session.endSession(); }
    return { message: "Password reset successfully" };
  }

  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  private async sendEmailVerification(user: IUser): Promise<void> {
    const token = randomBytes(32).toString("hex");
    user.emailVerificationTokenHash = this.hashToken(token);

    user.emailVerificationExpiresAt = new Date(
      Date.now() + 24 * 60 * 60 * 1000,
    );

    await user.save();
    const url = `${env.FRONTEND_URL.replace(/\/$/, "")}/verify-email?token=${encodeURIComponent(token)}`;


    await new EmailService().sendEmail(
      user.email,
      "Verify your Journey Home email",
      emailVerificationTemplate(user.name, url),
    );
  }
}
