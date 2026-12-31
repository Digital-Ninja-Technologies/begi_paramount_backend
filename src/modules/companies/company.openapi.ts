import { z } from "zod";
import { bearer, jsonBody, registry, standardResponses, successResponse } from "../../core/openapi/registry";
import { CompanyReferralStatusValidator, CreateCompanyValidator, UpdateCompanyValidator } from "./validators/company.validator";

const companyParams = z.object({ companyId: z.string() });
const secured = { security: bearer, responses: standardResponses(undefined, true) };
const createdResponses = {
  201: { description: "Company created.", content: { "application/json": { schema: successResponse() } } },
  ...standardResponses(undefined, true),
};

registry.registerPath({ method: "get", path: "/admin/companies", tags: ["Company Management"], summary: "List configured companies", description: "Super admin only.", ...secured });
registry.registerPath({ method: "post", path: "/admin/companies", tags: ["Company Management"], summary: "Create a company", description: "Super admin only.", security: bearer, request: { body: jsonBody(CreateCompanyValidator) }, responses: createdResponses });
registry.registerPath({ method: "patch", path: "/admin/companies/{companyId}", tags: ["Company Management"], summary: "Update company details or configuration", description: "Super admin only.", security: bearer, request: { params: companyParams, body: jsonBody(UpdateCompanyValidator) }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "patch", path: "/admin/companies/{companyId}/referral-status", tags: ["Company Management"], summary: "Enable or disable referrals for a company", description: "Super admin only.", security: bearer, request: { params: companyParams, body: jsonBody(CompanyReferralStatusValidator) }, responses: standardResponses(undefined, true) });
