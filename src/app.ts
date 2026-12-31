import dotenv from "dotenv";

dotenv.config();

import "express-async-errors";

import express from "express";

import cors from "cors";

import helmet from "helmet";

// import compression from "compression";

import cookieParser from "cookie-parser";

import { errorHandler } from "./api/middlewares/error.middleware";
import router from "./api/routes";
import { createRateLimiter } from "./api/middlewares/rateLimit";
import { env } from "./config/application";
import openApiRoutes from "./core/openapi/routes";
import { Company } from "./modules/companies/models/company.model";

declare global {
  namespace Express {
    interface Request {
      rawBody?: Buffer;
    }
  }
}

const app = express();

// Render terminates requests at its proxy/load balancer; trust the nearest proxy so rate limiting can read client IPs.
app.set("trust proxy", 1);

// | Global Middlewares
const allowedOrigins = [
  env.FRONTEND_URL,
  "http://localhost:5173",
].filter(Boolean);

let companyOriginCache = new Set<string>();
let companyOriginCacheExpiresAt = 0;

// Loads configured active company website origins into a short-lived cache for public referral API CORS checks.
async function getCompanyWebsiteOrigins(): Promise<Set<string>> {
  if (Date.now() < companyOriginCacheExpiresAt) {
    return companyOriginCache;
  }

  const companies = await Company.find({ isActive: true, acceptsReferrals: true, websiteUrl: { $exists: true, $ne: "" } }).select("websiteUrl").lean();
  const origins = new Set<string>();

  for (const company of companies) {
    try {
      origins.add(new URL(company.websiteUrl!).origin);
    } catch {
      // Invalid or incomplete company URLs are ignored until an admin corrects them.
    }
  }

  companyOriginCache = origins;
  companyOriginCacheExpiresAt = Date.now() + 60_000;

  return origins;
}

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      void getCompanyWebsiteOrigins().then(origins => {
        callback(null, origins.has(origin));
      }).catch(error => {
        callback(error as Error, false);
      });
    },
    credentials: true,
  }),
);

// Swagger UI and Scalar serve inline UI bootstrapping scripts, so mount those
// endpoints before Helmet's restrictive default Content-Security-Policy.
app.use("/api", openApiRoutes);

app.use(helmet());

// app.use(compression());

app.use(cookieParser());

app.use(express.json({
  verify: (req, _res, buf) => {
    (req as express.Request).rawBody = Buffer.from(buf);
  },
}));

app.use(express.urlencoded({ extended: true }));

// routes
app.use("/api/v1", createRateLimiter(600, 15 * 60 * 1000));
app.use("/api/v1", router);

// 404 handler
app.use("*", (req, res) => {

    res.status(404).json({

        success: false,

        message: "Route not found."

    });

});

// global error handler
app.use(errorHandler);

export default app;
