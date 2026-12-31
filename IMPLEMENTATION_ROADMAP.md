# Begi Paramount Agent and Referral Platform: Implementation Roadmap

**Basis:** Begi Group Digital Platforms PRD v1.3 (22 December 2026), the current repository, and the requested live portal/admin URLs. This is an implementation assessment, not a statement that every item has been accepted by the client.

## 1. Product boundary and direction

The product direction from the user is that Begi Paramount is **one combined agent and referrer platform**. A person has one account and can refer clients to any participating Begi company, including BFM, Begi Clean and Begi Paramount. The `/referral/portal` and `/referral/admin` URLs are the live portal/admin references for this combined experience.

The PRD describes the Paramount agent portal (section 12) and cross-company Referral Platform (section 14) separately. The unified platform should carry the useful agent capabilities into the shared referral model: opportunity value, notes, documents where required, pipeline stages and commission visibility. A referral/opportunity is still owned by one selected company, with that company's eligibility and commission rules.

**Architecture conflict to resolve in Phase 0:** PRD sections 3 and 4.1 require the Referral Platform to have its own repository, codebase, database and deployment. This repository is the Begi Paramount backend and already has agent/referrer onboarding changes. The user's product unification establishes one user experience and account model, but does not by itself decide whether the platform backend is moved here, remains a separate service, or is integrated through APIs. Record that decision before adding referral domain data here. This roadmap assumes one product experience and one account identity, with a clear API/data ownership boundary.

## 2. What the repository currently implements

### Present foundations

- Express/TypeScript API with MongoDB/Mongoose, validation, OpenAPI registration, pagination, common error handling and rate limiting.
- Account signup/login, refresh/logout, profile, password reset, and session revocation.
- Signup fields currently include agent/referrer registration type, phone, organization, accepted terms, company access and pending approval status. A new signup is assigned `PENDING`.
- Admin approval/rejection/suspension endpoint: `PATCH /admin/users/:userId/agent-status`. Approval attaches the seeded `AGENT` role; the permission resolver excludes that role unless the profile is approved.
- RBAC permission catalogue and role assignment, admin user listing, audit log services, and in-app/email notification infrastructure.
- **Company management foundation (implemented in this slice):** `Company` model with name, slug, logo/website fields, active state, referral acceptance state, company configuration, integration endpoint/secret-reference fields and Odoo company ID; super-admin-only list/create/update/referral-toggle endpoints; audit records; idempotent launch-company seeding.
- Launch-company seed values match the supplied settings screenshot: BFM starts with referrals disabled; Begi Clean, Begi Paramount and Gavikina Energy start enabled. No website URLs are prefilled because the official URLs were not supplied.
- **Referral capture and lifecycle foundations (implemented in this slice):** personal referral codes and company links; signed attribution tokens; manual and public referral intake; required consent; referral records and event history; self-referral checks; duplicate flags; owner-scoped referrer reads; reviewer search, eligibility decisions, company reassignment, stage updates, notes and audit records.
- The existing private file upload service is now mounted with owner checks and can attach uploaded documents to manual agent referrals.
- New signups now require email verification before accessing protected referral flows. Profile category distinguishes public referrers from agents, with a reviewer endpoint to set staff classification.

### Not implemented in this repository

Commission rules, earning ledger, withdrawal workflow, referral dashboard, and full referral-specific admin dashboard remain unimplemented. The current repository has no company-scoped existing-client registry or participating-company lead API contracts, so existing-client matching and downstream lead creation/webhooks are not yet integrated. Same-company phone, email, and organization claims enforce first-valid-referral wins even when submissions arrive concurrently. No Odoo client exists; under PRD v1.3, Odoo is deferred anyway.

The existing admin overview and `/admin/users` are general account/operations endpoints, not the PRD referral dashboard or referrer management views. The existing approval endpoint changes account status but does not provide a purpose-built review queue or full approve/reject/reactivate workflow for referral profiles.

## 3. What could be verified from the live pages

The web reader could not load either supplied Vercel URL, and a direct page fetch was blocked by the execution environment's network policy. Therefore this assessment does not claim the visible frontend is absent or describe its screens. The implementation inventory below is based on this repository only. The frontend's visible controls and their API wiring remain unverified; a browser session or screenshots are needed to map them accurately.

## 4. PRD v1.3 constraints for this build

- Odoo synchronization is **out of scope for this phase**, despite the older Odoo requirements in sections 14.7 and 15. The version 1.3 revision note takes precedence. Keep Odoo reference fields and API-ready boundaries, but do not build Odoo sync now.
- Begi finance manually confirms that an invoice is paid in the admin portal; that confirmation triggers a pending earning. Finance also marks an external payout paid after payment and records its transfer reference.
- No automatic money movement. A person reviews every withdrawal.
- Launch companies are BFM, Begi Clean and Begi Paramount; future companies should be configurable.
- Store monetary values in whole kobo. Reconstruct balances from earning and withdrawal records.
- Treat unresolved business rules as phase-zero decisions; do not silently hard-code proposed values from the PRD.

## 5. Phased implementation plan

### Phase 0 — Product decisions and architecture

**Purpose:** resolve product ownership and choices that affect data, security and payment behavior before growing the current models.

**Decide:**

1. Confirm the backend ownership/deployment boundary that implements the requested combined platform, given the PRD's separate Referral Platform repository requirement.
2. Decide whether the combined account has one unified agent/referrer type or keeps a profile type for policy/reporting; decide whether staff may earn.
3. Public referrer approval policy, phone verification method, and whether email verification is also required.
4. Commission rates by company/service, first invoice versus recurring invoices and duration, caps, and earning trigger (PRD proposes paid invoice).
5. Holding period, minimum withdrawal, tax treatment, and bank-account verification provider/process.
6. Attribution window, first-referral-wins matching rules, what counts as an existing client, and client consent wording.
7. Which companies launch (PRD names BFM, Begi Clean and Begi Paramount; Gavikina Energy inclusion is unresolved), terms/FAQ/support copy, roles/admin ownership, and whether the Paramount agent workflow is fully represented in the combined referral flow.

**Deliverable:** approved scope, permission matrix, lifecycle/status definitions, API boundary diagram, data dictionary, and acceptance examples for money calculations.

**Exit check:** product and finance owners sign off the above decisions; the intended repo boundary is explicit.

### Phase 1 — Secure platform foundation and referrer onboarding

**Build:**

- Implement the agreed platform boundary. Maintain one account/profile across the combined agent and referrer experience, with company-level access and policy; if referral services live separately, define identity and API contracts before wiring the portal.
- ~~Add company configuration for the launch companies, with active state and stable slugs.~~ **Implemented:** the Company collection and super-admin management endpoints now cover BFM, Begi Clean, Begi Paramount and Gavikina Energy. Company records can be created and edited without code changes.
- Evolve the existing registration profile into the unified agent/referrer profile: keep a policy/reporting type (public/agent/staff) only if Phase 0 confirms it, pending/active/rejected/suspended status, generated unique referral code, terms timestamp, contact data, and company access.
- Implement signup, login, profile, account review, approval/rejection/suspension/reactivation, and admin-visible reasons. Preserve existing customer signup behavior if the API serves other customer flows.
- Add phone OTP verification, rate limits, audit entries and onboarding notifications according to the decisions from Phase 0.
- Enforce authorization on every server route and scope referrers to their own data; company viewers see only assigned companies.

**Exit check:** a new applicant can register and see pending state; an authorized reviewer can decide the application with an audit record; only active approved referrers gain portal permissions; another referrer cannot read their account.

### Phase 2 — Referral capture, attribution and lifecycle

**Status:** The backend slice is implemented for referral codes/links, signed attribution, manual and public capture, lifecycle events, reviewer actions, private document attachments, and concurrency-safe first-valid claims. The downstream company-product lead API and company-scoped existing-client lookup remain integration work because this repository has no such client registry or product contracts.

**Build:**

- Create referral records with company, client/contact, service interest, notes, source, attribution code, consent flag, timestamps and external lead reference.
- Support personal company links and manual referral entry. Public company enquiry forms should preserve a referral code for the approved attribution window and pass it with the enquiry.
- Implement eligibility checks: self-referral, duplicate/referral-first-wins, existing-client lookup where data is available, and flagged review queue. Keep flagged records; do not silently delete them.
- Add a timestamped referral event history and agreed statuses from submitted through contacted/inspection/quote/won/paid, plus lost/not-eligible with user-visible reasons.
- For all company opportunities, capture the appropriate service interest and lead context; for Begi Paramount agent opportunities, include estimated value and document attachments as required by PRD section 12.
- Add reviewer search/filter, referral review, reassignment, manual stage updates and dispute notes.

**Exit check:** an approved referrer can submit or share a referral, see its current state/history, and cannot see another referrer's client details; duplicates and suspicious submissions are retained and reviewable.

### Phase 3 — Commission ledger and earnings

**Build:**

- Add versioned commission rules per company and optional service, supporting fixed/percentage, first-invoice/recurring duration and caps.
- Add immutable earning entries tied to a referral and invoice/payment confirmation, with amounts in kobo, rule/version snapshot, status, availability date and reversal linkage.
- Provide an admin action for finance to confirm a referred invoice is paid (source, invoice reference, invoice amount, paid date and evidence/reference as agreed). This creates a pending earning; it must be idempotent to prevent duplicate confirmations.
- Release earnings after the configured holding period; support reversal when a payment is refunded or invalidated.
- Show pending, available, withdrawn and reversed totals and transaction history. Never use a mutable balance as the ledger source of truth.

**Exit check:** identical inputs and rule version always produce the same amount; duplicate paid confirmations cannot duplicate earnings; every displayed total can be rebuilt from ledger events.

### Phase 4 — Bank details and withdrawals

**Build:**

- Securely store a single payout account (encrypted at rest), validate required fields and show only masked details in normal screens.
- Apply a 48-hour withdrawal pause and notify the referrer after payout-account changes, if the PRD proposal is approved.
- Let a referrer request no more than available funds and at least the configured minimum; permit only one open request at a time.
- Build finance queue to review, approve/reject with reason, export a payout batch, and mark paid with transfer reference and date after external payment.
- Atomically reserve/release available funds when requests change state. Audit every money-related action and keep an earning breakdown on each request.

**Exit check:** concurrent/repeated requests cannot overspend an account; rejected requests restore availability; a payout cannot be marked paid without a reference; reports reconcile to the ledger.

### Phase 5 — Portal/admin experience and operational reporting

**Build:**

- Referrer dashboard: referrals by state, earnings by state, recent activity, referral links, copy/WhatsApp share, referrals list/detail/history, withdrawals/history, commission terms and help.
- Admin dashboard: active referrers, referral counts/conversion, referred revenue, commission owed/paid, open withdrawals; filters by company/date.
- Admin workflows for referrers, flagged referrals, manual status corrections, rules, settings, terms/FAQs and admin users.
- CSV and PDF reports for company/referrer/month and payout reconciliation.
- Mobile-first, accessible responsive layouts; noindex all authenticated portal/admin routes per PRD section 23.

**Exit check:** every listed admin/referrer action is backed by an authorized API; dashboard totals agree with underlying records; private pages do not enter public sitemaps/search indexes.

### Phase 6 — Integrations, hardening and go-live

**Build in this phase:**

- Signed, replay-protected webhook/API contracts for company products to create referred leads and report lifecycle changes. Include retries, idempotency and an operational failure queue.
- Public-site referral attribution handoff for each participating company and a reconciliation process for missing/late events.
- Security/privacy review for bank details, PII retention, consent and access logs; backup/restore and monitoring; load and abuse checks; admin/referrer support runbooks.
- Deploy, migrate/seed company configuration and roles, verify domain/SSL, create real admin accounts, and run end-to-end acceptance with finance.

**Exit check:** a referral can be followed from attribution through paid-confirmation, earning and externally paid withdrawal with a complete audit trail; webhook failures are visible/retryable; production owners can operate and support the service.

**Future separately scoped work:** Odoo integration (invoice status read, vendor bill creation), only after the client supplies the Odoo staging access, field mappings and approved integration scope. Do not include it as a dependency for the v1.3 manual finance workflow.

## 6. Suggested first implementation slice

Start with Phase 0 decisions, then deliver Phase 1 plus a narrow Phase 2 vertical slice: an approved referrer submits one manual referral, an admin reviews it, and both can see its status history. This tests the platform boundary, permission model and data ownership before commission and payout complexity is added.

## 7. Repository notes and limits

- The repository contains existing plan/payment/subscription/service-request modules and a legacy README/doc.md, while the PRD requires separate products and a separate Referral Platform codebase. Confirm ownership before adding referral domain modules here.
- The working tree already has uncommitted changes, including changes to signup/auth files, a new signup test, and a README with substantial uncommitted deletions. This roadmap was added as a new file without rewriting those changes.
- No tests were run for this assessment. The live pages could not be inspected with the available web reader, so frontend completion remains unverified.
