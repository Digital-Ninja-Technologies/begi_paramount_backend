import { z } from "zod";
import { bearer, jsonBody, registry, standardResponses } from "../../core/openapi/registry";
import { WithdrawalPaidValidator, WithdrawalRequestValidator, WithdrawalReviewValidator } from "./validators/withdrawal.validator";

const secured = { security: bearer, responses: standardResponses(undefined, true) };
const withdrawalParams = z.object({ withdrawalId: z.string() });

registry.registerPath({ method: "get", path: "/withdrawals/mine", tags: ["Withdrawals"], summary: "List the signed-in referrer's withdrawals", ...secured });
registry.registerPath({ method: "post", path: "/withdrawals/mine", tags: ["Withdrawals"], summary: "Request an external payout", security: bearer, request: { body: jsonBody(WithdrawalRequestValidator) }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "get", path: "/withdrawals/admin", tags: ["Withdrawals"], summary: "List withdrawal requests for finance", ...secured });
registry.registerPath({ method: "patch", path: "/withdrawals/admin/{withdrawalId}/review", tags: ["Withdrawals"], summary: "Approve or reject a withdrawal", security: bearer, request: { params: withdrawalParams, body: jsonBody(WithdrawalReviewValidator) }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "patch", path: "/withdrawals/admin/{withdrawalId}/paid", tags: ["Withdrawals"], summary: "Record external payout reference", security: bearer, request: { params: withdrawalParams, body: jsonBody(WithdrawalPaidValidator) }, responses: standardResponses(undefined, true) });
