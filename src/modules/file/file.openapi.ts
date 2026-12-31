import { z } from "zod";
import { bearer, jsonBody, registry, standardResponses } from "../../core/openapi/registry";
import { CompleteUploadValidator, RequestUploadUrlValidator } from "./validators/file.validator";

// Register the authenticated upload lifecycle used for referral supporting documents.
registry.registerPath({ method: "post", path: "/files/upload-url", tags: ["Files"], summary: "Create a private file upload URL", security: bearer, request: { body: jsonBody(RequestUploadUrlValidator) }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "post", path: "/files/{id}/complete", tags: ["Files"], summary: "Verify and complete an owned upload", security: bearer, request: { params: z.object({ id: z.string() }), body: jsonBody(CompleteUploadValidator) }, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "get", path: "/files/{id}", tags: ["Files"], summary: "Get a private download URL for an owned file", security: bearer, request: { params: z.object({ id: z.string() }) }, responses: standardResponses(undefined, true) });
