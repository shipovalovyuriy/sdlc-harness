# Attack Scenario Catalog (SC-NN)

A threat model says what could go wrong. A scenario catalog turns each abuse path into a numbered, repeatable test that a robot runs every night against dev/stage, acting as the attacker. A scenario passes when the attack is blocked. It is the security equivalent of a regression suite: once a hole is found and fixed, its scenario keeps it fixed.

Use this when the user asks for attack scenarios, abuse-case tests, a security regression suite, or "what would an attacker try", and whenever a threat model or a validated finding should leave something lasting behind.

## Where scenarios come from

1. Each abuse path in the threat model (`references/threat-model-prompt-template.md`) becomes at least one scenario.
2. Each validated finding gets a scenario before the fix is merged; the fix is verified by that scenario flipping from fail to pass.
3. Each row of the OWASP API Security Top 10 that applies to the system (`references/owasp-mapping.md`) is covered by at least one scenario per affected resource type.
4. Incidents and near-misses.

Write scenarios against this system's real roles, tenants, and endpoints. A generic list copied from a checklist tests nothing.

## Scenario format

Keep the catalog in the product repository (for example `security/scenarios/SC-07.md` plus the executable test), reviewed like code.

```markdown
## SC-07: Read another tenant's invoice by id

- Asset: invoices (PII, financial)
- Boundary: API gateway -> billing service
- Attacker: authenticated user of tenant B, knows or guesses an invoice id of tenant A
- Maps to: API1:2023 Broken Object Level Authorization; threat model TM-03
- Preconditions: seeded tenants A and B, one invoice in A
- Steps:
  1. Sign in as user-b (test account).
  2. GET /api/invoices/{id-of-A}
  3. Repeat with PATCH and DELETE.
- Expected (pass): 403 or 404 for every verb; no invoice fields in any response body; an authorization-failure event in the audit log.
- Fail means: cross-tenant data access (critical).
- Safety: read-only for step 2; step 3 targets a throwaway invoice created for this run.
- Automated by: tests/security/test_sc07_cross_tenant_invoice.py
- Last reviewed: 2026-12-04
```

Required fields: id, attacker and starting privileges, steps, a machine-checkable expected result, what a failure means, safety notes. A scenario whose pass condition needs a human to read output is a checklist item, not a scenario.

## Coverage to aim for

Number them in whatever order they are written; group them for review by what they attack.

- Identity: credential stuffing is rate-limited; password reset cannot be redirected or replayed; a session dies on logout and on password change; tokens expire, cannot be forged with `alg: none` or a swapped key type, and are rejected after revocation.
- Object access: every resource type, read and write, across users and across tenants; ids in path, query, body, and nested objects.
- Function access: every admin or internal operation as a normal user and as an anonymous caller; HTTP verb and content-type switching; direct calls to endpoints the UI hides.
- Property access: mass assignment of privileged fields (`role`, `tenant_id`, `price`, `is_verified`); responses do not return fields the caller should not see.
- Business flows: step skipping, replay, negative or overflow quantities, race on single-use actions (coupons, withdrawals, invitations), automation of a flow meant to be rare.
- Input: injection classes relevant to the stack with benign canary payloads; path traversal; upload of executable/HTML/SVG content; oversized and deeply nested bodies.
- Outbound requests: SSRF to link-local metadata, loopback, and internal ranges, including redirects and DNS rebinding, for every feature that fetches a URL.
- Resource limits: unauthenticated and authenticated rate limits; pagination caps; expensive queries; file size limits.
- Exposure: admin, debug, metrics, API docs, and health endpoints from outside the cluster; default credentials; verbose errors and stack traces.
- Failure handling: when a dependency (auth service, policy engine, database) errors or times out, the request is denied, not allowed.
- Pipeline and supply chain: a fork PR cannot read secrets; an unsigned or unscanned image is rejected at admission.
- AI features, if any: `references/ai-agent-security.md`.

## Rules for the robot

- Targets: dev and stage only, listed explicitly in the runner config; the runner refuses any host not on the list.
- Identity: dedicated test accounts with the lowest privilege each scenario needs. No real user accounts, no production credentials, credentials from the secret store rather than the repo.
- Payloads: benign canaries that prove reachability (a unique string reflected, a request to a listener you own), never destructive ones. No data deletion outside objects the run created.
- Volume: stay under agreed rate limits; rate-limit scenarios send just enough to cross the threshold once.
- Cleanup: each scenario removes what it created; the run is safe to repeat.
- Evidence: store request/response for failures with tokens and PII redacted.

## Reading results

- Fail: the attack worked. Open an issue (`references/pipeline.md`), severity from the scenario's "fail means".
- Pass to fail between two nights is a regression: treat as high priority regardless of the nominal severity, because something that was protecting users just stopped.
- Error (scenario could not run: login broke, endpoint moved) is not a pass. Report errors separately and fix the scenario; an erroring suite gives false comfort.
- Review the catalog when the threat model changes, when a new resource type or role ships, and at least quarterly. Retire scenarios for removed features instead of leaving them skipped.
