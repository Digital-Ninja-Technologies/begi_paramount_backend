# Begi Paramount ↔ Company Platform API Contract (Draft)

This document records the proposed integration between Begi Paramount and each participating company platform. It is a planning contract, not a claim that these APIs already exist. Once a company platform is available, confirm its API base URL, authentication method, field requirements, status vocabulary and test environment, then implement an adapter for that company.

## 1. Integration shape

Begi Paramount is the source of truth for the referral, referrer, attribution and consent record. The selected company platform is the source of truth for its sales lead, client relationship, inspections, quotations, contracts, invoices and payment state.

Each referral belongs to exactly one company. Begi Paramount sends the referral to that company's API after the referral passes the appropriate review/eligibility gate. The company platform returns its lead identifier. Later, it sends lifecycle updates to Begi Paramount. Begi Paramount stores those updates as referral events and exposes the referrer-visible portion in the portal.

The same common contract should work for BFM, Begi Clean, Begi Paramount, Gavikina Energy and future companies. Company-specific field mappings belong in an adapter/configuration, rather than in the shared referral workflow.

## 2. Begi Paramount → company platform: lead create

Proposed request: `POST /integrations/referrals/leads` on the selected company's platform. The exact route may differ per platform.

```json
{
  "schemaVersion": "1.0",
  "eventId": "evt_01J...",
  "idempotencyKey": "begi-paramount:referral:REFERRAL_ID:created:v1",
  "occurredAt": "2026-12-31T10:30:00.000Z",
  "referral": {
    "id": "REFERRAL_ID",
    "source": "MANUAL",
    "submittedAt": "2026-12-31T10:30:00.000Z",
    "referralCode": "BEGIABC123DEF",
    "attributionCapturedAt": "2026-12-30T10:30:00.000Z",
    "attributionExpiresAt": "2027-03-30T10:30:00.000Z",
    "serviceInterest": "Facility maintenance",
    "division": "Commercial",
    "estimatedValue": { "amount": 5000000, "currency": "NGN" },
    "notes": "Needs quarterly servicing at the Lagos office.",
    "consentToContact": true,
    "eligibility": "ELIGIBLE"
  },
  "company": {
    "id": "COMPANY_ID",
    "slug": "bfm"
  },
  "client": {
    "name": "Client Contact",
    "organisation": "Example Ltd",
    "phone": "+2348000000000",
    "email": "client@example.com"
  },
  "referrer": {
    "id": "REFERRER_ID",
    "displayName": "Amaka Obi",
    "category": "AGENT"
  },
  "attachments": [
    {
      "fileName": "scope.pdf",
      "downloadUrl": "short-lived-authenticated-url",
      "contentType": "application/pdf"
    }
  ]
}
```

### Payload field notes

- `referral.id` is Begi Paramount's stable identifier. The receiving platform must store it as the external/source referral ID and use it for deduplication.
- `idempotencyKey` makes retries safe. Repeating the same create request must return the same company lead, not create another one.
- `company.id` and `company.slug` identify the destination. The API credential must also be scoped to that company.
- `client` includes only contact details supplied in the referral. Email may be absent. Phone and name are required in the current referral form.
- `referrer.id` and `referrer.displayName` are for attribution and audit. Do not treat the referrer as the client or expose their private account details.
- `referralCode` is an attribution identifier, not an authentication credential.
- `estimatedValue` is optional and relevant where an opportunity estimate is collected, including Begi Paramount agent opportunities. Current storage uses kobo; the integration should send a decimal NGN amount or an integer minor-unit amount with an explicit currency/unit convention agreed by both platforms. The example above shows NGN naira amount.
- `attachments` should use short-lived authenticated download URLs (or an agreed secure file transfer method). Do not send local file paths or assume the company's API can access Begi Paramount's private file store.
- Do not send password, session token, bank details, identity documents, internal reviewer notes or other unrelated account information.

## 3. Company response to lead create

On successful create, the company platform should return a stable lead identifier and its initial state.

```json
{
  "schemaVersion": "1.0",
  "accepted": true,
  "sourceReferralId": "REFERRAL_ID",
  "companyLeadId": "LEAD-10482",
  "companyStatus": "RECEIVED",
  "companyStatusLabel": "Received by BFM",
  "receivedAt": "2026-12-31T10:30:02.000Z"
}
```

Begi Paramount stores `companyLeadId` in its `externalLeadId` field and records the successful handoff in referral event history. A duplicate idempotent request should return the existing `companyLeadId`.

For a rejected request, return a clear machine-readable code and safe explanation:

```json
{
  "accepted": false,
  "sourceReferralId": "REFERRAL_ID",
  "error": {
    "code": "INVALID_SERVICE_INTEREST",
    "message": "Service interest is not supported by this company."
  },
  "retryable": false
}
```

Transport errors, timeouts, rate limits and server errors should be retryable. Validation errors and a confirmed existing-client match should not be retried automatically; route them to an integration/review queue with the reason retained.

## 4. Company platform → Begi Paramount: updates

Proposed callback: `POST /integrations/company-events` on Begi Paramount, or a company-specific signed webhook URL. The integration identifies the company from the authenticated credential and validates that the referral belongs to that company.

```json
{
  "schemaVersion": "1.0",
  "eventId": "bfm_evt_9812",
  "eventType": "lead.status_changed",
  "occurredAt": "2026-12-31T12:00:00.000Z",
  "company": { "id": "COMPANY_ID", "slug": "bfm" },
  "sourceReferralId": "REFERRAL_ID",
  "companyLeadId": "LEAD-10482",
  "status": "CONTACTED",
  "statusLabel": "Client contacted",
  "reason": "Client requested a call next week.",
  "details": {
    "inspectionAt": null,
    "quoteReference": null,
    "quoteAmount": null,
    "currency": "NGN"
  }
}
```

### Updates we should accept

- **Lead accepted or rejected:** confirms the create request was imported, or reports a durable rejection and reason.
- **Existing client found:** reports a match and, if allowed, a minimal match reference. Do not send the company's full client record back. Begi Paramount marks the existing-client result for reviewer handling.
- **Contacted:** company has made first contact with the client.
- **Inspection booked / completed:** includes appointment time and optional outcome summary.
- **Quote sent / updated:** includes quote reference, issue date, amount/currency and optional expiry. Do not attach sensitive quote files unless explicitly agreed.
- **Won:** accepted quotation, signed agreement or contract. May include a company opportunity/contract reference and value.
- **Lost:** includes a user-safe loss reason such as client declined, budget, no response or service unavailable.
- **Invoice issued:** includes invoice reference, amount/currency and due date. This is informative and does not itself mark commission as earned.
- **Payment confirmed:** includes invoice reference, paid amount/currency, paid timestamp and payment reference. Phase 3 commission rules can use this as the earning trigger if the product decision remains “paid invoice.”
- **Payment reversed/refunded:** includes invoice/payment reference, reversal timestamp, amount and reason. Begi Paramount can move the referral to `REVERSED` and reverse related commission when that module exists.
- **Correction or reopen:** includes the corrected state and a reason, retaining the previous event history.

The current referral status vocabulary is `SUBMITTED`, `CHECKED`, `IN_PROGRESS`, `CONTACTED`, `INSPECTION_BOOKED`, `QUOTE_SENT`, `WON`, `PAID`, `LOST`, `NOT_ELIGIBLE`, and `REVERSED`. Company platforms may have their own richer statuses; each adapter maps those statuses into this shared set and preserves the original value in event metadata. `AVAILABLE` belongs to the later commission/holding-period flow, not the company sales pipeline.

## 5. Existing-client check API

The company platform may expose a lookup endpoint, or perform the check during lead create. The lookup should return only a decision and a reference safe for reconciliation:

```json
{
  "sourceReferralId": "REFERRAL_ID",
  "result": "MATCH",
  "matchReference": "CLIENT-8821",
  "matchedOn": ["PHONE"],
  "checkedAt": "2026-12-31T10:30:02.000Z"
}
```

Allowed results: `CLEAR`, `MATCH`, or `UNAVAILABLE`. `MATCH` should not reveal unrelated client information. Begi Paramount records the outcome and routes matches for the configured first-referral/existing-client policy. If the company cannot safely disclose a match reference, omit it.

## 6. Security, reliability and audit requirements

- Use HTTPS and machine-to-machine authentication. Preferred options are per-company OAuth client credentials or signed requests with a rotated secret. Do not reuse user login tokens.
- Sign webhooks (for example HMAC-SHA256 over timestamp + raw body), include a timestamp, and reject stale or invalid signatures.
- Use separate credentials per company and restrict each credential to its own company and endpoints.
- Use idempotency keys for outbound requests and unique `eventId` values for inbound updates. Duplicate events must return success without applying the state change twice.
- Require `sourceReferralId` on every update. Reject updates where the authenticated company does not own the referral or the supplied `companyLeadId` conflicts with the stored mapping.
- Keep an immutable record of requests, responses, webhook IDs, mapped status, timestamps, retry count and final error. Do not log full client contact details, access tokens, signed file URLs or secret values.
- Retry transient errors with backoff. Provide an admin-visible failed delivery queue and safe replay. Preserve the same idempotency key when replaying the same create operation.
- Validate event ordering. Late events must not silently overwrite newer states; record them and either ignore, reconcile or flag according to the agreed mapping rules.
- Acknowledge a valid webhook quickly, then process it reliably. Return a 2xx response for an already-processed duplicate event.
- Keep internal reviewer notes, fraud signals and private bank/payment profile data inside Begi Paramount unless a specific integration need and approved data-sharing rule are agreed.

## 7. Decisions to confirm when each platform is ready

For each company, collect: API owner and base URL; authentication and credential rotation; sandbox credentials; create-lead route and required fields; company service/division codes; client-match policy and lookup behavior; status values and transition rules; webhook retry/signature support; invoice/payment data source; attachment transfer method and size limits; rate limits; data retention; support contact; and a way to test duplicate create and duplicate/out-of-order webhook events.

## 8. Suggested implementation sequence

1. Define a shared TypeScript contract and status mapping table.
2. Implement a company adapter that sends an eligible referral and stores the returned `companyLeadId`.
3. Add an outbound delivery log, retry worker and admin replay action.
4. Add authenticated inbound webhook handling with signature checks and idempotent event storage.
5. Add each company's status/service mapping as configuration or an adapter.
6. Add company-scoped existing-client lookup when the company system exposes it.
7. Use payment confirmations later to feed the commission ledger and reversal flow.

