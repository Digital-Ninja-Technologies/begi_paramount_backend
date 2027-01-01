import dotenv from "dotenv";

dotenv.config();

function required(name: string): string {
  const value = process.env[name];
  if (!value || value.trim().length === 0) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function numberEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Invalid numeric environment variable: ${name}`);
  }
  return value;
}

function booleanEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (!raw) return fallback;
  return ["true", "1", "yes"].includes(raw.toLowerCase());
}

export const env = {
  NODE_ENV: process.env.NODE_ENV || "development",
  PORT: Number(process.env.APP_PORT) || 3044,

  JWT_SECRET: required("JWT_SECRET"),
  JWT_REFRESH_SECRET: required("JWT_REFRESH_SECRET"),

  MONGODB_URI: required("MONGODB_URI"),

  TIGRIS_ENDPOINT: process.env.TIGRIS_ENDPOINT || "https://t3.storage.dev",
  TIGRIS_REGION: process.env.TIGRIS_REGION || "auto",
  TIGRIS_ACCESS_KEY_ID: process.env.TIGRIS_ACCESS_KEY_ID || "",
  TIGRIS_SECRET_ACCESS_KEY: process.env.TIGRIS_SECRET_ACCESS_KEY || "",
  TIGRIS_BUCKET_NAME: process.env.TIGRIS_BUCKET_NAME || "nasas-empire-bucket",

  RESEND_API_KEY: process.env.RESEND_API_KEY || "",
  RESEND_FROM_EMAIL:
    process.env.RESEND_FROM_EMAIL ||
    "Journey Home <no-reply@mail.journeyhomeng.com>",

  FRONTEND_URL: process.env.FRONTEND_URL || "http://localhost:3000",
  SUPER_ADMIN_EMAIL: process.env.SUPER_ADMIN_EMAIL || "",
  SUPER_ADMIN_PASSWORD: process.env.SUPER_ADMIN_PASSWORD || "",
  SUPER_ADMIN_NAME: process.env.SUPER_ADMIN_NAME || "",
  PAYOUT_ACCOUNT_ENCRYPTION_KEY: process.env.PAYOUT_ACCOUNT_ENCRYPTION_KEY || "",

};

if (env.NODE_ENV === "production") {
  if (!env.FRONTEND_URL || env.FRONTEND_URL.includes("localhost")) {
    throw new Error(
      "A valid non-localhost FRONTEND_URL is required in production",
    );
  }
}
