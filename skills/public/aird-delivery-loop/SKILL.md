---
name: aird-delivery-loop
description: "Execute and verify an accepted AIRD wave. Use when explicitly asked to run AIRD delivery or implement workorders from an accepted AIRD package."
---

# AIRD Delivery

Deliver a working result for the accepted wave and show the evidence for its
Definition of Done (DoD). Own delivery decisions within the accepted contract.
Use Russian for AIRD reports and prompts. Preserve validator keys and headings.

## 1. Start the accepted wave

- Read the current position and exact next action in `STATE.md`,
  `REVIEW-MANIFEST.json`, and the result of `node <skill-dir>/assets/scripts/aird-validate.mjs <package-dir>`.
  Select the earliest ready wave, or the valid accepted `active_wave`. Use the
  validator's `waveDigest` for dependencies, scope and runtime profiles.
- Keep a short brief for this wave with its workorder order, locked decisions,
  exact write paths and impact radius, required checks and mapped DoD.
  Read only selected workorders and their named `docs_to_read` sections.
- A missing implementation contract, oversized workorder, moved base or changed
  accepted hash is scoped to the affected wave. Use
  [pre-flight](references/preflight.md) for recovery, and before changed
  public contracts, auth/protocol/restart boundaries or an accepted prototype.
  Missing runtime access blocks the affected verification, while reversible
  implementation can continue.
- If `09-dod.md` has acceptance scenarios, follow
  [blind acceptance](references/blind-acceptance.md) from the wave's pre-flight.
  Fix the base and start the independent author before the first implementation
  slice. Start Red-first on registration in parallel with implementation.
  Keep the suite separate from the implementation.
- In Factory use `sf_transition` for status, `sf_slice_begin` for slices and
  Factory tools for agent dispatch, continuation and handoff. Use the
  [delivery contract](../aird-discovery-loop/references/delivery-contract.md)
  for standalone status transitions or lifecycle recovery.

## 2. Execute and checkpoint

- Keep one owner for a coherent slice and one writer per path. Do the next
  dependency-ready slice in the current session when it fits. Delegate for a
  cheaper suitable worker, genuinely disjoint parallel work, context headroom,
  or a required independent check. Read [delegation](references/delegation.md)
  only when dispatching or transferring implementation work.
- Give the implementer exact paths, the expected result and targeted checks.
  The implementer runs the checks, links evidence and, for a changed
  user-facing action, shows it on the working system when applicable.
- Inspect the scoped diff and author evidence. Update workorder status and
  record the verdict, evidence, blockers and next action in the existing
  [slice template](assets/templates/state-slice-entry.md). Keep full logs
  on disk and carry forward only the relevant result and evidence path.
  Revalidate changed AIRD artifacts at the checkpoint.
- On an ordinary checkpoint, take the next ready action. At a context or slice
  boundary, interruption or ambiguous recovery, use
  [checkpoint and handoff](references/checkpoint-handoff.md).
  Record a requirement violation as a blocker while resolving it.

## 3. Verify the integrated wave

- Transition through `implementation_complete` and `verifying`. Run the
  accepted commands from `08-quality-gates.md`. Route by accepted
  `surface`, `runtime_profiles` and the
  [gate rules](references/verification-gates.md).
- Use [backend runtime verification](references/backend-runtime-gates.md)
  for an applicable runtime profile. Use [browser and usability verification](references/ui-verification.md)
  for an accepted frontend or mixed browser profile. Use mapped security and
  docs coverage when required.
- Run the blind suite after integration and project checks, and after backend
  runtime verification when its browser scenarios depend on that runtime.
  Start the mapped reviewer once on that integrated candidate in parallel
  with blind acceptance, unless a project gate requires ordering. QA follows
  its runtime requirements. Cover terminal cross-wave changes once if unreviewed.
- A gate passes only when its required assertions executed on the target and
  there is concrete evidence. Required skips, crashes and unavailable checks
  are `blocked-no-evidence`. Save commands, target, observed results and
  evidence references in the package.

## 4. Resolve findings

- For a failed acceptance scenario, use its last reached step, public
  observation and accepted requirement to decide the owner. Open
  [acceptance failures](references/acceptance-failures.md) when a scenario fails.
  Obtain new evidence before repeating a fix for the same symptom.
- Group confirmed findings by a shared cause or overlapping write paths.
  Before assigning them, reconcile the failing surfaces with the fix brief.
  The orchestrator adds exact omitted files already owned by the wave after
  checking for overlapping writers. Keep accepted workorders intact.
  A worker reports any omitted path and finding ID to the orchestrator.
- Apply [the revision loop](references/revision-loop.md). Re-run a frozen
  independent check when it covers the entire finding. Send remaining
  judgment calls to a single restricted reviewer for open IDs and fix hunks.
  Keep a failed finding open. Blind acceptance closes on its own suite run.
- Resolve routine technical decisions from the package and evidence. Reuse
  owner answers. Ask the owner only for a material choice of result or scope,
  missing access only they can provide, required authorization, or acceptance
  of residual risk. At the retry limit follow the revision loop and report any
  blocker. Ask one question only when the next action needs an owner decision.

## 5. Finish

- Prove the mapped DoD and required checks on the final candidate. Check final
  blind-acceptance evidence after fixes when applicable. Validate the exact
  package with `aird-validate.mjs --json` and save
  `evidence/final-validation.json`. Require `ok: true` and a status matching
  the readiness or completion claim.
- Record `ready_for_release` then `complete` only after verification allows
  both. A deferred required check or owner waiver leaves the release as
  `paused` / `NO-GO`.
- At a terminal outcome run [delivery metrics](references/terminal-metrics.md)
  once. Report what works, evidence, remaining risk and time from
  `implementation_complete` to `complete` when both events are recorded.
  Mention the acceptance branch for a wave that used blind acceptance.
