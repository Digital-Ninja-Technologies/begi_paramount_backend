import { z } from "zod";
import { bearer, jsonBody, registry, standardResponses } from "../../core/openapi/registry";
import { PayoutAccountValidator, WithdrawalPaidValidator, WithdrawalRequestValidator, WithdrawalReviewValidator, WithdrawalSettingsValidator } from "./validators/withdrawal.validator";

const secured = { security: bearer, responses: standardResponses(undefined, true) };
const withdrawalParams = z.object({ withdrawalId: z.string() });

registry.registerPath({ method: "get", path: "/withdrawals/mine", tags: ["Withdrawals"], summary: "List the signed-in referrer's withdrawals", ...secured });
registry.registerPath({ method: "post", path: "/withdrawals/mine", tags: ["Withdrawals"], summary: "Request an external payout", security: bearer, request: { body: jsonBody(WithdrawalRequestValidator) }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "get", path: "/withdrawals/mine/account", tags: ["Withdrawals"], summary: "Get masked payout account details", ...secured });
registry.registerPath({ method: "put", path: "/withdrawals/mine/account", tags: ["Withdrawals"], summary: "Save an encrypted payout account", security: bearer, request: { body: jsonBody(PayoutAccountValidator) }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "get", path: "/withdrawals/admin/settings", tags: ["Withdrawals"], summary: "Get global payout and commission holding constraints", ...secured });
registry.registerPath({ method: "put", path: "/withdrawals/admin/settings", tags: ["Withdrawals"], summary: "Update global payout and commission holding constraints", security: bearer, request: { body: jsonBody(WithdrawalSettingsValidator) }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "get", path: "/withdrawals/admin", tags: ["Withdrawals"], summary: "List withdrawal requests for finance", ...secured });
registry.registerPath({ method: "get", path: "/withdrawals/admin/export", tags: ["Withdrawals"], summary: "Export approved requests with full payout account details", ...secured });
registry.registerPath({ method: "patch", path: "/withdrawals/admin/{withdrawalId}/review", tags: ["Withdrawals"], summary: "Approve or reject a withdrawal", security: bearer, request: { params: withdrawalParams, body: jsonBody(WithdrawalReviewValidator) }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "patch", path: "/withdrawals/admin/{withdrawalId}/paid", tags: ["Withdrawals"], summary: "Record external payout reference", security: bearer, request: { params: withdrawalParams, body: jsonBody(WithdrawalPaidValidator) }, responses: standardResponses(undefined, true) });
