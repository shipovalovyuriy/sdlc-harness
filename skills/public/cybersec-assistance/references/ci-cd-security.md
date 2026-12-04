# CI/CD and GitHub Actions Security

Use when reviewing `.github/workflows`, composite actions, release pipelines, or any change to how code is built and deployed. A compromised pipeline holds deploy credentials and writes to the artifact everyone trusts, so findings here usually rank higher than the same bug class in application code.

Tools: `zizmor .` (preferred), `scripts/scanner_run.py --tools zizmor`, and the offline `gha.*` rules in `scripts/repo_audit.py`. Semgrep's default ruleset also covers the first two classes below.

## What to check, in order of real-world damage

### 1. Untrusted code with trusted credentials

- `pull_request_target` and `workflow_run` run in the base repository context, with secrets and a write token, even for fork PRs. They are safe only if they never check out, build, or execute PR head code.
- Finding: `pull_request_target` + `actions/checkout` with `ref: ${{ github.event.pull_request.head.sha }}` (or `head.ref`) followed by any build, install, or test step. Install steps count: `npm install` runs attacker-controlled scripts.
- Fix: use `pull_request` for anything that touches PR code. If a privileged follow-up is needed (comment, label, deploy preview), split it: unprivileged job uploads an artifact, a `workflow_run` job consumes it as data and never executes it.
- Also check: `issue_comment` triggers that check out a PR by number; self-hosted runners reachable from fork PRs (persistent runners keep state between jobs).

### 2. Template injection

- `${{ ... }}` is expanded into the script text before the shell runs. Any attacker-influenced value in a `run:` block, `actions/github-script` `script:`, or similar input is code injection.
- Attacker-controlled contexts: `github.event.issue.title`/`.body`, `github.event.pull_request.title`/`.body`/`.head.ref`/`.head.label`, `github.event.comment.body`, `github.event.review.body`, `github.event.head_commit.message`, commit author name/email, `github.head_ref`, and workflow inputs sourced from any of these.
- Fix: bind to an environment variable and use the shell variable.

  ```yaml
  - run: echo "$TITLE"
    env:
      TITLE: ${{ github.event.pull_request.title }}
  ```

### 3. Token and secret scope

- Set `permissions: {}` (or `contents: read`) at the workflow level and grant per job. Flag `permissions: write-all` and workflows with no `permissions` key in repos whose default token is read-write.
- `actions/checkout` persists the token in `.git/config` by default; set `persist-credentials: false` unless a later step pushes.
- Secrets belong to environments with required reviewers for deploys, not to repository-wide secrets available to every job.
- Flag `secrets: inherit` on reusable workflow calls; pass named secrets.
- Prefer OIDC federation to cloud providers over long-lived cloud keys; check the trust policy restricts repository, branch/environment, and not just the org.
- Secrets must not reach logs, artifacts, or caches. Check `set -x`, debug dumps of `env`, and uploaded artifact paths that include `.git` or config directories.

### 4. Supply chain of the pipeline

- Pin third-party actions to a full commit SHA; tags and branches are mutable. Same for container images (`@sha256:`) and for scanner images used by the security jobs themselves.
- Flag `curl | bash` installers, unpinned `pip install`/`npm install -g` of tools, and downloads without checksum verification.
- Check who can publish: a release workflow must not be triggerable from a fork or an unprotected branch.
- Caches are shared across branches by key. A PR-triggered job that can write a cache later restored by a release job is cache poisoning; do not restore caches in release builds or scope keys so PR jobs cannot write them.
- Artifacts passed between workflows are untrusted input when the producing job ran PR code.

### 5. Flow control

- Branch protection on the default and release branches: required review, required status checks, no force-push, admins included.
- CODEOWNERS covers `.github/` so workflow changes need review from the people who own the pipeline.
- A single actor must not be able to both author and approve a change to production.
- Auto-merge bots and auto-approve rules: check what exactly they approve and whether an attacker can make a PR match the rule.

### 6. Visibility

- Who triggered a deploy, with which commit, is recorded and retained.
- Failed and skipped security jobs are visible; a scanner that silently stopped running is a finding.

## Mapping to OWASP Top 10 CI/CD Security Risks

| Section above | Risk |
|---|---|
| 1 | CICD-SEC-4 Poisoned Pipeline Execution |
| 2 | CICD-SEC-4 Poisoned Pipeline Execution |
| 3 | CICD-SEC-2 Inadequate Identity and Access Management, CICD-SEC-5 Insufficient PBAC, CICD-SEC-6 Insufficient Credential Hygiene |
| 4 | CICD-SEC-3 Dependency Chain Abuse, CICD-SEC-8 Ungoverned Usage of 3rd Party Services, CICD-SEC-9 Improper Artifact Integrity Validation |
| 5 | CICD-SEC-1 Insufficient Flow Control Mechanisms, CICD-SEC-7 Insecure System Configuration |
| 6 | CICD-SEC-10 Insufficient Logging and Visibility |

## Reporting a workflow finding

State the trigger, who can cause it (anyone with a fork? any commenter? only maintainers?), what the job holds at that point (which secrets, which token permissions), and the first attacker-controlled step. "Unpinned action" alone is low; "unpinned action in a job that holds the production deploy key" is not.

## Other CI systems

The same six sections apply to GitLab CI, Jenkins, and others; only the syntax changes. Look for the equivalents: which pipelines run on untrusted merge requests with protected variables, where variables are interpolated into scripts, and whether runners are shared between trust levels.
