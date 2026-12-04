# Context boundary and handoff

Use the current wave's workorder status, `STATE.md` and existing
[checkpoint template](../assets/templates/continue-here.md). At routine
checkpoints record the slice, evidence, blocker and exact next action.
Archive older-wave slice entries to `evidence/state-archive.md` when the
active wave changes. Keep counts in their evidence file.

In Factory use its measured context, `sf_slice_begin` and `sf_handoff`.
In standalone mode use the measured context when available; transfer after
six slices or at 70% context, whichever comes first. Stop also when context
is exhausted, the session has compacted or injected a summary, or a
bounded recovery attempt leaves state ambiguous. Retry a truncated read
once for the missing section before treating it as ambiguous.

At the boundary save current revisions, active writers, uncommitted paths,
current-wave evidence and exact next action with the appropriate
`checkpoint_kind` in `STATE.md` and `.continue-here.md`. Resume in a fresh
root from those records. Where a fresh root cannot be opened automatically,
report the specific action needed to resume. Gate blockers remain visible
in state and release readiness.
