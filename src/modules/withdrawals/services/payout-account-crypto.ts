import crypto from "crypto";
import { env } from "../../../config/application";

export type PayoutDetails = { bankCode: string; bankName: string; accountName: string; accountNumber: string };
export type EncryptedPayoutDetails = { encryptedDetails: string; iv: string; authTag: string };

// Encrypts payout details with AES-256-GCM using a deployment-managed 32-byte key.
export function encryptPayoutDetails(details: PayoutDetails): EncryptedPayoutDetails {
  const rawKey = env.PAYOUT_ACCOUNT_ENCRYPTION_KEY;
  if (!rawKey) throw new Error("PAYOUT_ACCOUNT_ENCRYPTION_KEY must be configured before payout accounts can be saved");
  const key = /^[a-f\d]{64}$/i.test(rawKey) ? Buffer.from(rawKey, "hex") : Buffer.from(rawKey, "base64");
  if (key.length !== 32) throw new Error("PAYOUT_ACCOUNT_ENCRYPTION_KEY must encode exactly 32 bytes");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encryptedDetails = Buffer.concat([cipher.update(JSON.stringify(details), "utf8"), cipher.final()]).toString("base64");
  return { encryptedDetails, iv: iv.toString("base64"), authTag: cipher.getAuthTag().toString("base64") };
}

// Decrypts payout details only for the owning referrer or the audited finance payout export.
export function decryptPayoutDetails(record: { encryptedDetails: string; iv: string; authTag: string }): PayoutDetails {
  const rawKey = env.PAYOUT_ACCOUNT_ENCRYPTION_KEY;
  if (!rawKey) throw new Error("PAYOUT_ACCOUNT_ENCRYPTION_KEY must be configured before payout accounts can be read");
  const key = /^[a-f\d]{64}$/i.test(rawKey) ? Buffer.from(rawKey, "hex") : Buffer.from(rawKey, "base64");
  if (key.length !== 32) throw new Error("PAYOUT_ACCOUNT_ENCRYPTION_KEY must encode exactly 32 bytes");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(record.iv, "base64"));
  decipher.setAuthTag(Buffer.from(record.authTag, "base64"));
  const plaintext = Buffer.concat([decipher.update(Buffer.from(record.encryptedDetails, "base64")), decipher.final()]).toString("utf8");
  return JSON.parse(plaintext) as PayoutDetails;
}

// Masks a Nigerian account number while retaining only its final four digits for normal screens.
export function maskAccountNumber(accountNumber: string): string {
  return `******${accountNumber.slice(-4)}`;
}
