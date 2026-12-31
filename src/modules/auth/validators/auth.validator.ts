import { z } from 'zod';
import { RegistrationType, UserRole } from '../models/auth.model';

export const LoginValidator = z.object({
  email: z.string().email('Invalid email format').min(1, 'Email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export type LoginValidation = z.infer<typeof LoginValidator>;

export const AddAdminValidator = z.object({
  email: z.string().email('Invalid email format').min(1, 'Email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().trim().optional(),
});

export type AddAdminValidation = z.infer<typeof AddAdminValidator>;

export const SignupValidator = z.object({
  email: z.string().email('Invalid email format').min(1, 'Email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters').optional(),
  name: z.string().trim().min(2, 'Name is required'),
  organization: z.string().trim().max(160).optional().or(z.literal("")),
  phoneNumber: z.string().trim().min(5, 'Phone number is required').max(30),
  registrationType: z.nativeEnum(RegistrationType),
  acceptedReferralTerms: z.literal(true, { errorMap: () => ({ message: "You must accept the referral terms" }) }),
  role: z.enum([UserRole.CUSTOMER, UserRole.COVERED_PERSON]).default(UserRole.CUSTOMER),
}).strict();

export type SignupValidation = z.infer<typeof SignupValidator>;

export const EmailTokenValidator = z.object({ token: z.string().min(32) });
export const EmailAddressValidator = z.object({ email: z.string().email() });
export const PasswordResetValidator = z.object({ token: z.string().min(32), newPassword: z.string().min(8) });


export const UpdateProfileValidator = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phoneNumber: z.string().trim().min(5).max(30).optional(),
}).strict().refine((data) => data.name !== undefined || data.phoneNumber !== undefined, {
  message: "At least one profile field must be provided",
});
export type UpdateProfileDto = z.infer<typeof UpdateProfileValidator>;
export const CloseAccountValidator = z.object({ password: z.string().min(1) });
export const RefreshTokenValidator = z.object({ refreshToken: z.string().min(20) });

export const ChangePasswordValidator = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(6, 'Password must be at least 6 characters'),
});

export type ChangePasswordValidation = z.infer<typeof ChangePasswordValidator>;
