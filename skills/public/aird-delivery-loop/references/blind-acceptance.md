# Blind acceptance

The acceptance suite is written by an author who never sees the implementation,
and the implementer — the orchestrator included — never sees the suite. The
scenarios are the accepted contract; the suite is only their executable form.
A scenario belongs first to the earliest wave whose workorders reference any
of its `DoD` ids through `dod_ids`; later waves keep it as a regression check.
A wave's new rows are those it first owns; its gate covers those plus all
earlier waves' rows. Future-wave rows do not block it.

1. **Start at wave pre-flight, before the wave's first slice.** Spawn one
   `test-author` — a verification spawn that needs no implementation-worker
   justification. It works in one acceptance worktree per package, outside the
   repository root, on `aird/<slug>-acceptance`: cut from the delivery base for
   the first wave; for a later wave, merge the delivery head at this pre-flight
   into it first. That tree is the wave's base — the pre-change code and none
   of the wave's diffs; a test author started after the wave's first slice is
   not blind. Its brief is the wave's scenario rows, the contract and UI-spec
   sections they name, and the service start commands from the `Baseline Runs`
   table of `08-quality-gates.md`. Never pass a workorder's Task Breakdown,
   implementation notes, evidence, or a diff. Record branch, worktree path,
   immutable pre-flight base commit, suite commit, and red-first verdict in `.continue-here.md`; a resumed
   session that finds a suite commit for the wave does not respawn.
2. **Suite contract.** For policy-2 packages, confirm `verification_inputs` and `verification_environment` in STATE.md from the actual configured runtime; do not invent a stable environment identity.
    Tests live in `acceptance/<slug>/` of that worktree,
   drive only public boundaries, one test per `AS-NN`.
   `acceptance/<slug>/run.sh <absolute target-dir>` resolves its own paths from
   its directory, runs the suite against the checkout at the target, and writes
   `results.json` next to itself —
   `[{"id":"AS-03","status":"passed|failed|skipped","expected":"…","actual":"…"}]`
   — exiting non-zero when anything failed or was skipped.
   For external dependencies, commit a short `preflight.sh <target-dir>`
   alongside it. Factory runs it in the same environment and stops on a
   preparation failure before spending time on scenarios. Report the missing
   prerequisite without secret values.
3. **Red first.** In Factory the author starts
   `sf_run_acceptance({ baseline: true, waitSeconds: 0 })` after registration
   and reports the run ID or verdict. Implementation continues in parallel.
   Wait by `sf_run_acceptance({ runId })`. In standalone mode the author runs
   on its own tree (the base). Every new-behaviour row of the wave
   must be `failed` there, and earlier waves' rows `passed`. `skipped` is not
   red. A row that passes on base measures nothing: the test author fixes it,
   or keeps it and adds `"note": "pre-existing: <reason>"` to its result.
   Without the runtime the base needs, red-first is `blocked-no-evidence`:
   implementation proceeds, and red-first must run before step 5.
4. **Firewall.** Do not open any file under the acceptance worktree except
   `results.json` — and from it only `id`, `status`, `expected`, `actual`.
   Preparation failures use `phase: "preparation"` and cannot prove red-first. Results reaching their actual assertion use `phase: "assertion"`; missing phase remains legacy-compatible.
   The runner also checks `note: "pre-existing: <reason>"` for baseline passes.
   Do not ask for test code, fixtures, or stack traces. Implementer tests are
   author checks; they never close this gate.
5. **Run after integration**, once project checks and Red-first pass. Start
   the integrated reviewer in parallel on the same candidate, subject to
   project gate ordering. Browser scenarios with a backend runtime profile
   run after Backend Runtime Verification. In Factory launch with
   `sf_run_acceptance({ waitSeconds: 0 })` and read results by `runId`.
   Otherwise run
   `<acceptance worktree>/acceptance/<slug>/run.sh <delivery checkout root>`
   with output redirected to evidence. Copy `results.json` to
   `evidence/acceptance-<wave>.json`. The gate is `pass` only when every row of
   this and earlier waves is `passed`; `skipped`, or a row missing from
   `results.json`, is `blocked-no-evidence`. Re-run after the wave's last fix
   cycle: the gate's evidence is the run on the final tree. The suite must be
   committed before running; changing it invalidates prior red-first evidence,
   so repeat red-first on the recorded base before judging the new suite.

When a scenario fails, use [acceptance failures](acceptance-failures.md).
Use a targeted observation on the same candidate to resolve an uncertain
failure before another full run; keep the final complete suite as the gate.
Keep the suite branch separate. The owner decides whether to merge it as a regression suite.
