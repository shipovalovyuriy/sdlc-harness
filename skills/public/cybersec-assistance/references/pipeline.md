# Continuous Security Pipeline

A one-off review finds what is wrong today. This file is for the other request: "set up security checks that keep running". Use it when the user asks to add security scanning to CI, design a security pipeline, or asks which scanners to run and when.

The design has two tiers because the two kinds of check have different costs. Code checks are fast, deterministic, and need no running system, so they run on every change. Environment checks are slow, need a deployed target, and can disturb it, so they run on a schedule against non-production.

## Tier 1: code, on every PR and push

Target: under ~5 minutes, no deployed environment, safe on untrusted fork PRs (no secrets in the job).

| Check | Tool | Looks at | Command |
|---|---|---|---|
| Secrets, tree and history | gitleaks | working tree + every commit | `gitleaks git --redact .` and `gitleaks dir --redact .` |
| Vulnerable dependencies | OSV-Scanner | lockfiles, manifests | `osv-scanner scan source -r .` |
| Static analysis | Semgrep | server, admin, site, scripts | `semgrep scan --config p/default --metrics off .` |
| IaC misconfiguration | Trivy config | Dockerfile, Kubernetes, Terraform, Helm | `trivy config .` |
| Workflow audit | zizmor | `.github/workflows`, composite actions | `zizmor .` |

`scripts/scanner_run.py` runs gitleaks, OSV-Scanner, Semgrep, and zizmor (whichever are installed) and writes one normalized findings file; `scripts/trivy_scan.py --mode fs` covers Trivy. Both feed `scripts/make_report.py`. When a tool is missing, `scripts/repo_audit.py --history` is the offline fallback for secrets-in-history and the highest-signal workflow risks.

In a PR, scan history only for the commits the PR adds (`gitleaks git --log-opts="origin/main..HEAD"`); scan full history once when adopting the pipeline and then nightly.

## Tier 2: environment, nightly on dev and stage

Never production unless the user explicitly scopes it in. Every item here is active testing: confirm authorization, target list, and rate limits first (see `references/environment-scans.md` for commands and safety notes).

| Check | Tool | Looks at | Cadence |
|---|---|---|---|
| Attack scenarios | own SC-NN catalog | the app, acting as an attacker | nightly |
| Perimeter | own script | open addresses, TLS, certificate expiry | nightly |
| Running images | Trivy | images actually deployed in the cluster | nightly |
| Cluster hardening | kube-bench + own pod check | CIS benchmark for the distro, live pod specs | nightly |
| Authenticated API scan | OWASP ZAP | API behind login | nightly |
| Mobile builds | MobSF | APK/IPA artifacts | weekly |

The scenario catalog is the part no off-the-shelf tool gives you; see `references/attack-scenarios.md`.

## What blocks a merge

Decide this explicitly; a gate nobody agreed to gets disabled within a month.

- Block: a new secret; a new critical/high dependency vulnerability that has a fixed version; a new high-severity workflow finding (`pull_request_target` with head checkout, template injection).
- Report without blocking: everything else, and anything pre-existing. Gate on the diff against the baseline, not on the absolute count.
- `scanner_run.py --fail-on high` implements the exit code; pair it with a baseline so old findings do not fail new PRs.

## Baseline and suppressions

Without these the pipeline drowns in repeats and people stop reading it.

- On adoption, record current findings as the baseline and open them as backlog; only new findings alert.
- Every suppression carries: finding fingerprint, reason, owner, and an expiry date. Expired suppressions resurface automatically. No permanent ignores.
- Keep suppressions in the repo (reviewed like code), not in a scanner's web UI.
- Prefer the tool's native ignore file when it supports reasons/expiry (`.gitleaksignore`, `osv-scanner.toml` `IgnoredVulns` with `ignoreUntil`, `.trivyignore.yaml`, `# nosemgrep: <rule>` with a comment).

## From finding to work item

- Findings become issues with a `security` label, one issue per fingerprint, not per run.
- Dedup key: the `fingerprint` field from `scanner_run.py` (tool + rule + file + stable detail, no line number, since lines drift).
- On each run: open issues for new fingerprints, comment/update existing ones, close issues whose fingerprint disappeared. Never open a duplicate.
- Do not put secret values, tokens, or full PII in an issue body. For a public repository, do not file exploitable detail in public issues; use private vulnerability reporting or a private tracker.
- A run summary (counts by severity, new vs fixed, oldest open) goes to the dashboard and chat channel. Send the summary even when there is nothing new, so silence means "broken", not "clean".

## Fix deadlines

State them; adjust to the team, but write them down.

| Severity | Fix or mitigate within |
|---|---|
| Critical, or any leaked credential | 24 hours (credentials: revoke first) |
| High | 7 days |
| Medium | 30 days |
| Low | next planned work in that area |

Track mean time to fix and the count of findings past deadline; those two numbers say whether the pipeline works.

## Beyond scanning

Scanners find known-bad inputs. These close the gaps scanners leave:

- Dependency updates: Renovate or Dependabot, otherwise OSV findings only accumulate.
- SBOM per build (`trivy image --format cyclonedx` or syft), stored with the artifact, so a new CVE can be matched against what is actually deployed without rescanning.
- Image signing and provenance (cosign, build attestations) with admission control that rejects unsigned images. Scanning proves an image was checked; signing proves the checked image is the one running.
- Push protection for secrets at the hosting level and a pre-commit hook locally, so most secrets never reach history.
- Runtime detection (Kubernetes audit logs, Falco or equivalent) for what gets past prevention.

## Securing the pipeline itself

The security workflows are themselves a target. Apply `references/ci-cd-security.md`: pin scanner actions and images by digest, give scan jobs read-only tokens, keep environment credentials out of PR-triggered jobs, and give the nightly attacker robot a dedicated low-privilege test account.
