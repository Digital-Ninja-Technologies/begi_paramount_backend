import { z } from "zod";
import { bearer, jsonBody, registry, standardResponses } from "../../core/openapi/registry";
import { CommissionRuleValidator, EarningReversalValidator, PaymentConfirmationValidator } from "./validators/earnings.validator";

const secured = { security: bearer, responses: standardResponses(undefined, true) };
const ruleParams = z.object({ ruleId: z.string() });
const referralParams = z.object({ referralId: z.string() });
const earningParams = z.object({ earningId: z.string() });

registry.registerPath({ method: "get", path: "/earnings/commission-rules", tags: ["Earnings"], summary: "List versioned commission rules", ...secured });
registry.registerPath({ method: "get", path: "/earnings/commission-rules/options", tags: ["Earnings"], summary: "List participating companies and configured services", ...secured });
registry.registerPath({ method: "post", path: "/earnings/commission-rules", tags: ["Earnings"], summary: "Create a new commission rule version", security: bearer, request: { body: jsonBody(CommissionRuleValidator) }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "post", path: "/earnings/commission-rules/{ruleId}/end", tags: ["Earnings"], summary: "End an active commission rule", security: bearer, request: { params: ruleParams }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "get", path: "/earnings/mine", tags: ["Earnings"], summary: "Get reconstructed earnings totals and transaction history", ...secured });
registry.registerPath({ method: "post", path: "/earnings/admin/referrals/{referralId}/payments", tags: ["Earnings"], summary: "Confirm a referred invoice payment idempotently", security: bearer, request: { params: referralParams, body: jsonBody(PaymentConfirmationValidator) }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "post", path: "/earnings/admin/release-due", tags: ["Earnings"], summary: "Release earnings past their holding period", ...secured });
registry.registerPath({ method: "post", path: "/earnings/admin/{earningId}/reverse", tags: ["Earnings"], summary: "Reverse an earning after refund or invalidation", security: bearer, request: { params: earningParams, body: jsonBody(EarningReversalValidator) }, responses: standardResponses(undefined, true) });
