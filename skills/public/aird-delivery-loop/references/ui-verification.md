# UI and usability verification

A delivered wave is **user-facing** when one of its completed accepted
workorders has `surface: frontend|mixed` and `runtime_profiles` includes
`browser`. `02-ui-spec.md` and `02-ui-prototype.md` define the contract but do
not independently classify a backend-only wave as user-facing. Browser
verification is then required; "I read the code and it looks right" is not
evidence. Do these steps; do not narrate them as done without running them:

1. **Launch a target.** Start the dev server / build a preview in the background with output to a log file, and get a concrete URL — or identify an already-running one. No running target → mark the gate `blocked-no-evidence`, escalate, do NOT mark complete. (This is the step the loop most often skips.)
2. **Drive it in a real browser — inside a QA subagent.** Spawn `qa` with the `verify-on-browser` (CDP) or `playwright` skill loaded. It navigates the URL, walks the primary flow from `02-ux-problem-framing.md`/`02-ui-spec.md` plus each required state (happy, empty, loading, error, permission-denied), and **saves a screenshot file per state**. Screenshots stay on disk; the subagent returns a per-state pass/fail verdict plus file paths. The orchestrator never loads image bytes into its own context.
3. **Usability check — route by target, and check the tooling first.** Compare
   the running UI against the accepted prototype direction and mock states,
   with intake from `02-ui-spec.md`/`02-ui-prototype.md`. Two routes, and only
   one of them works inside `qa`:
   - **Web UI (default):** the same or a second `qa` subagent walks the flow
     with `verify-on-browser`/`playwright` — the tools it already has — judging
     hierarchy, affordances, wording, error recovery, and state clarity, not
     just "did the click work". Record `usability_method: browser`.
   - **Desktop/native target:** this needs the `usability-tester` skill, which
     drives Computer Use. `usability-tester` is a skill, not an agent — never
     spawn it as an `agent_type` — and `qa` has no Computer Use tools, so a
     `qa` subagent **cannot** run it. Run it from a context that does have
     them, and record `usability_method: computer-use`.
   - **Neither available:** set `usability_result` accordingly and
     `blocked_reason` to the missing capability. Do not report a usability pass
     that no one performed.
4. **Record evidence.** Write `10-ui-verification.md` from
   `assets/templates/ui-verification.md`: fail-closed frontmatter, preview URL,
   supported browser tool, executed/passed/failed/skipped state counts,
   screenshot paths for every passed required state, usability verdict and
   method, and issues found/fixed. A concrete observation without a screenshot
   cannot pass a required UI state. This file is what the fail-closed rule and
   `aird-validate.mjs` require.

   Declared verdicts decide the gate, not narrative: unavailable or deferred
   evidence is expressed through `blocked_reason` and per-state
   `blocked-no-evidence` table rows. Write the real history in the prose,
   including problems you hit and fixed — describing a resolved failure is
   expected and never blocks completion.

If a live preview is unavailable, a `qa` review against the UI spec may record useful partial evidence, but the browser gate remains `blocked-no-evidence`. Record the fallback in `10-ui-verification.md`, set `STATE.md` to `paused`, and keep release `NO-GO`; never report delivery complete.
