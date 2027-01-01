# Begi Group Digital Platforms

## Payout account encryption

Set `PAYOUT_ACCOUNT_ENCRYPTION_KEY` in the application environment before enabling payout account changes. The value must be a securely generated 32-byte key encoded as 64 hexadecimal characters or base64. Keep the same key available across deployments and backups; payout account records encrypted with a prior key cannot be read after key rotation unless they are re-encrypted first.

Withdrawal constraints are stored in the platform settings record. The initial values are a ₦20,000 minimum withdrawal, a 14-day commission holding period, a 90-day referral-link duration, and a 48-hour pause after payout account changes.
