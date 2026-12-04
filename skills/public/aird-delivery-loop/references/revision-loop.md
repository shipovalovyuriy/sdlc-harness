# Bounded Revision Loop

Use this when reviewer, QA, browser, usability, security, or test gates find issues.

Rules:

1. Group all findings from one wave/final verification pass by affected DoD
   boundary, dependency, and overlapping write set.
2. Record the starting issue count.
3. Use [a finding note](../assets/templates/finding-note.md) for a local
   restoration and [a fix workorder](../assets/templates/fix-workorder.md)
   when the repair needs a substantial slice. Classify impact and root cause
   on the existing finding for the metrics contract. Assign the group under
   [the execution rule](../SKILL.md#2-execute-and-checkpoint).
4. Run impacted author checks after each fix, but do not spawn a reviewer while
   sibling fixes in the same finding group remain open.
5. After the group is author-complete, the orchestrator closes findings with
   eligible evidence using the rule below. Batch the remaining judgment calls
   into one restricted review of open IDs and fix-caused hunks. Run the
   required impacted runtime gates. Blind-acceptance findings close on their
   suite rerun, and their hunks enter the wave broad review.
6. Stop as passed when no blocking findings remain.
7. End the current fix loop after three closure attempts or when the blocking
   count stops decreasing. The orchestrator uses the evidence to select one
   bounded change of approach when the next diagnostic or fix is within
   authorized scope and budget. Keep the finding open and pause with a concrete
   blocker if that route is exhausted. The attempt count alone is a status
   update. Ask the owner only for the decisions listed in the main skill.

## When a repeatable check can close a finding

Use the existing finding note and evidence location. The independent verifier
selects or writes the check, fixes its expected result and required case set,
and records the command and versioned or hashed check inputs before the fix.
The run on the defective revision must reach the named assertion and show
the specific violation. Save the revision, observed result and evidence path.

After the fix, the orchestrator runs that same check, including its original
fixtures and assertions, directly on the candidate. All named cases must
execute and pass. Record the tested revision or identify the exact tree if
uncommitted, and link both runs before marking the finding closed. Rerun after
any subsequent change that affects the check or the behavior it covers.

Use this route when the original check and scoped diff cover the entire
closure criterion. Author-only evidence, changed expectations or fixtures,
a crash or skip, and newly affected behavior outside the check leave closure
open. Keep independent review when the fix changes an unverified boundary or
requires judgment about security, data integrity, migration, or another risk.
An observed failure stays open for repair. The accepted wave and release
gates still apply.

When a related defect returns, define the behavior that must hold across the
affected paths before the next authorized fix. For retries and overlapping
operations, include partial success, late responses and the relevant response
orders in one check set. Ask a reviewer a specific remaining question when
the reproductions cannot settle it.

Blocker report:

- finding group;
- attempts made and the observation that distinguishes the remaining causes;
- remaining blockers;
- recommended bounded action, expected effort when known, and the user-visible consequence of stopping;
- whether to continue, narrow scope, change approach, defer, or abort.
