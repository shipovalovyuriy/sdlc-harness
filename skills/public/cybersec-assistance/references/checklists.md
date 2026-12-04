# Security Review Checklists

Use these checklists to structure a review. Prefer high-signal checks first; tailor to scope and stack.

Category references (`A01:2025`, `API1:2023`) follow the editions pinned in `references/owasp-mapping.md`.

## 0) Scope & Authorization

- Confirm written authorization and test window.
- Define targets: repos/services/URLs/images/accounts.
- Define constraints: rate limits, no-DoS, no brute force, safe payloads only.
- Confirm data handling: what can be stored in artifacts; redaction requirements.

## 1) Repo / Code Review (High Signal)

### Secrets & Sensitive Data
- Search for credentials: API keys, JWT signing keys, private keys, DB passwords.
- Search git history, not only the current tree: a secret deleted in a later commit is still leaked (`gitleaks git`, or `scripts/repo_audit.py --history`). A secret found in history is rotated, not just removed.
- Check docs/assets for accidental leaks (README, screenshots, exported configs). Treat images/PDFs as potential secret carriers.
- Ensure secrets are not logged or sent to analytics/telemetry.
- Ensure secret rotation + incident process exists if a leak is found.

### AuthN / Session
- Password policy, MFA, SSO/SAML/OIDC configs.
- Session cookie flags: `HttpOnly`, `Secure`, `SameSite`.
- Token lifetimes, refresh handling, revocation.

### AuthZ / Access Control (A01:2025, API1/API3/API5:2023)
- Enforce authorization server-side (not only in UI).
- Property level: privileged fields (`role`, `tenant_id`, `price`) cannot be set through mass assignment; responses do not return fields the caller may not see.
- Check for IDOR patterns (predictable IDs, missing tenant checks).
- Ensure admin-only actions are protected and audited.

### Input Validation / Injection
- SQL injection: parameterized queries, ORM safe APIs.
- Command injection: avoid passing user input to shell; validate/escape.
- SSRF: restrict outbound requests, block link-local/metadata IPs.
- Deserialization: avoid unsafe loaders; validate schema.

### Crypto & Transport
- No TLS verification bypass (`verify=False`, `InsecureSkipVerify`, `NODE_TLS_REJECT_UNAUTHORIZED=0`).
- Password hashing: bcrypt/argon2 with sane parameters.
- Use modern ciphers; avoid homegrown crypto.

### Error Handling & Fail-Safe (A10:2025)
- Failures deny by default: when the auth service, policy check, or a dependency errors or times out, the request is rejected, not allowed through.
- Errors are caught at a defined boundary; no swallowed exceptions that leave a transaction, lock, or permission half-applied.
- Error responses do not leak stack traces, queries, internal hostnames, or secrets.
- Resource exhaustion is handled: timeouts on outbound calls, bounded retries, limits on body size and recursion.

### Logging & Monitoring (A09:2025)
- Security-relevant events logged: auth failures, privilege changes, sensitive actions.
- Logs are protected (PII redaction, access control).
- Alerts for suspicious patterns; rate limiting for abuse.

## 2) Dependencies / Supply Chain (A03:2025)

- Pin dependencies; avoid floating tags (e.g., `latest`).
- Run vulnerability triage (OSV/GHSA); track KEV items. `scripts/scanner_run.py --tools osv --online` runs OSV-Scanner over lockfiles.
- Automated dependency updates are in place (Renovate/Dependabot); findings without an update path only accumulate.
- Install scripts and build plugins are reviewed for new dependencies; lockfile changes in a PR match the manifest change.
- Private package names cannot be claimed on the public registry (dependency confusion): scoped names or registry pinning.
- If Trivy is available, use it to scan the repo/lockfiles: `scripts/trivy_scan.py --mode fs --target .`.
- Verify integrity: lockfiles, checksums, signed releases where possible.
- SBOM generation for production builds, stored with the artifact.
- Release artifacts and images are signed, and deployment verifies the signature.

## 2a) CI/CD Pipeline

Full checklist: `references/ci-cd-security.md`. Minimum:

- No workflow runs untrusted PR code with secrets or a write token (`pull_request_target`, `workflow_run`, `issue_comment` triggers).
- No attacker-controlled `${{ }}` expression inside `run:` or script inputs.
- Workflow token permissions are minimal and declared; third-party actions are pinned to a commit SHA.
- Deploy credentials are scoped to protected environments; `.github/` changes need owner review.

## 3) Container / Image

- Run as non-root; drop capabilities; read-only FS if possible.
- Minimal base images; remove build tools from runtime layers.
- No secrets baked into images (ENV/ARG layers).
- Scan image for CVEs (Trivy/Grype) and base image updates (e.g., `scripts/trivy_scan.py --mode image --target my-image:tag`).

## 4) IaC / K8s

- Kubernetes: no privileged pods, hostPath, hostNetwork unless justified.
- IAM: least privilege policies; avoid `*` actions/resources; restrict assume-role trust and conditions.
- Kubernetes RBAC: avoid `cluster-admin` and broad `ClusterRoleBinding`; restrict access to `secrets`, `pods/exec`, `pods/portforward`, and wildcard rules.
- Separate namespaces; enable audit logs where applicable.
- External exposure: inventory Ingress/LoadBalancer/NodePort and exposed dashboards/metrics; require auth + network controls for admin/ops surfaces.
- Secrets encryption at rest; avoid plaintext in Git.
- NetworkPolicies (default deny) where applicable.
- Egress controls where applicable; block access to cloud metadata endpoints (`169.254.169.254`) unless explicitly required.

- Check the running cluster, not only manifests in git: live pod specs, images actually deployed, CIS benchmark for the distribution (`references/environment-scans.md`).

## 5) Web / API (Safe Pentest)

- Map roles and permissions; try cross-role access.
- Validate input; try common injection vectors with safe payloads.
- Test file uploads: type enforcement, content scanning, storage isolation.
- External exposure: verify admin/ops endpoints (`/admin`, `/health`, `/metrics`, `/debug`, Swagger/OpenAPI) are authenticated, not publicly reachable, and don't leak sensitive data.
- Metadata SSRF: if the app fetches URLs (webhooks, proxies, importers), enforce allowlists and block link-local/internal ranges (e.g., `169.254.169.254`) and DNS rebinding.
- Check CORS, CSRF, clickjacking headers where relevant.
- Resource limits: rate limits, pagination caps, payload size, expensive queries (API4:2023).
- Sensitive business flows cannot be automated at scale (API6:2023); old API versions and undocumented endpoints are inventoried and retired (API9:2023).
- Transport: TLS versions, certificate validity and expiry on every exposed host (`references/environment-scans.md`).

## 6) Mobile App

- Scan built artifacts (APK/AAB, IPA), not only source (MobSF; see `references/environment-scans.md`).
- No secrets in the binary; any key shipped in an app is public and must be scoped accordingly.
- Release builds are not debuggable, do not allow cleartext traffic or backups of sensitive data, and export no components without permission checks.
- Tokens are stored in the platform keystore/keychain, not in plain preferences or files.
- Map findings to OWASP MASVS.

## 7) LLM / Agent Features

Full checklist: `references/ai-agent-security.md`. Minimum:

- Authorization is enforced in code on each tool call with the end user's identity, never by prompt wording.
- Everything the model reads that an attacker can write to is listed, and treated as data.
- No path combines private data, untrusted content, and an outbound channel without a human confirmation.
- Skills, plugins, hooks, and MCP servers are pinned and reviewed like privileged code.
