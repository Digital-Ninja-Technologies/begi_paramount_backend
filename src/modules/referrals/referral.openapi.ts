import { z } from "zod";
import { bearer, jsonBody, registry, standardResponses } from "../../core/openapi/registry";
import {
  ManualReferralValidator,
  PublicReferralValidator,
  ReferralAttributionValidator,
  ReferralEligibilityReviewValidator,
  ReferralNoteValidator,
  ReferralReassignmentValidator,
  ReferralStatusValidator,
} from "./validators/referral.validator";

const idParams = z.object({ referralId: z.string() });
const secured = { security: bearer, responses: standardResponses(undefined, true) };

// Register public attribution and intake endpoints in the generated API reference.
registry.registerPath({ method: "post", path: "/referrals/public/attribution", tags: ["Referrals"], summary: "Issue a signed referral attribution token", request: { body: jsonBody(ReferralAttributionValidator) }, responses: standardResponses() });
registry.registerPath({ method: "post", path: "/referrals/public/intake", tags: ["Referrals"], summary: "Submit a company enquiry with referral attribution", request: { body: jsonBody(PublicReferralValidator) }, responses: standardResponses() });

// Register authenticated referrer endpoints for links, submission, and private referral history.
registry.registerPath({ method: "get", path: "/referrals/my-links", tags: ["Referrals"], summary: "Get the referrer's company links", ...secured });
registry.registerPath({ method: "post", path: "/referrals", tags: ["Referrals"], summary: "Submit a manual referral", security: bearer, request: { body: jsonBody(ManualReferralValidator) }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "get", path: "/referrals/mine", tags: ["Referrals"], summary: "List the signed-in referrer's referrals", ...secured });
registry.registerPath({ method: "get", path: "/referrals/mine/{referralId}", tags: ["Referrals"], summary: "Get one of the signed-in referrer's referrals", security: bearer, request: { params: idParams }, responses: standardResponses(undefined, true) });

// Register reviewer endpoints for search, eligibility, stage changes, reassignment, and notes.
registry.registerPath({ method: "get", path: "/referrals/admin", tags: ["Referrals"], summary: "Search the referral review queue", ...secured });
registry.registerPath({ method: "get", path: "/referrals/admin/{referralId}", tags: ["Referrals"], summary: "Get a referral and full event history for review", security: bearer, request: { params: idParams }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "patch", path: "/referrals/admin/{referralId}/eligibility", tags: ["Referrals"], summary: "Approve or reject referral eligibility", security: bearer, request: { params: idParams, body: jsonBody(ReferralEligibilityReviewValidator) }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "patch", path: "/referrals/admin/{referralId}/status", tags: ["Referrals"], summary: "Update a referral pipeline stage", security: bearer, request: { params: idParams, body: jsonBody(ReferralStatusValidator) }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "patch", path: "/referrals/admin/{referralId}/company", tags: ["Referrals"], summary: "Reassign a referral to another company", security: bearer, request: { params: idParams, body: jsonBody(ReferralReassignmentValidator) }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "post", path: "/referrals/admin/{referralId}/notes", tags: ["Referrals"], summary: "Add a referral review note", security: bearer, request: { params: idParams, body: jsonBody(ReferralNoteValidator) }, responses: standardResponses(undefined, true) });
