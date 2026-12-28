import { registry, bearer, jsonBody, standardResponses } from "../../core/openapi/registry";
import { CreateContactSubmissionValidator } from "./validators/contact.validator";
import { z } from "zod";

registry.registerPath({
  method: "post", path: "/contact", tags: ["Contact"], summary: "Submit a contact message",
  request: { body: jsonBody(CreateContactSubmissionValidator) }, responses: {
    201: { description: "Contact message accepted.", content: { "application/json": { schema: standardResponses()[200].content["application/json"].schema } } },
    400: standardResponses()[400],
  },
});
registry.registerPath({ method: "get", path: "/contact/admin", tags: ["Contact"], summary: "List contact messages", description: "Requires an admin account; super admins also pass the role middleware.", security: bearer, responses: standardResponses(undefined, true) });
registry.registerPath({ method: "get", path: "/contact/admin/{id}", tags: ["Contact"], summary: "Get a contact message", description: "Requires an admin account; super admins also pass the role middleware.", security: bearer, request: { params: z.object({ id: z.string() }) }, responses: standardResponses(undefined, true) });
