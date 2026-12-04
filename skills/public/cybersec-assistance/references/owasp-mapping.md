# OWASP Standards: Editions in Use and Mapping

This file pins which OWASP editions the skill's checklists are aligned to, and when that was last checked. OWASP lists are revised every few years; a checklist with no edition on it goes stale without anyone noticing.

## Editions

Last verified: 2026-12-04.

| Standard | Edition in use | Source |
|---|---|---|
| OWASP Top 10 (web) | 2025 | https://owasp.org/Top10/2025/ |
| OWASP API Security Top 10 | 2023 | https://owasp.org/API-Security/ |
| OWASP ASVS | 5.0.0 | https://github.com/OWASP/ASVS |
| OWASP MASVS (mobile) | 2.1.0 | https://github.com/OWASP/masvs |
| OWASP Top 10 CI/CD Security Risks | unversioned project list | https://owasp.org/www-project-top-10-ci-cd-security-risks/ |
| OWASP Top 10 for LLM Applications | 2026 | https://genai.owasp.org/llm-top-10/ |
| OWASP Top 10 for Agentic Applications | 2026 | https://genai.owasp.org/ |

## Keeping this current

- If "Last verified" is more than six months old when a review starts, check the source pages for a newer edition before citing category numbers. If the network is unavailable, cite the edition from this table and say in the report that it was not re-verified.
- When an edition changes: update the table and date, re-read the category list, adjust the mapping below, and add checklist items for categories that are new. Do not renumber from memory.
- Always cite the edition with the category (`A01:2025`, `API1:2023`), never a bare `A01`: numbering shifts between editions.
- The lists are awareness documents ranked by prevalence, not complete test plans. Use ASVS when the user needs a verifiable requirement set or a compliance-style statement of coverage.

## OWASP Top 10:2025 -> where this skill covers it

| Category | Checklist coverage |
|---|---|
| A01 Broken Access Control (now includes SSRF) | `checklists.md` AuthZ, Web/API; `web-pentest.md` AuthZ; `attack-scenarios.md` object/function/property access, outbound requests |
| A02 Security Misconfiguration | `checklists.md` Container, IaC/K8s; `environment-scans.md` perimeter, cluster hardening |
| A03 Software Supply Chain Failures | `checklists.md` Dependencies; `ci-cd-security.md`; `pipeline.md` SBOM, signing, updates |
| A04 Cryptographic Failures | `checklists.md` Crypto & Transport; `environment-scans.md` TLS and certificates |
| A05 Injection | `checklists.md` Input Validation; `web-pentest.md` Input Validation |
| A06 Insecure Design | threat model workflow; `attack-scenarios.md` business flows |
| A07 Authentication Failures | `checklists.md` AuthN/Session; `web-pentest.md` AuthN/Session |
| A08 Software or Data Integrity Failures | `checklists.md` deserialization, artifact integrity; `ci-cd-security.md` section 4 |
| A09 Security Logging and Alerting Failures | `checklists.md` Logging & Monitoring |
| A10 Mishandling of Exceptional Conditions | `checklists.md` Error Handling & Fail-Safe; `attack-scenarios.md` failure handling |

Changes from 2021 that matter when reading older reports: SSRF lost its own category and moved under A01; "Vulnerable and Outdated Components" widened into A03 Software Supply Chain Failures; A10 Mishandling of Exceptional Conditions is new; several categories were renumbered.

## OWASP API Security Top 10:2023

| Risk | What to test |
|---|---|
| API1 Broken Object Level Authorization | another user's or tenant's object by id, every verb |
| API2 Broken Authentication | token validation, credential stuffing limits, reset and recovery flows |
| API3 Broken Object Property Level Authorization | mass assignment of privileged fields; over-returned fields in responses |
| API4 Unrestricted Resource Consumption | rate limits, pagination caps, payload and upload size, expensive queries, paid third-party calls |
| API5 Broken Function Level Authorization | admin and internal operations as a normal user; verb switching |
| API6 Unrestricted Access to Sensitive Business Flows | automation of flows meant to be rare (signup, purchase, invites, votes) |
| API7 Server Side Request Forgery | every feature that fetches a URL; metadata and internal ranges; redirects |
| API8 Security Misconfiguration | CORS, verbose errors, default credentials, unnecessary methods, missing TLS |
| API9 Improper Inventory Management | old API versions, undocumented and debug endpoints, non-production hosts with production data |
| API10 Unsafe Consumption of APIs | trust placed in third-party API responses: validation, redirects, timeouts |

## ASVS 5.0.0 chapters

Use as the index when the user asks for requirement-level coverage; load the actual requirements from the source rather than paraphrasing them.

V1 Encoding and Sanitization · V2 Validation and Business Logic · V3 Web Frontend Security · V4 API and Web Service · V5 File Handling · V6 Authentication · V7 Session Management · V8 Authorization · V9 Self-contained Tokens · V10 OAuth and OIDC · V11 Cryptography · V12 Secure Communication · V13 Configuration · V14 Data Protection · V15 Secure Coding and Architecture · V16 Security Logging and Error Handling · V17 WebRTC

ASVS 5.0 renumbered every chapter relative to 4.0 (for example Authentication moved from V2 to V6). A requirement id from a 4.0-era report does not point at the same requirement in 5.0.

## CI/CD and AI lists

- CI/CD Security Risks (CICD-SEC-1 to 10): mapped in `ci-cd-security.md`.
- Agentic Applications (ASI01 to ASI10) and LLM Applications: mapped in `ai-agent-security.md`. The LLM list's category names for 2026 are not copied here; read them from the source when citing.
