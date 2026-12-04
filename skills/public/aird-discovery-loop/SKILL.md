---
name: aird-discovery-loop
description: "Explicit ARiD/AIRD discovery loop for turning a non-trivial feature, refactor, or product idea into an implementation-ready AIRD package. Use only when the user explicitly invokes $aird-discovery-loop, says AIRD/ARiD discovery, or asks for an AIRD/ARiD package. Produces interactive discussion notes with risk-driven questions and mitigation decisions, PRD, UX framing, UI spec, a runnable mock-data UI prototype (preview/sandbox) for UI work, risk register, TRD, API/data contracts, implementation plan, quality gates, DoD, and scoped workorders using independent subagents."
---

# AIRD Discovery Loop

## Operating Model: Context Is Disposable, Disk Is Memory

Run this as the main-session orchestration skill. The main session owns the loop, spawns independent subagents, integrates results, and decides when the AIRD package is ready. Do not create a separate permanent orchestrator unless the user asks for one.

Explicit invocation of this skill counts as an explicit request for delegation and parallel agent work: its spawning instructions have priority over the general no-delegation rule in `AGENTS.md`. Do not ask the user for permission before each spawn.

The same token model as `$aird-delivery-loop` applies: **no long-lived all-remembering orchestrator.** Everything durable lives in the package files; the orchestrator context is a disposable working buffer, and a fresh session must be able to continue from `STATE.md`, `00-discussion-log.md`, and—after wave acceptance—`REVIEW-MANIFEST.json`. Proactively hand the root task over after six bounded phases/slices or at about 70% context, whichever comes first; write `.continue-here.md` before ending the current root task.

- **Phase boundaries are checkpoints.** After each discovery phase (intake, discussion, recon, product/UX, risks, TRD, plan), write the outcome into the package and `STATE.md`. 
- **The orchestrator holds decisions, not bulk.** Subagents read sources and write package files directly when their available tools permit it. Before assigning file authorship, check that the selected role has file-writing tools; otherwise give authorship to `docs` with the scoped brief and named source sections, and keep the read-only specialist for analysis. Do not broaden the specialist's permissions. Subagents return verdicts, key facts, and paths — not transcripts or file dumps. The orchestrator's working memory is the running decision table plus `STATE.md`, not the docs' contents.
- **Pay for judgment, not for typing.** High-effort models go to judgment roles — `architect`, `architect-deep`, `reviewer`, `risk-analyst`, `cybersec`. Mechanical work — document edits, finding fixes, plan/index sync, the discovery summary — goes to the lighter configured agents (`docs`, `worker`, `explorer`) at low or medium effort. A subagent that inherits the orchestrator's model and effort is the most expensive way to retype a table.
- **Authors who state facts must be able to check them.** An author whose document says how existing code behaves (a unique index, a status the API returns, which paths delete rows, when a frontend flag is read), or who must measure its file size or run `--strict`, gets a role with a shell — a `worker` or `explorer` agent with shell — not `docs`. Every such statement in `04-trd.md`, `05-api-contracts.md`, `06-data-models.md` and workorders carries the `path:line` it was read from; a claim without one is an assumption and is labelled so. `docs` is for edits that need no check. When the runtime silently replaces the requested model or role, record it in `STATE.md` Decisions and treat that author's factual claims as unchecked (eval `authors-cite-code`).
- **Short-lived authors.** An agent re-reads its whole context on every call, so its cost grows roughly with the square of its lifetime: one author that wrote TRD, contracts, and data models in 154 calls at a 640k-token context cost 62M tokens, more than all of intake, discussion, reconnaissance, and probes together (74M). One author writes one document (or one section of a large one), is told the exact files and headings to read, and returns — budget about 40 calls and 150k context. An author that needs more was given too much: stop it and split the task, do not let it run on. Short, narrow agents are why the risk and discussion half of discovery is cheap; keep the authoring half the same shape.
- **Continue an agent when the next step builds on its own work.** A new agent first re-reads its brief, the package and the sources: 50–200k tokens before it does anything. When the next step uses what an agent has just learned, send it to that agent as a continuation (in Software Factory: `sf_continue_agent`; elsewhere, a follow-up to the same subagent if the runtime allows it). Typical cases: the next probe of the same service with the same client and keys, a gap left in the document it has just written, the next phase of the same analysis (the RAT list, then the risk register). Start a new agent for a different task or document, or once the agent is past the author budget above (~150k context); Factory refuses a continuation at 300k or 60%. One package started 33 agents and continued none of them: six debuggers for one probe client, three `docs` agents to patch documents written minutes earlier, two risk analysts for one list (eval `continue-before-respawn`).
- **Runtime probing is explorer work.** ssh, kubectl, curl, deploy checks, and log reading during reconnaissance run inside a scoped `explorer` (or a dedicated recon subagent) whose findings land in `codemap.md`/AIRD docs as evidence pointers. The main session never accumulates raw remote output.
- **Command output is bounded at the source.** Redirect raw output from every
  variable-size search, probe, typecheck, test, or build to evidence. Return
  only a counter or `tail -N`; never pour raw output into the orchestrator and
  trim it afterwards.

Use `references/gates.md` for gate behavior (one taxonomy shared with delivery), `references/interview.md` for the discussion-gate questioning protocol (one decision at a time, A/B/C/D + recommendation, Normal/Grill), `references/delivery-contract.md` as the canonical readiness/workorder contract, `references/language.md` for the language rule and the list of machine-read strings, and `references/process-metrics.md` for the end-of-loop metrics and improvement phase. Maintain a small `STATE.md` after every meaningful phase transition; generated readiness belongs in `REVIEW-MANIFEST.json`, not duplicated prose.

Default output path:

```text
.agent/aird/<feature-slug>/
```

Use another path only when the repository already has a stronger convention or the user specifies one.

## Artifact Set And Scaling

Artifact filenames use a phase prefix, and some phases produce more than one file: `00-` groups intake documents (`00-intake.md`, `00-discussion-log.md`), and `02-` groups the UX block (`02-ux-problem-framing.md`, `02-ui-spec.md`, `02-ui-prototype.md`). Duplicated prefixes are intentional grouping, not a mistake.

**Order matters more than completeness.** Documents are produced in risk order,
not in filename order. While an existential assumption is unproven (phase 3.5),
the only legitimate artifacts are `00-*`, `codemap.md`, `03-risk-register.md`,
and the single spike workorder that tests it. For a spike-only delivery wave,
minimal stubs of the existing validator-required `01-prd.md`, `04-trd.md`,
`07-implementation-plan.md`, `08-quality-gates.md`, and `09-dod.md` are allowed: they
name only the unproven risk, probe, W1 outcome, gates and DoD of that spike;
they contain no feature design. A package that reaches an
11-workorder plan before its load-bearing external contract has been called once
is not "thorough" — it is a half-day that delivery will have to throw away.

Scale the package to the task. The full set is the ceiling, not a mandate for every feature:

- User-facing work: produce the UX contract needed by the changed flow. In policy-2 lite packages, a local change to an existing screen references the existing UI and verifies affected states; no new prototype is required unless interaction, layout direction or a new flow is undecided. New flows retain the UX/prototype gate.
- Non-UI work (backend refactor, data/tooling change): skip the `02-*` UX block entirely — do not write a UX-framing filler. UX framing is required only for user-facing changes, same as the UI spec and prototype.
- Small, low-risk features: keep each document concise (a short PRD, a few risk lines, a lean TRD) rather than merging files. `$aird-delivery-loop` reads `01-prd.md`, `03-risk-register.md`, `04-trd.md`, `07-implementation-plan.md`, `08-quality-gates.md`, and `09-dod.md` by name, so keep those filenames even when their content is minimal. Concise is fine; shallow is not. Note the reduced scope in `STATE.md`.

This keeps discovery aligned with the `AGENTS.md` "keep it simple / minimum viable output" principle instead of generating documents for their own sake.

## Language And Clarity Standard

Write every human-readable AIRD artifact, decision record, status explanation,
and user-facing report in clear Russian, and repeat that requirement in every
subagent prompt that can create or edit AIRD text. The full rule is
`references/language.md`; the short form:

- ordinary Russian terms first, an exact technical term in parentheses on
  first use; cause-and-effect explanations, not labels or filename lists;
- interview questions must be understandable to a business owner: practical
  consequence before any exact term;
- **template headings, table column names, frontmatter keys, enum tokens, IDs,
  commands, and paths are contract keys.** The validator reads them literally
  (`## Artifact Progress`, `### Gate -> DoD Mapping`, `## Consumes`,
  `Produced by`, `None.`, the four pre-flight labels, …). Keep them exactly as
  the templates print them and write the content under them in Russian; the
  complete list is in `references/language.md`.

## Documentation Depth Standard

Every AIRD document must be useful to a fresh delivery agent that has no parent transcript. Do not pad documents with generic prose, but do make the load-bearing reasoning explicit. A document is deep enough only when it answers:

- **What is decided:** the exact product, UX, technical, contract, data, rollout, or verification decision.
- **Why this is the decision:** repo evidence, user decision, risk mitigation, or constraint that justifies it.
- **What alternatives were rejected:** at least the serious alternatives and why they lost.
- **What remains uncertain:** open assumptions, confidence, and whether they block delivery.
- **What delivery must do:** workorder, gate, test, or artifact that proves the decision was implemented.

Apply this depth floor proportionally. For a trivial change, one terse bullet may satisfy a section. For multi-service, API/data, migration, security, rollout, or unfamiliar-code work, each key document needs concrete evidence from reconnaissance and enough detail that a worker can implement from the AIRD package alone.

Use specific paths, symbols, endpoints, tables, commands, screenshots, or runtime observations where they exist. If a claim cannot be tied to evidence yet, label it as an assumption and put the evidence-gathering step in `03-risk-register.md`, `08-quality-gates.md`, or a spike workorder.

Never mark a document complete when it only restates headings, contains generic best-practice filler, or depends on the parent chat for context.

### Reading Budget

Depth is not length. Every package document is read again by each agent that
touches it — the final reviewer, every fixer, every delivery worker — so its
size is paid once per read, not once per write. A deep package that reached
1.6 MB (34 KB per workorder, a 150 KB summary) spent about 2.5 million tokens
on one final review, its finding closure, and the summary. `aird-validate.mjs`
warns — fatally under the discovery `--strict` run — before the first accepted
wave; accepted contracts are grandfathered:

| Artifact | Budget (UTF-8 bytes; a Russian letter is 2 bytes) |
|---|---|
| each workorder | 12 KB (past median 5 KB); `oversize_justification` is the only escape |
| `04-trd.md`, `05-api-contracts.md`, `06-data-models.md`, `00-discussion-log.md` | 60 KB |
| every other `NN-*.md` | 40 KB |
| `DISCOVERY-SUMMARY.md` | 25 KB |

Say a thing once and point at it. A workorder names the TRD or contract
section it implements instead of restating it. `07-implementation-plan.md`
keeps an index table and never copies workorder frontmatter: the copies drift
(one package needed 31 repairs to re-sync them) and the validator already
prints `waveDigest`.

## Discovery Phases

### 1. Intake

In a git repository, first identify the target base ref (normally the repository's remote-tracking default branch), fetch it when it is remote-tracking, then create or switch to `aird/<feature-slug>`. Record the target ref through the generated review manifest when a wave is accepted. Branch naming may activate local AIRD guard hooks, but hooks never replace the deterministic base check. During discovery all writes stay inside the package dir.

Create or update `00-intake.md` and initialize `STATE.md` from `assets/templates/state.md`. Two frontmatter fields are chosen here and nowhere else. Set both explicitly; the validator requires `discovery_profile` once a V4 workorder exists and otherwise applies legacy defaults:

- `discovery_profile`: `lite` (localized reversible change, ≤5 implementation workorders), `standard` (cross-layer or single-service contract, ≤12), or `deep` (security, infrastructure, migrations, multi-service/API/data, high-impact rollout; ≤25; one accepted wave may hold the whole budget). Risk and irreversibility override change size — see `references/delivery-contract.md`.
- `package_class`: `product` or `supporting`.

For newly created packages set `efficiency_policy: 2`, `risk_flags` (an explicit list, empty only after checking), and a short `profile_reason` in STATE.md. Use `references/delivery-contract.md#Efficiency policy 2` for routing. Do not upgrade existing accepted packages implicitly.

Then record:

- user request and goal;
- target users and affected workflows;
- business/product outcome;
- constraints, non-goals, and open questions;
- repo, service, or surface boundaries if known;
- initial success criteria;
- user-supplied materials: files in the package's `inputs/` (screenshots, mockups, documents) are part of the request — open each and record, by path, what it shows or requires.

At intake, collect open questions into `00-intake.md`/`00-discussion-log.md` but do not ask them yet, unless a missing answer would make even reconnaissance unsafe or meaningless. Surface them one at a time at the phase-2 discussion gate via the interview protocol (`references/interview.md`) — only those that would change product scope, UX flow, API shape, data model, rollout risk, or quality gates.

### 2. Discuss And Lock Decisions

Discovery is interactive. Do not silently generate a full specification when important choices are still open.

**Two halves, in this order.** The business half of the gate (value, target
users, scope, adoption, success measurement, roles and policies, cost
ownership) runs now, before reconnaissance, because it does not depend on the
code. The architectural half (`Architectural Decisions To Surface` below) runs
only after phase 3 reconnaissance and the phase 3.5 probes: the interview's
codebase-first rule forbids asking what the repository already decides, and an
architecture chosen before its existential assumption is tested is re-asked
after the probe. The phase numbers stay; the normal path is
2 (business) → 3 → 3.5 → 2 (architecture) → 4, not an exception to it.

Create or update `00-discussion-log.md` from `assets/templates/discussion-log.md` with:

- options considered;
- user decisions;
- risk-driven questions and mitigation decisions;
- tradeoffs and rationale;
- deferred ideas;
- explicit non-goals and "must not" constraints;
- questions that remain open.

Use a discussion gate when user input would change business value, target users,
product scope, adoption, success measurement, user flow, interface shape, data
model, rollout risk, or quality gates. Run it as a **one-decision-at-a-time
interview** — see `references/interview.md`. There is no numeric question cap:
ask every material business/product question, then every technical question that
cannot be safely defaulted. Closed A/B/C/D questions each carry a recommended
default; do not dump a batch. Each answer decides the next question, and a
running summary table keeps the user oriented.

#### Risk-Driven Questions And Mitigations

Run risk analysis inside the discussion gate, not only after the PRD/TRD are drafted. Use `risk-analyst` when available; load `rat` for riskiest assumptions and `rca` when the request is driven by an incident, regression, recurring defect, or process failure.

Ask `risk-analyst` for a ranked, business-first list of risk-driven decisions
that need user input before the design can be trusted. It must produce
questions, not a standalone report:

- risk or assumption;
- why it matters;
- closed A/B/C/D options with a recommended default;
- mitigation decision to lock (avoid, reduce, accept, defer/spike, or test);
- cheapest invalidating test or evidence gate;
- affected artifacts (`01-prd.md`, `02-ui-spec.md`, `04-trd.md`, `08-quality-gates.md`, `09-dod.md`, or a workorder).

Surface those questions through `references/interview.md`, one at a time, mixed into the same decision walk as product and architecture. Record each resolved risk in `00-discussion-log.md` under `Risk-Driven Questions And Mitigations`; unresolved high-severity risks remain `open`/`unconfirmed` and block TRD/workorders unless explicitly accepted by the user with a mitigation or spike.

Risk question categories to scan: value/adoption, UX comprehension, data correctness, API/contract compatibility, security/access, operational failure, rollout/reversibility, performance/cost, observability, verification evidence, and — whenever a model, sampler, or any non-deterministic service sits in the path — output determinism and reproducibility. A risk is "mitigated" only when the decision changes scope/design/gates/workorders, not when it is merely listed.

Determinism deserves naming because it is the category most often proven away by
a test double. If any identity, dedupe key, cache key, or idempotency contract is
derived from model output, ask directly: what happens on retry when the model
answers differently? A design that is deterministic only while the provider is
faked has an unproven assumption, not a proven one.

#### Architectural Decisions To Surface

The point of the discussion gate is to keep the user in control of the shape of the solution. After reconnaissance and the existential probes, and before writing the TRD, actively enumerate the load-bearing decisions for *this* task — do not let them get decided silently inside `architect` or a worker. Scan these categories and surface every decision that is expensive to reverse or that changes the shape of the solution:

- **Placement & boundaries** — which service/module/layer this lives in; new component vs extend an existing one; in-process vs network call; sync vs async/eventual.
- **Reuse vs build** — an existing library/pattern/service vs something new (honor any library the user named as a hard requirement); what to explicitly not reinvent.
- **Data & state** — new entities vs extend schema; source of truth; migration and backfill strategy; transactions/consistency; retention and privacy.
- **API & contracts** — new endpoint/event vs extend; versioning and backward compatibility; breaking changes; error/pagination shape.
- **Failure & concurrency** — error handling, idempotency, retries, timeouts, partial-failure and race behavior.
- **Security & access** — authz model, sensitive-data handling, secrets, external callbacks (route these to `cybersec`).
- **Rollout & reversibility** — feature flag, phased rollout, fallback, how to roll back, what to observe/measure.
- **Non-functional targets** — expected scale, latency/performance budget, cost.
- **Tradeoffs & alternatives** — simplest viable vs extensible-now; what is a non-goal; which alternatives were considered and why they were rejected.

Record each surfaced decision in `00-discussion-log.md` (Architectural Decisions section) as: decision, options, recommended default, user decision, rationale, and what it affects.

**What blocks the TRD.** Do not proceed to phase 6 while a **high-risk or irreversible** decision is still unstated or `unconfirmed`. A reversible decision recorded as an explicit `defaulted` assumption with its evidence is not a blocker — otherwise every unanswered minor choice would stall discovery. This is the same rule as `references/interview.md`; the two must not drift apart.

Non-interactive fallback: if the session is non-interactive or the user does not answer, record the recommended default as an explicit **assumption** (not a user decision) and never fill the `User Decision` column yourself. Mark reversible ones `defaulted` and continue. Mark a high-risk or irreversible one `unconfirmed`, write `.continue-here.md`, and stop instead of assuming.

#### A blocker that needs a decision is a question, not a note

Blockers live in `STATE.md` frontmatter as contract data, never as prose in a
Blockers section — prose blocks nothing, and a readiness status written above it
silently wins:

```yaml
blockers:
  - id: B-01
    statement: the console repository has no reviewable git baseline
    blocks: [W2]
    owner: user
    needs_user_decision: true
    resolved: false
```

Any blocker with `needs_user_decision: true` goes through the interview gate
before `status: ready_for_delivery`, and no blocker may block a wave you are
accepting. The failure this prevents is a package that is genuinely ready by
every structural measure while the only path to a user runs through a decision
nobody was ever asked to make.

### 3. Current-State Reconnaissance

For repository, codebase, file, or current-behavior tasks, run `explorer` first. Split exploration by bounded scope:

- frontend surface;
- backend/API/service;
- data/storage/migrations;
- integration/external dependency;
- existing tests/quality gates;
- deployment/runtime behavior when relevant; for a stand-verified package, the stand facts and owner permission in `references/delivery-contract.md` → Readiness Contract.

Each explorer output must answer: where, what connects, what matters next, and exact file paths.

Reconnaissance that touches a running system — ssh into hosts, `kubectl` inspection, hitting endpoints, reading remote logs, deploy checks — happens **inside the explorer subagent**, never in the main session. The explorer records observations (commands run, exit codes, key lines, log file paths) into `codemap.md` or the relevant AIRD doc and returns a summary with pointers. Raw remote output in the orchestrator context is the single biggest discovery token sink observed in practice.

For any non-trivial change, reconnaissance produces a `codemap.md` (via `explorer`) that becomes the map delivery and verification work from — a hierarchical tree with a one-line purpose per node plus a `Cross-cutting` section for shared infrastructure (DB, auth, test runner, config). Agents work from the codemap and load raw files only when a task needs a direct edit, which keeps context lean. For broad or multi-layer codebases, additionally split the deeper `codebase/` map files across scoped explorers. Use `references/codebase-map.md` for both shapes. Skip only for tiny changes confined to already-known files.

Reconnaissance is not complete until the AIRD docs cite the evidence that matters. After explorers return, propagate relevant paths, existing patterns, constraints, fragile areas, and verification commands into `01-prd.md`, `03-risk-register.md`, `04-trd.md`, `07-implementation-plan.md`, `08-quality-gates.md`, and each affected workorder. Do not leave evidence trapped only in `codemap.md`.

For UI work, frontend reconnaissance is a blocking design-grounding step. Before
drafting the UI spec or prototype, map and cite:

- the current application shell, navigation, layout, and responsive behavior;
- design-system packages, tokens, primitives, icons, typography, and state
  patterns;
- the closest implemented pages/components for the requested workflow;
- approved design sources supplied by the user (for example Figma nodes or
  screenshots, including the package's `inputs/`), when available;
- the cheapest existing prototype host: local mock route, Storybook,
  playground, or the application itself.

Capture current screenshots when the app can run. If the design system or
relevant application surface cannot be inspected, record that as an explicit
design-evidence gap in `STATE.md` and `02-ui-spec.md`; do not silently invent a
replacement visual language.

### 3.5 Existential Probe Gate (blocking)

This gate exists because the expensive AIRD failure is not a missing document —
it is a **structurally perfect package built on an unverified assumption**. A
package can pass schema validation, dependency checks, hash acceptance, and
semantic review while resting on an external contract nobody ever called. The
cost lands at delivery, after the whole design has been written.

Recording a risk is not testing it. Before any design document beyond
`00-*`/`codemap.md`/`03-risk-register.md` exists, enumerate the **existential
assumptions** and run a real probe for each one.

An assumption is existential when all three hold:

- **Outside your control**: an external API's shape or semantics, a third-party
  limit/quota, a runtime capability, data that must already exist, a
  performance or cost envelope, a permission or license.
- **Shape-changing if false**: it would invalidate the chosen architecture, a
  layer, a contract, or more than a couple of workorders — not just an
  implementation detail.
- **Cheaply falsifiable**: a real call, query, or run answers it in minutes.

If it is cheap to test and expensive to be wrong about, it is existential. Test
it now. A feature where a model picks values from closed lists or fills
properties always has one: probe the real prompt on a sample of real documents
and record whether one quote is spread across many values, whether values
absent from the text are guessed, and whether everything that enters the prompt
also enters the cache key (eval `llm-behavior-on-real-corpus`).

Enumerate with `risk-analyst` loading `rat`: ask for the assumptions that would
kill or reshape the solution, ranked, each with the cheapest test that could
disprove it. Keep the list short — usually one to three. Then run the probes
inside a scoped `explorer` or `debugger` subagent so raw request/response output
lands in `evidence/` rather than the orchestrator context. Probes of different
services are independent; run them in parallel, one agent per service. Probes
of one service go to the same agent as continuations: its next claim, a retry
once credentials arrive. That agent already holds the client, the path to the
credentials and the quirks it found.

Budget this gate in minutes, not phases. Its whole value is that it fails before
you have written anything expensive.

#### The probe must exercise the real path

This is the rule that the gate lives or dies by, and the one most easily faked.
A probe is valid only when it drives **the actual production code path, with the
actual producer's payload, against the actual external boundary, through to the
terminal observable**.

A hand-written request *equivalent to what the code would send* is a proxy,
and a proxy answers the wrong question (the red-flag list is in the delivery
skill's `references/verification-patterns.md`). Concretely, the probe must:

- call the real serializer/builder/client the feature will use, not a
  reconstruction of it;
- send the unmodified payload that code produces, not a corrected one;
- reach the real endpoint/database/runtime, not a mock or a documentation
  example;
- assert the **terminal** observable the feature depends on — the final value,
  persisted row, or usage record — not merely a `200`;
- record the exact command, the payload, the raw response, and the exit status
  into `evidence/`, and cite that path.

If the probe needs a credential or environment you do not have, the risk stays
`unproven`. Say so and stop; do not substitute a reachability check for a
compatibility check.

#### Lock the claim before you probe it

The gate's real failure mode is a claim quietly rewritten to fit whatever the
probe managed to run. So: write the `claim` and `claim_locked_at` before the
probe; afterwards the only allowed edit is `status: refuted`. Name every
boundary driven for real in `real_boundaries` and every substitute in
`faked_boundaries` — `[]` is an auditable assertion that nothing was
substituted, and `proven` with a non-empty `faked_boundaries` is a
contradiction. A partially proven assumption is recorded as `unproven` with the
proven part described in `claim`. The frontmatter shape and every rule the
validator enforces (probe file, substitution markers, `claim_locked_at` older
than the evidence, spike-only package while `unproven`) live in
`references/delivery-contract.md` → Existential Risk Contract; do not restate
them here.

#### A measurement must be able to return something else

A probe query that runs cleanly and answers a *narrower* question than the one
you meant is the most expensive failure this gate has: it raises no error, its
output looks like evidence, and the conclusion drawn from it is wrong (six real
cases are recorded in eval `measurement-must-be-falsifiable`). A measurement
counts only when you can name the result that would have come back if the
assumption were false. Two obligations follow, and both are cheap:

- **Show the set before filtering it.** Ask for the property list before
  querying a property; print the whole enumeration before selecting from it;
  when a search uses alternatives, report which one each match came from.
- **A zero is a hypothesis, not a finding.** An empty or negative result
  becomes a conclusion only after a second query of a different shape confirms
  it.

Write it into the evidence log next to each conclusion: *a different result
would have come back if …*. If that line cannot be written, no measurement
happened — exactly as a check that cannot fail is not a check.

#### What is blocked while an existential risk is `unproven`

- no `04-trd.md`, `05-api-contracts.md`, `06-data-models.md`,
  `07-implementation-plan.md`, or UI block beyond what the probe itself needs;
  the minimal spike-only stubs listed in Artifact Set And Scaling are the
  exception needed to validate and accept that spike wave;
- at most **one** executable workorder in the package — the spike that runs the
  probe — and it owns wave `W1` alone;
- `status: ready_for_delivery` only for that spike-only wave;
- the final combined review may **not** accept the assumption conditionally. "Accepted,
  pending confirmation" is exactly the verdict that produced the failure this
  gate prevents. The only acceptable outcomes are: proven, or a spike-only wave.

`status: refuted` stops discovery immediately: return to the phase-2 discussion
gate with the disproof and pick a different contract or approach. Do not repair
downstream documents that were written on the dead assumption — they were never
valid.

Once every existential risk is `proven` with cited evidence, continue to phase 4
and let the package go as deep as the work actually warrants. **Discovery depth
is earned by retired risk**, not spent in advance.

### 4. Product, UX, And UI Spec

**Decisions before authoring.** Authoring (phases 4–7) starts after the discussion gate has locked every structural decision it can see. A new decision that changes structure mid-authoring — where a surface lives, how waves are composed, which workorder owns what — pauses authoring: let running authors finish or stop them, record the decision, update the plan index (phase 7 brief) and the affected section list, then resume with fresh authors on only the affected sections. Never patch an in-flight author with the new decision and never rewrite finished documents wholesale; that pays for every document twice and leaves a reconcile pass to pay a third time.

Use `product-analyst` when available. For user-facing flows, spawn `uiux-designer` when available and load/use the `frontend-design` skill when relevant; if `uiux-designer` is not available, the main session drafts the UI spec using the `frontend-design` skill.

Produce:

- `01-prd.md`;
- `02-ux-problem-framing.md` for user-facing UI, dashboards, forms, workflows, or visual changes;
- `02-ui-spec.md` for user-facing UI, dashboards, forms, workflows, or visual changes.

Cover the user problem, core flow, expected states, user-visible edge cases, value, adoption blockers, and measurable acceptance.

The UI spec must define layout intent, information hierarchy, interaction states, responsive behavior, accessibility expectations, empty/loading/error states, and browser/usability verification notes. Every link or transition names its target route and the input that route accepts, checked against the API contract. Use `assets/templates/ui-spec.md`.

The UI spec must include a **Design Grounding** section with exact evidence
paths/links and an explicit reuse map. Use this source priority:

1. user-approved design or connected Figma source;
2. the current application's design system and implemented UI;
3. the closest implemented product pattern;
4. a new visual system only when reconnaissance proves the earlier sources do
   not exist or cannot satisfy the workflow.

The existing application wins over generic dashboard conventions and visual
exemplars. `frontend-design` improves hierarchy and usability inside that
product language; it does not authorize a new shell, palette, typography,
component geometry, or interaction vocabulary by default. Any intentional
deviation must be named, justified by the feature, and included in the
prototype review.

The PRD and UX docs must name the target workflow, the user-visible behavior delta, the non-goals, the acceptance signals, and the risks that could make the feature feel wrong even if the code works. For non-UI technical work, the PRD can be short, but it must still explain the operational or product outcome that makes the technical change worth doing.

### 4.5 UI Prototype (minimal, one pass)

For UI work, draw the screens on mock data so the user can see the elements and
the flow before TRD/workorders are finalized. This is a sketch for shared
understanding, not a quality gate: no review rounds, no QA, no state matrix.

- **Reuse before drawing.** First check whether an existing screen already does
  the job (for example, an existing approve/reject queue). Extend it instead of
  inventing a new surface; a new surface needs a one-line reason.
- **One author, one pass.** `uiux-designer` (or the main session) renders the
  key screens with mock data and only the states that change a decision:
  populated, plus the one or two edge/empty/error states under discussion.
- **Cheapest host that uses the real styles:** an existing app route with mocks,
  or static HTML when that is disproportionately expensive. Keep the source
  under `.agent/aird/<feature-slug>/prototype/` and record the run command.
- **Compact, readable copy** in the user's language: short blocks, details
  collapsed, no raw machine identifiers on screen.
- **Show, then ask once.** The orchestrator opens the preview URL for the user
  (browser preview) and asks one closed question: accept the direction, or what
  to change. Batch all feedback into one revision; for a large revision start a
  fresh agent with a short brief instead of resuming a bloated one.
- **No `qa` subagent, screenshot matrix, fidelity comparison, or accessibility
  audit at this stage.** Browser, responsive, and accessibility checks belong
  to delivery quality gates on the real implementation.
- `02-ui-prototype.md` stays short: host and run command, what is shown, the
  user's verdict, and any deliberate deviation from the existing UI. List the
  prototype files a delivery worker must read under `Delivery Handoff`: only
  that list declares prototype artifacts, and each file in it must be named
  by at least one frontend/mixed workorder. Every frontend/mixed workorder
  reads `02-ui-prototype.md` or records `prototype_not_applicable` with the
  reason; the strict discovery run checks both before `accept-wave`.

If the session is non-interactive or the user does not look at the prototype,
record the direction as `unconfirmed` in `STATE.md`/`02-ui-prototype.md` (not
`accepted`) and stop before delivery only if the open UX question is
load-bearing.

Mark the prototype `accepted` only when a workorder exists that can consume it;
until then it stays `reviewing` with the user's verdict recorded.

### 5. Risks And Assumptions

This phase consolidates the risk work already used during discussion and the probe results from phase 3.5. Do not wait until phase 5 to discover the important risks. If new high-impact risks appear here, return to the phase-2 discussion gate and ask the user the needed mitigation question before finalizing TRD/workorders. If a **new existential** assumption appears here, go back to phase 3.5 and probe it before continuing — reaching phase 5 does not grant an exemption.

Produce `03-risk-register.md` with:

- top assumptions;
- risk severity and confidence;
- linked discussion decision or unconfirmed assumption;
- mitigation decision (avoid, reduce, accept, defer/spike, or test);
- cheapest invalidating test;
- technical, UX, adoption, data, security, and operational failure modes;
- decision rules for continue, pivot, or stop;
- quality gate or workorder that will prove the mitigation.

Each high or medium risk must be tied to one of: a locked discussion decision, an explicit assumption, a quality gate, or a spike/workorder. A risk with no owner, no mitigation, and no evidence gate is still open and may block `ready_for_delivery`.

### 6. Technical Design

Use `architect` for normal non-trivial design. Use `architect-deep` only when the task crosses the ExecPlan threshold: complex feature, significant refactor, multi-service change, schema/API contract change, migration, or unresolved high-impact tradeoff.

Design (the architect's decisions) and writing are separate jobs. Once the design is locked, `04-trd.md`, `05-api-contracts.md`, and `06-data-models.md` are written by separate short-lived authors in that order, each reading the locked design plus the one prior document it depends on — never one author for all three.

If `architect`/`architect-deep` surfaces a load-bearing decision that is not yet locked in `00-discussion-log.md`, stop and return to the phase-2 discussion gate before finalizing the TRD. `architect` proposes options with a recommended default; the user (or an explicitly recorded non-interactive assumption) locks the choice. Do not let a TRD silently encode an unmade architectural decision.

Produce:

- `04-trd.md`;
- `05-api-contracts.md` when APIs or events change;
- `06-data-models.md` when data shape, persistence, migrations, or analytics change.

The TRD must include architecture, boundaries, interfaces, sequence/data flow, rollout/fallback, observability, and compatibility notes.

For multi-service, API/event, persistence, migration, security-sensitive, or rollout-sensitive work, the TRD must include:

- current-state evidence with file paths, endpoints, tables, commands, or runtime observations;
- proposed-state data/control flow, including sync/async behavior and ownership boundaries;
- failure modes, idempotency/concurrency behavior, and compatibility constraints;
- rollout, fallback, backfill, retention, and privacy notes where relevant;
- observability and debugging signals that prove the feature works after delivery;
- non-functional targets: expected scale, latency/performance budget, and cost
  envelope, with the numbers written down rather than referenced;
- rejected alternatives and why they were not chosen.

If any of those sections is not applicable, say why. Do not silently omit it.
This is enforced for `deep` packages: the validator fails a deep package that
states no non-functional targets anywhere in the PRD or TRD. A later risk that
cites "the PRD latency budget" when no budget was ever written is a gap that
surfaces at release, when the measurement is expensive and the design is fixed.

**A new path to an existing entity names what the old rows silently
guaranteed.** When the package adds a second way to create rows of an entity
that already exists — a builder next to file imports, an API next to a seed, an
import next to a form — old consumers keep relying on properties every existing
row happened to have: a key equal to the slug, a column that was always filled,
child parts that were always present, a catalog placement. The new path
inherits none of them unless someone writes them down, and its defects then
pass every author test built on fixtures of the old form. `04-trd.md` therefore
carries an `## Implicit Properties Of Existing Entities` section (a contract
heading the validator reads) with one row per property:

```markdown
## Implicit Properties Of Existing Entities

| Property of existing rows | Who relies on it | What the new path produces | Decision |
|---|---|---|---|
| `content` is never NULL | previous build on rollback reads it as required | NULL | expand migration sets DEFAULT `{}` |
| every lesson has a quiz and homework | the "lesson done" rule | lecture-only lesson | rule counts only the parts the lesson has |
| module `id` equals its `slug` | progress keyed by slug | `id = m_…` | readers translate slug to id |
```

"Who relies on it" covers the previous build during rollback, old clients,
rules and aggregates — not only code the package will edit. Every decision row
lands in a workorder; every workorder that reads such an entity puts a
new-form fixture in its own tests and the touched tests in
`impact_radius` — a fixture of the old form alone proves nothing about the new
path. A package that adds no new creation path writes `None.` with the reason.
The validator warns — fatal under the `--strict` run discovery must use — when
`06-data-models.md` exists and the TRD lacks this section or leaves it empty.

**An asynchronous boundary lists where it can stop halfway.** When a flow
crosses an outbox, a queue, a worker, a projector, a webhook or an external
API, a crash or a race lands between two of its steps: after X is committed
and before Y is sent or stored. A list of states and failures does not find
these points. A design can name `reserved`, `failed` and `freed` and still
leave a reservation nobody recovers after a restart, a cancel that finishes
before a delayed create lands, and a status the other side reports that this
side never handles (eval `transition-closure-in-final-review`). `04-trd.md`
therefore carries a `## Transition Closure` section (a contract heading the
validator reads) with one row per point, written by walking the flow step by
step rather than from the state list:

```markdown
## Transition Closure

| Boundary | After / before | State left behind | Recovery owner | Edge case |
|---|---|---|---|---|
| gateway -> asset API | after `reserved` is committed, before CreateAsset is sent | reservation, no remote asset | WO-02: an expired lease releases it | EC-11 |
| gateway -> asset API | after CreateAsset is sent, before its result is stored | reservation, remote asset may exist | WO-02: find by name, adopt or delete; never create twice | EC-12 |
| cancel vs in-flight create | after DELETE returns 404, before the delayed create lands | row freed, live remote asset | WO-01: a closed id refuses a late create | EC-13 |
```

Four questions close the same class and go into the table or the TRD next to
it:

- every status the other side can report has a transition on this side (a
  `lost` nobody handles keeps showing "verified");
- a hook the design names as the trigger is shown to be called on that path in
  today's code, with file and line (a hook that only protects a file from
  retention never fires on delete);
- a human decision keyed on an entity that can be deleted, merged or restored
  says what happens to the decision then;
- every outcome the algorithm can produce has a representation in the data
  model, and no `CHECK` forbids it.

Every row names the workorder that owns the recovery and an `EC-NN` declared in
`01-prd.md`, so the `Edge Case -> Gate Mapping` puts a test on it; the test
stops the process or delays the other side at exactly that point. A package
with no asynchronous or external boundary writes `None.` with the reason. The
validator asks for the section in `deep` packages and in packages with a `job`
or `external` workorder. A missing or empty answer, or a row without an
existing `WO-` owner or a declared `EC-`, is a warning, fatal under the
`--strict` run discovery must use.

**Walk schedules, not states, and not as the TRD author.** A table written by
the author of the design, from the design's own list of states, misses the
races: in three consecutive deep packages most blocking findings of the final
review were orderings nobody had played out — a period closed between the
check and the commit, two workers committing the same key, a higher-priority
rule taking operations from another rule's pool, a publication or a foreign
pending change request landing between read and write (eval
`schedule-walk-before-workorders`). So before any workorder is written, a
second agent — not the one that wrote `04-trd.md`, with read access to the
code — walks every asynchronous or external boundary as concrete schedules:
for each write, "A reads the guard → another actor changes it → A commits";
two workers on one key; a crash between commit and acknowledgement; every
other writer of the same rows found by one `rg` over the code (imports,
syncs, deletions, publications). Each schedule becomes a `Transition Closure`
row naming the guard that makes it safe (lock taken in the same transaction,
generation or lease check at commit, re-read under lock) with the `path:line`
of the existing code it relies on, or a recovery owner. Rows it adds are
merged by the orchestrator in the sync pass; the final review's item 8 then
re-checks the table instead of discovering it.

### 7. Implementation Plan And Quality Gates

Produce:

- `07-implementation-plan.md`;
- `08-quality-gates.md`;
- `09-dod.md`;
- `workorders/*.md`.

In `08-quality-gates.md`, fill the `Gate -> DoD item` mapping table so every DoD item in `09-dod.md` is covered by at least one gate, and every gate points to the DoD item it protects. This mapping is what the `quality gates are mapped to the DoD` exit criterion checks.

A gate that drives a test double instead of the real boundary is not a gate for
that boundary: a double answers for the code around the call, never for the
call itself, so a statement the engine refuses to parse passes every such
check. When a slice's behaviour is expressed in a language another engine
executes — Cypher, SQL, a migration, a config template — at least one required
gate must execute those statements against the real engine, and it must fail
rather than skip when the engine is absent (eval `double-is-not-a-boundary`).
A mock server behind a UI gate is a double too: it reproduces the contract's
refusals (400/403/404 on input the target rejects) instead of answering any id,
and at least one scenario follows a link with input its target refuses (eval
`mock-mirrors-refusals`).

#### Acceptance scenarios: the oracle is written before the code

Code that satisfies its author's own tests proves agreement with the author,
not with the task. So the expected results are fixed here, before any code, and
`$aird-delivery-loop` checks them with a suite the implementer never sees.
`09-dod.md` carries the table — it is not a new document:

```markdown
### Acceptance Scenarios

| ID | DoD | Boundary | Given | When | Then (expected) | Approved |
|---|---|---|---|---|---|---|
| AS-01 | DOD-02 | `POST /api/v1/period-close` | июнь открыт, все 16 шагов закрыты | финдиректор закрывает месяц | 200, `status: "closed"`, строка в `period_close_audit` с его id | user |
```

- `Then` is a literal observable result at a public boundary: status and body
  field, exit code and output, visible text on a named screen, a row in a named
  table. «Работает корректно» is not a scenario.
- `Boundary` names the public surface from `05-api-contracts.md` or
  `02-ui-spec.md` — or, when the package has neither, the command, job, or
  table named in `04-trd.md`/`06-data-models.md` — precisely enough to write
  the test without reading the implementation. A scenario that can only be
  checked through an internal symbol means the contract is underspecified —
  fix the contract.
- Every DoD item of the target wave whose result is observable at a public
  boundary has at least one row; an item with none (docs, release, an internal
  refactor, a spike-only wave's probe) says why in its own DoD line. Each negative and `EC-NN` edge case
  that changes behaviour gets its own row.
- `Approved` is `user` or `agent`. Rows for the wave's main path and for
  irreversible, financial, or data-destroying behaviour go to the user at the
  end of this phase as interview questions in the normal format: the
  consequence in plain Russian, then the literal `Then` cell verbatim — the
  answer approves the literal. They become `user` only on an explicit answer.
  With no user available, a reversible row stays `agent` and is recorded
  `defaulted`; an irreversible one is an `unconfirmed` blocker, as in the
  interview protocol. All `agent` rows are listed by ID in
  `DISCOVERY-SUMMARY.md`.
- The suite's files are never part of a workorder: no `acceptance/` path in
  `allowed_write_paths` or `impact_radius`. The scenario rows are: every
  workorder whose `dod_ids` have rows lists `09-dod.md#Acceptance Scenarios` in
  `docs_to_read`. The implementer's own tests stay in its write scope; they
  are author checks, not this gate.
- `08-quality-gates.md` gets one gate, `Blind acceptance`, with its own `G-NN`
  row in the gates table and in `Gate -> DoD Mapping` for the DoD items that
  have rows. It has no command at discovery — the suite is written at delivery
  pre-flight and its red-first run is its baseline — so the run-once and
  `Baseline Runs` rules below do not apply to it, and it is not listed in
  workorder `gate_ids`. It never counts toward `Gate -> DoD` or
  `Edge Case -> Gate` coverage: every DoD item and `EC-NN` keeps at least one
  other gate.

**Run every gate command and every workorder evidence command once, at the
moment you write it.** Both are authored here, both look precise, and neither
gets executed until delivery — which is exactly where a command that can only
ever return nothing is discovered. Paste the output into the artifact, or state
the reason it is legitimately empty until the code exists; in that second case
name the test or string the workorder promises to create, and confirm the
selector would catch that name (eval `gate-selector-must-select`).

**Run every gate that needs live services once on the delivery base, with those
services, and record it.** A command run without its services proves only that
it collects: "17 passed, 493 skipped" looks like a gate until delivery starts
the services, and then nobody can tell the wave's failures from the debt the
base already carries. For every gate that protects a workorder with a
`service`, `database`, `migration`, `api`, `job`, or `external` runtime profile,
add a row to the `Baseline Runs` table in `08-quality-gates.md`: the services
(`none` when it needs none), the delivery base revision it ran on, the command,
its duration, the tests already red there, and the evidence file holding that
output. The validator warns about a missing or empty row in a draft wave and
fails it in an accepted one; `accept-wave` refuses the wave (eval
`gate-baseline`). Services that cannot be started where discovery runs are a
stand question for the discussion gate, not a reason to leave the row empty.

**Every edge case the PRD declares must fall under some gate's selector.**
Declare each edge case in `01-prd.md` as an `EC-NN` table row and record the
`Edge Case -> Gate Mapping` table next to the `Gate -> DoD Mapping` table in
`08-quality-gates.md`; the validator fails an `EC-` id that no defined gate
selects. A case that is written in the requirements, covered by a check, and
selected by no gate is protected by nothing.

**An irreversible operation gets a "first run on the snapshot" edge case.**
When the package ships an operation that cannot be undone (cleanup without a
backup, a destructive migration, a bulk rewrite), `01-prd.md` declares an
`EC-NN` for the state right after its first run on representative data and
maps it to a gate that runs on a snapshot copy. The case asserts every derived
field the UI or API shows afterwards (last success dates, ages, counters,
"new" markers, statuses), not only which rows survive: a kept row set can
still erase the history a derived field is computed from (eval
`irreversible-first-run-edge-case`).

**Write workorders from a brief, not from the package.** Before any workorder is written, the orchestrator drafts the `07-implementation-plan.md` index table as the brief: one row per workorder with its objective, the exact TRD/contract/data-model sections (file + heading) it implements, write paths, `depends_on`, gates, and DoD items. Workorders are then written by one author on a lighter configured agent (`docs`/`worker`, low or medium effort) in batches of three or four, each batch with a fresh context that reads only its index rows and the named sections — never parallel writers that each load the whole package (four did, at 560k contexts, for 154M tokens). `08-quality-gates.md` and `09-dod.md` are separate short authors too, not the plan author's tail. **These authors run one after another, never at the same time:** `05-api-contracts.md` before `06-data-models.md` (the second reads the first), `08-quality-gates.md` before `09-dod.md`, and workorder batches in sequence, each batch reading the files the previous batch wrote. Before the first batch, the index carries an ownership column: every code file the wave touches belongs to exactly one workorder, or to an explicit chain ordered by `depends_on`; a batch that needs a file outside its rows reports it instead of claiming it. Each rule (status code, error code, enum value, replace-or-merge semantics, who may do what) is written in one document and cited by heading elsewhere, never retold. Three parallel workorder authors in one package left six ownership seams and five rules stated differently, each a blocking finding (eval `sequential-authoring`). Once a workorder exists its frontmatter owns scope: drop the write-path column from the index, keeping objective, sections, and `depends_on`, so the two cannot drift.

Build the smallest value-producing implementation wave first. Do not fully
decompose a deep roadmap before Wave 1 can be reviewed and delivered. Later
waves may stay draft while the first wave is accepted. Follow the profile
budgets, V4 frontmatter, typed surfaces/runtime profiles, and accepted-wave
rules in `references/delivery-contract.md`.

#### Name who observes the wave

`work_class: product` is a label the author writes about their own work, so it
proves nothing on its own — four workorders can all declare `product` while the
wave's only exit is an internal API that no persona in the PRD touches. State
the outcome instead, in `09-dod.md` frontmatter:

```yaml
---
wave_outcomes:
  - wave: W1
    user_observable_outcome: A steward approves a proposal and the cited claim appears in search.
    persona: Knowledge steward
---
```

The persona must be one the PRD defines. A wave whose honest outcome is "an
authenticated client can call a new endpoint" is a **platform slice** — often the
right call, and always the user's call, not yours. Take it through the discussion
gate as one question, and record the answer as `platform_slice_approved: true`
in `STATE.md` with the reason in Decisions. Do not paper over it by declaring the
workorders `product`; that is the same evasion the detour budget already forbids
for supporting work.

#### Workorder Sizing (blocking rule)

Workorders are sized as coherent independently testable ownership slices, not
as individual files or evidence chores. Delivery executes each workorder in one
bounded context — the orchestrator by default, a clean worker only under the
delivery skill's two spawn justifications. Rules:

- **1–3 atomic tasks per workorder, listed in a `Task Breakdown` section.** An atomic task is one coherent edit unit — one endpoint, one component, one migration, one config surface, one test suite — roughly one commit.
- **Fits in about half of a fresh worker context.** Count what the worker must load: the workorder itself, the named AIRD doc sections, the files it will open, and its own diff. If the honest estimate exceeds that, split.
- **Split by real seams, sequence by dependency.** Keep together the smallest set of edits needed for runnable behavior. Split at ownership, runtime, or integration boundaries, keep write sets disjoint, and express ordering through frontmatter `depends_on`.
- **Name sections, not packages.** The docs-to-read list points at specific files and sections; a workorder that says "read the whole AIRD package" is oversized by definition.
- **Do not turn gates into implementation work.** Reviews, screenshots,
  evidence summaries, and ordinary verification commands live in
  `08-quality-gates.md`. Create a `verification` or `evidence` workorder only
  for genuinely independent credentials, scheduling, ownership, or reusable
  fixtures; it never blocks implementation readiness.

The bullet count is a floor, not the measure. Three sentences can hide eighteen
edits, and a wave whose write scopes are disjoint can still be deadlocked. Two
checks close those gaps:

**Declare what the workorder consumes.** Every workorder carries a `## Consumes`
table naming each input it needs that the repository does not already contain,
and who produces it:

```markdown
## Consumes

| Input | Kind | Produced by |
|---|---|---|
| ontology release v1 (predicate allowlist) | artifact | WO-00-ontology-baseline |
| `src/app/settings.py` (feature flag) | file | WO-01-core |
| approved gateway endpoint/region | config | release-binding |
| `core.ids.encode` | code | exists-in-repo |
```

Kinds are `file`, `artifact`, `config`, `data`, `code`. Producers are a
workorder ID, `exists-in-repo`, `release-binding`, or `none`. A workorder ID
producer must also appear in `depends_on` — a consumed input is a dependency,
not a note. This is what catches the two failures the dependency graph cannot
see: a versioned artifact, seed dataset, or ontology that every workorder
references and none creates, and a file one workorder must edit to satisfy its
own acceptance criteria while another workorder owns the write scope. Disjoint
write scopes achieved by cutting a coupled seam produce two blocked workorders,
not two independent ones. An explicit `None.` is a valid answer.

**A library API is `exists-in-repo` only in the installed version.** When a
workorder relies on a specific option, function, flag, or hook of a third-party
library (`skipPollingIfUnfocused`, a driver setting, a middleware option), its
Scope Evidence proves that the API exists in the version the repository
actually installs: `npm ls <pkg>` / `go list -m <module>` plus a `grep` in the
installed sources (`node_modules/<pkg>/`, the module cache). Documentation or
examples of a newer major version are not evidence. When the API is missing,
the workorder names the replacement or the upgrade as a recorded decision
instead of leaving the worker to discover it (eval `library-api-installed-version`).

**Soft sizing proxies.** The validator warns — fatal under the `--strict` run
discovery must use — when a workorder exceeds six non-test `allowed_write_paths`,
three `dod_ids`, or ten negative cases. These measure the load the worker
actually carries. Split at a real seam, or record `oversize_justification` in
frontmatter saying why the slice cannot be cut without leaving something
half-applied.

Each workorder must be independently executable and include:

- V4 frontmatter from `references/delivery-contract.md`, including `kind`,
  `wave`, `surface`, `work_class`, `runtime_profiles`, non-empty bounded
  `allowed_write_paths`, `impact_radius`, and section-level `docs_to_read`;
- objective;
- task breakdown (1–3 atomic tasks, per the sizing rule above);
- a `## Consumes` table (or an explicit `None.`);
- allowed read paths and write paths;
- required AIRD docs to read, including any `inputs/` file the slice must match (`docs_to_read`);
- `$code-review-standards` references to load before coding/review (`universal.md`, `structure-reuse-performance.md`, plus stack-specific refs);
- exact behavior delta;
- contracts to preserve or change;
- `must_haves` with observable truths, required artifacts, and key links;
- acceptance criteria;
- verification steps;
- recommended agent role.
- a `## Shared Error And Public Wiring Pre-flight` section with a bounded
  search command and explicit results for the service-wide error mapper and
  public route/export/registration root (use a reasoned `not applicable` only
  when the slice exposes neither error nor public runtime behavior).

Workorders are the final test of AIRD depth. A delivery agent must be able to start with only the workorder and listed AIRD docs, then know exactly what to read, what to change, what not to change, and how to prove success. If a workorder still requires the parent conversation or asks the worker to decide architecture, return to discovery instead of starting delivery.

**Impact radius is decided here, not in delivery.** For every workorder that
changes a contract — an enum, a schema, a constant, a response shape, a public
signature — run one bounded search from the symbols it touches and enumerate
what locks them: consumer tests, snapshots and goldens, fixtures, generated
expectations, count/enum locks. Put those paths in `impact_radius` and inside
`allowed_write_paths`; `aird-validate.mjs` fails the workorder when a listed
path falls outside the write scope, because an executor cannot update what it
may not write. `impact_radius: []` is a valid answer when the slice genuinely
locks nothing, but it must be an answer, not an omission.

**The search is the evidence; a remembered list is not.** The scope a workorder
declares must come from a search you ran against *this* codebase, and the
workorder records the command that produced it in a `## Scope Evidence`
section — one line per closed set the slice widens:

```markdown
## Scope Evidence

| Declared paths | Search that produced them | Result |
|---|---|---|
| the six numeric-pin files | `rg -n "ALL_NODE_MODELS\)? ==\|EXPECTED_CONSTRAINT_COUNT ==" src/ tests/` | 6 files |
| the three source enumerations | `rg -n "VALID_SOURCES\|MappedSource" src/ \| grep -E "Literal\|frozenset"` | 3 files |
```

The validator requires the section and a search command in every row (an
explicit `None` line is a valid answer). This exists because a declared scope
carries the same failure mode as a gate that cannot fail: it looks complete and
proves nothing. Reusing the file list from a previous wave is the specific
habit this forbids — a closed set that
grew a third member, or a pin that moved to a new test file, is invisible to
memory and obvious to one `rg`. When the executor reports that the declared
scope was insufficient, that is a discovery defect and it is recorded as one,
not repaired quietly at delivery time.

The same rule applies to every closed enumeration the slice extends. A value
guarded in three places is not extended by editing one: the identifier will not
build, the validator will reject the node, and the fail-closed guard will refuse
forever — all three read as "the code is broken" rather than "the scope was
short".

This is the cheapest gate in the package. The alternative is the ordinary
delivery failure: a worker changes an enum, the snapshot test three directories
away was never in scope, and a whole fix cycle pays for a search that would
have cost one command here.

**Check shared error handling and public wiring before freezing scope.** For
every workorder that introduces or reclassifies an error, response, endpoint,
handler, method, job, or public API surface, run one bounded `rg`/`git grep`
from the service root and record the command plus result in the workorder:

- inspect the common service error renderer/mapper and include its path in
  `impact_radius` and `allowed_write_paths` when the accepted response mapping
  must change;
- inspect the route, export, dependency-injection, command, or handler
  registration root and include its path when the new method must be exposed;
- end the visible search result with `rg -c`, a tool-native count, or
  `tail -N`; store raw matches under package `evidence/`.

This is a discovery contract check, not a delivery repair. The strict validator
requires the section and its four fixed fields before review; the final combined
review verifies that `not applicable` claims are consistent with the workorder.

#### Hard Review Budget And Finding Cutoff

Discovery has exactly one reviewer-agent surface: one broad combined review at
the end of discovery, immediately before `accept-wave`, covering the target
wave and the whole package in one call. No reviewer during intake, discussion,
reconnaissance, product/UX, risks, design, prototyping, or workorder drafting;
no separate semantic/architecture/security/UX/integrity/closure/sanity rounds.
Specialist agents may author bounded artifacts or execute scoped gates, but
must not inspect the completed package for findings.

The ledger is `STATE.md` frontmatter — `review_calls_used`, `finding_cutoff`,
`review_coverage`, `findings:` with `closure_criterion` and `evidence_command`
per entry — and the validator enforces every field. Increment
`review_calls_used` before spawning; seal `finding_cutoff` when the response
returns; record the coverage the reviewer reports (`partial` earns exactly one
continuation of the same pass over the unread remainder, counted as the same
call). Close the registered IDs in one orchestrator-owned batch against the
original criteria, the named evidence, and strict validator output; never call
a closure reviewer. Closure costs as much as the review when it fans out: make small edits
yourself and give the rest to at most one fixer subagent that works the
findings in order on a lighter configured agent (`docs`/`worker`, low or medium effort). Never run parallel fixers over shared
documents — each re-reads the same large files, they collide on the same
sections, and the follow-up sync agent costs more than the parallelism saved. Post-cutoff discoveries are deferred unless they are
concrete critical-security or irreversible-data-loss evidence, which stops for
a user decision. The complete rules — retries, later waves, exceptions — are in
`references/delivery-contract.md` → Review Budget And Finding Cutoff.

#### Deterministic Validation And Final Combined Review

**One sync pass.** Decisions made after a document was written (prototype
review, workorder authors, a probe result) go into the decision table as they
come. Before the strict run they are applied in one pass: small edits by the
orchestrator, the rest by one agent. Do not start a sync agent after each
decision. A gap the author left in its own document goes back to that author as
a continuation, not to a new agent.

A user decision that arrives after the documents it changes were written (an
interview answer that overturns an assumption the TRD already encodes) is
applied by search, not by memory: `rg` the decision's keywords and the
replaced option's terms across the package, list every hit in the decision
table, and close each one in the sync pass — including acceptance scenarios
and the impact estimate, which are the sites most often left on the old
variant.

Run the validator with `--strict` while `STATE.md` is still `discovery`, after
all discovery artifacts and target-wave workorders are drafted but before the
single final combined review:

```bash
node "${CODEX_HOME:-$HOME/.codex}/skills/public/aird-delivery-loop/assets/scripts/aird-validate.mjs" \
  ".agent/aird/<feature-slug>" --strict
```

`--strict` is not optional here. Findings on workorders outside an accepted
closure are warnings by design, and before the first `accept-wave` *every*
workorder is outside a closure — so a bare run reports `PASS` on a structurally
broken package. Strict mode promotes those warnings to failures.

The validator also prints `waveDigest`, containing each accepted wave's
surface, dependencies, write scope, impact radius, and runtime profiles. Treat
that digest as the delivery pre-flight index; do not add a second hand-built
frontmatter summary to `STATE.md`.

Before the review plan, close requirement ownership yourself. The final
review most often spends its budget on two classes: "required by the TRD,
owned by no workorder" and "DoD item of the target wave with no owner" (eval
`requirement-ownership-before-review`). Run one bounded search per class: take
every observability signal, metric, limit, quota, and non-functional target the
TRD states as required, plus every DoD item of the target wave, and `rg` its
name against `workorders/` (output to `evidence/`, a count on screen). Each one
lands in a workorder of the target wave or in an explicit deferral paragraph of
`07-implementation-plan.md` that names the later wave. Count each target-wave
`DOD-NN` inside `Acceptance Scenarios` the same way: a boundary-observable item
with zero rows is a gap. Fix the gaps before the
review; integrity item 4 stays in the review, which should find nothing to add.

Before starting the single final combined reviewer, post a **structured review
plan** directly in chat using `assets/templates/final-review-plan.md`. This is
the user-readable synthesis of the completed discovery phases, not a directory
listing and not raw workorder frontmatter. It explains the business goal,
end-to-end behavior, fixed decisions, implementation waves, verification plan,
material risks, and exactly what the final review will challenge. Write it in
plain Russian without unexplained abbreviations or English jargon. This is a
routine checkpoint, not a new approval gate: incorporate any correction the
user provides; otherwise continue to the already-authorized final review.

Fix structural errors without opening a review loop. Once every artifact for
the target wave is final and strict validation passes, run the one broad
combined review with monotonic finding IDs (`F-0001`, `F-0002`, ...). It checks
the wave's semantics and this whole-package integrity checklist in the same
call:

1. **Reference integrity.** Every `R-`, `G-`, `DOD-`, and `WO-` ID cited in any
   document resolves to a definition. The validator checks R/G/DOD references
   in root-level Markdown; check WO references and nested documents in this
   review. Read its output
   rather than re-deriving it.
2. **Producer closure.** Every `## Consumes` row resolves, and every named
   versioned artifact, ontology, policy version, seed dataset, fixture realm, or
   config contract appearing in the contracts has a producing workorder or a
   release-binding row with an owner.
3. **Vocabulary closure.** Every capability, flag, state, and enum value used in
   a matrix, contract, or acceptance criterion is defined somewhere in the
   package. Flag the reverse too: a term defined and never used is usually a
   decision that moved without the document following.
4. **Runtime-requirement ownership.** Every observability signal, metric, alert,
   limit, and quota the TRD states as required maps to a workorder or is
   explicitly deferred to a named later wave. "Specified but unowned" is the
   most common silent gap in a technically strong package.
5. **Blocker reality.** Every `STATE.md` blocker has an owner, the waves it
   blocks, and a resolution action — and none of them blocks a wave you are
   about to accept.
6. **Shared handler and public wiring closure.** Every workorder that changes
   an error or public runtime surface inspected the service-wide error mapper
   and route/export/registration root; every needed integration path is inside
   both `impact_radius` and `allowed_write_paths`.
7. **One source per repeated rule.** A behavioural rule stated in more than one
   artifact (TRD, data model, contract, workorder) - what is masked or cut,
   on write or on read, for which datasets or roles - has one owning source
   (the contract for runtime behaviour, the data model for storage) and the
   other places reference it instead of restating it. The reviewer greps the
   rule's keywords across the package; two statements that differ in scope or
   condition are a blocking finding, decided before acceptance rather than by
   the delivery reviewer (eval `one-source-per-rule`).
8. **Transition closure.** The reviewer walks every asynchronous or external
   boundary step by step on its own and compares the points it finds with the
   TRD `Transition Closure` table. A point missing from the table, a recovery
   owner whose workorder does not implement that recovery, a status of the
   other side with no handling, a hook nobody calls on that path, a human
   decision lost on delete or restore, or an outcome the data model cannot
   store is a blocking finding. A race is stated as one concrete schedule of
   events, so the fix can be tested against it (eval
   `transition-closure-in-final-review`).

These are the final allowed blocking `F-` IDs. After all registered findings
meet their original closure criteria, fetch the target base again and record
the acceptance:

```bash
node "${CODEX_HOME:-$HOME/.codex}/skills/public/aird-delivery-loop/assets/scripts/aird-contract.mjs" \
  accept-wave ".agent/aird/<feature-slug>" --wave W1 --base origin/main
```

Use the actual target ref and wave. This command fails on a stale/diverged
branch and writes `REVIEW-MANIFEST.json` with per-workorder hashes. If a base or
workorder contract changes, run one final combined review only when the
invalidated wave is again complete. Do not review the same unchanged hash again
during delivery.

Use `assets/templates/state.md`, `assets/templates/aird-package.md`, `assets/templates/discussion-log.md`, `assets/templates/ui-spec.md`, `assets/templates/ui-prototype.md`, `assets/templates/workorder.md`, `assets/templates/final-review-plan.md`, `assets/templates/discovery-summary.md`, and `assets/templates/continue-here.md` when creating artifacts or pausing.

## Mandatory Discovery Summary

After the package, final combined review, finding closure, and accepted-wave
manifest are complete, create `DISCOVERY-SUMMARY.md` from
`assets/templates/discovery-summary.md`. This is the user's independent audit
document, not a short handoff note and not a list of links. It must be written
in clear Russian under the Language And Clarity Standard and must remain useful
to a reader who has not seen the conversation or the other AIRD files.

The summary must explain, in one coherent description:

1. the goal, user-visible result, scope, and explicit non-goals;
2. the complete end-to-end operating sequence, from the initiating action to
   the final observable result, including actors, system steps, data/state
   changes, synchronous or asynchronous boundaries, failure paths, retries,
   fallbacks, and rollback where relevant;
3. the responsibilities of every affected component, service, module, storage
   system, and external dependency, and how they interact;
4. the fixed interfaces, data structures, migrations, compatibility rules,
   permissions, security controls, observability, rollout, and recovery model;
5. every load-bearing architectural decision: what was chosen, why, which
   serious alternatives were rejected, and what consequence the choice has;
6. the user flow and interface states for user-facing work;
7. material risks and assumptions, the evidence collected for them, and what
   remains uncertain;
8. the implementation sequence by waves and workorders, with dependencies and
   the concrete result of each stage;
9. how quality gates and completion criteria will prove that the delivered
   behavior is correct;
10. blockers, deferred work, and an explicit verdict on whether delivery may
    start.

Reconcile the summary against the source artifacts before publishing it. It
must introduce no new decision and must cite the exact AIRD file or workorder
for details that a delivery agent will need. A terse bullet list, a directory
listing, or a path-only response does not satisfy this gate.

It is a digest, not a second copy of the package: at most 25 KB (the reading
budget), one to three sentences per point with a link to the exact file and
section for detail. The ten points above are the checklist of what it must
cover, not ten essays. Write it before the final `--strict` run while
`status` is still `discovery`, so the budget is checked.

## Process Metrics And Loop Improvement

After `accept-wave` succeeds and `DISCOVERY-SUMMARY.md` is written — before the
final response — run the end-of-loop improvement phase from
`references/process-metrics.md`:

1. Run the metrics script; it derives every field it can from the package,
   writes `.agent/aird/<feature-slug>/metrics/discovery.json`, appends the
   same line to `~/.agent/aird-metrics/history.jsonl`, and prints the
   comparison and fired signals:

   ```bash
   node "${CODEX_HOME:-$HOME/.codex}/skills/public/aird-delivery-loop/assets/scripts/aird-metrics.mjs" \
     ".agent/aird/<feature-slug>" --kind discovery --runtime codex \
     --extra '{"discovery_iterations": 1, "strict_validator_fixes": 3, "scoped_corrections": 0}'
   ```

   Pass through `--extra` only what the orchestrator alone knows (its own
   phase log). Never retype a derivable number; a value nobody can derive
   stays `null`, never an estimate.
2. Read the printed comparison (`tail -n 20`, same kind; same profile when at
   least 3 records share it). Delivery-reported package defects
   (`discovery_defects` in delivery records) are **this loop's** lagging
   quality measure — read them during the comparison.
3. A systemic signal (fired in this run and in a compared previous run, or any
   ⚠-signal) must append a proposal to
   `~/.agent/aird-metrics/improvement-backlog.md`; a first-time signal becomes
   a watch item. Deduplicate against existing entries. Never edit skill files,
   references, templates, or validator scripts yourself — proposals wait for
   an explicit user decision, and an accepted proposal is applied to both the
   Claude and Codex skill copies with its eval case per the contract.

The phase is bounded — a few compound bash commands, no subagents, no reviewer
calls — and it never blocks readiness: if the store is unreadable, record what
you can, note the skip in the final response, and continue.

## Loop Exit Criteria

The AIRD package is ready for delivery when at least the earliest useful wave
meets all of these conditions:

- every risk listed in `existential_risks` is `proven`, with a probe evidence file that exercised the real production path (a spike-only wave is the one exception, and it may contain nothing but the spike);
- every proven risk names its `real_boundaries`, declares `faked_boundaries` (`[]` counts, and asserts nothing was substituted), and has a `claim_locked_at` older than its probe evidence;
- intake, discussion log, PRD, risk register, TRD, implementation plan, quality gates, and DoD exist;
- `DISCOVERY-SUMMARY.md` exists, is consistent with the accepted package, and
  gives the user the complete Russian-language process and architecture audit
  required by the Mandatory Discovery Summary;
- UX framing and UI spec exist for user-facing UI, dashboards, forms, workflows, or visual changes;
- a short UI prototype note with the user's verdict exists for user-facing UI, dashboards, forms, workflows, or visual changes;
- the UI spec cites the current design system and application evidence,
  includes a component/token reuse map, and lists accepted deviations; no
  unexplained parallel visual language remains;
- every implementation slice in the wave's dependency closure has a V4 workorder with allowed write scope;
- every workorder in that closure passes the sizing rule and profile budget;
- every workorder in that closure has its `Must Haves` sections filled (Truths, Artifacts, and Key Links where wiring matters);
- every workorder in that closure declares `## Consumes`, and every `Produced by` resolves to a workorder it depends on, to `exists-in-repo`, or to an owned `release-binding` row;
- the accepted wave names a `user_observable_outcome` and a PRD persona in `09-dod.md`, or `platform_slice_approved: true` records the user's decision to accept a platform slice;
- every boundary-observable DoD item of the accepted wave has at least one `Acceptance Scenarios` row in `09-dod.md` with a literal expected result and a named public boundary; main-path, irreversible, financial and data-destroying rows are `Approved: user` (with no user available: reversible rows are `agent` and recorded `defaulted`, irreversible ones are `unconfirmed` blockers);
- `STATE.md` declares structured `blockers:`; none is unresolved with `needs_user_decision: true`, and none blocks the accepted wave;
- a `deep` package states non-functional targets (scale, latency/performance budget, cost) or records why they do not apply;
- UX artifacts are `accepted` only when a workorder exists that can consume them; otherwise they stay `reviewing` so they do not go stale waiting for a blocked wave;
- the single final combined review covered semantic and whole-package integrity,
  its finding cutoff is sealed, and its registered findings are deterministically
  closed without another reviewer;
- API/data/model changes are explicit;
- quality gates are mapped to the DoD;
- every edge case declared in `01-prd.md` is named in the `edge case -> gate`
  mapping, and every gate command and workorder evidence command in the
  accepted wave was executed once when written, with its output or its
  stated reason for being legitimately empty recorded;
- every gate that protects a live-service workorder has a `Baseline Runs` row
  naming the delivery base revision and an evidence file from a run with its
  services;
- documentation passes the depth standard: key docs record decisions, rationale, evidence, rejected alternatives, assumptions, and delivery implications proportional to risk;
- every medium/high risk has a mitigation owner and evidence gate;
- open questions are non-blocking or assigned to a workorder/spike;
- no worker in the accepted wave needs the full parent conversation to understand its task;
- the target base is current and `REVIEW-MANIFEST.json` contains an accepted,
  hash-matching entry for the wave.

Later draft, blocked, unreviewed, verification, evidence, and review workorders
do not block this transition. Set `STATE.md status: ready_for_delivery` once at
least one wave qualifies. `$aird-delivery-loop` derives the actual ready waves
from the manifest and frontmatter.

Before setting `status: ready_for_delivery`, set `ready_for_implementation: ready` and run the deterministic state check — this proves `STATE.md` matches the filesystem instead of rubber-stamping it (still `--strict`: the package is still in discovery):

```bash
node "${CODEX_HOME:-$HOME/.codex}/skills/public/aird-delivery-loop/assets/scripts/aird-validate.mjs" ".agent/aird/<feature-slug>" --strict
```

The validator proves structure, typed routing, sizing, write-scope collisions,
the dependency graph, `## Scope Evidence`, risk/gate/DoD wiring, Gate→DoD and
Edge Case→Gate coverage, readiness fields against status, the review ledger,
the product-first detour budget, profile budgets, accepted hashes, and Git-base
freshness. It does not replace the one final combined discovery review.

If these conditions are not met, run another scoped discovery loop instead of starting implementation. Cap discovery at 3 iterations; if conditions still are not met after the third, escalate to the user with the remaining gaps and a recommended default rather than looping again.

On pause or blockage, write `.continue-here.md` from `assets/templates/continue-here.md` with exact next action, completed work, blockers, and required reading.

## Scoped Correction (a late-discovered wrong assumption)

When delivery disproves an assumption the package was built on, the default
reaction — rerun discovery — is almost always wrong and expensive. Correct one
decision, not the whole package:

1. Record the disproof: set the risk to `refuted` in `existential_risks` with
   the probe evidence path, and log the real contract in `00-discussion-log.md`.
2. Take the replacement decision through the phase-2 discussion gate as a single
   question with options and a recommendation. One decision, not a re-interview.
3. Probe the replacement through phase 3.5 **before** editing downstream design or workorders, with
   the same real-path rule. A second wrong assumption costs more than the first. Once the replacement
   is proven, move the refuted existential entry (with evidence) to the
   discussion log, retain its R-id as a superseded risk-register row pointing
   to the replacement, and keep only the proven replacement in active
   `existential_risks`. Never relabel the disproven claim as proven.
4. Compute the blast radius from the risk's `Affects` column plus
   `grep`-able references: usually a section of `04-trd.md`/`05-api-contracts.md`
   and the workorders whose `risk_ids` include it, plus the `Acceptance
   Scenarios` rows that cite the changed contract (a changed `user` row is
   re-asked). Edit only those.
5. Re-run the validator with `--strict`, then re-accept only the invalidated
   wave. Unchanged accepted waves keep their hashes and are not re-reviewed.

Everything the disproof did not touch stays accepted. Rewriting a valid PRD
because an API contract changed is the same waste in the opposite direction.

## Final Response

Write the final response in clear Russian as the *updated review plan* the
user already saw before the final review — what and why, the end-to-end flow
in one coherent sequence, fixed business and technical decisions with rejected
alternatives, implementation waves, proof of readiness, risks and open items,
and the delivery verdict — incorporating the final review's closed findings
without reprinting raw reviewer output. Give the AIRD path and the path to
`DISCOVERY-SUMMARY.md`.

`DISCOVERY-SUMMARY.md` is the full audit document and already lives on disk;
do not reprint it in chat (the delivery loop's "no duplicate transport" rule
applies here too). The response is the digest that lets the user decide
whether to open it, proportionate to the package: a lite package earns a
screenful, a deep one a page. Do not replace the explanation with a terse list
of agents, workorders, or file links either. Avoid unexplained abbreviations
and English terminology; retain an exact technical term only when needed and
explain it in Russian on first use.

End the response with the «Улучшение процесса» block required by
`references/process-metrics.md`: the few metrics most worth attention with
their comparison against previous AIRD runs, fired signals, and the generated
proposals that need a user decision — or an explicit «системных отклонений
нет».

## Efficiency behavior checks

When changing profile routing, use the local reversible, auth/migration and multi-service scenarios in `references/evals/efficiency.md`; evaluation is separate from ordinary discovery.
