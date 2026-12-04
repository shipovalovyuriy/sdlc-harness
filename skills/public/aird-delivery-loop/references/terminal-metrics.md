# Terminal delivery metrics

At the terminal outcome of the delivery run — `status: complete`, or a terminal
`paused`/`NO-GO` with an escalation — run the end-of-loop improvement phase
from the [process metrics contract](../../aird-discovery-loop/references/process-metrics.md) (the canonical
contract):

1. Run the metrics script; it derives what the package on disk can prove
   (slices from `STATE.md` and `evidence/state-archive.md`, gates, findings,
   hard stops, verification evidence), writes
   `.agent/aird/<feature-slug>/metrics/delivery-<wave>.json`, appends the
   same line to `~/.agent/aird-metrics/history.jsonl`, and prints the
   comparison and fired signals:

   ```bash
   node "${CODEX_HOME:-$HOME/.codex}/skills/public/aird-delivery-loop/assets/scripts/aird-metrics.mjs" \
     ".agent/aird/<feature-slug>" --kind delivery --wave W1 --runtime codex --outcome complete \
     --extra '{"workers_spawned": 0, "worker_reasons": {"economic_routing": 0, "parallelism": 0, "context": 0}, "gates": {"first_pass": 6}, "findings": {"fix_cycles": 1, "max_revision_attempts": 1, "escalations": 0}, "discovery_defects": {"impact_radius_misses": 0, "proxy_probes": 0, "oversized_workorders": 0, "consumes_gaps": 0}, "package_rework_files": 0, "plan_deviations": 0, "auto_compactions": 0}'
   ```

   Pass through `--extra` only what the orchestrator alone knows from its
   delivery brief and slice log; a value nobody can derive stays `null`,
   never an estimate. An escalated or paused run records the same schema
   with `--outcome escalated`: failed runs are the most valuable records.
2. Read the printed comparison (`tail -n 20`, same kind; same profile when at
   least 3 records share it). Any nonzero `discovery_defects` value is a
   **discovery-skill** signal — the proposal it produces targets the discovery
   skill's rules, not this file.
3. A systemic signal (fired in this run and in a compared previous run, or any
   ⚠-signal) must append a proposal to
   `~/.agent/aird-metrics/improvement-backlog.md`; a first-time signal becomes
   a watch item. Deduplicate against existing entries. Never edit skill files,
   references, templates, or validator scripts yourself — proposals wait for
   an explicit user decision, and an accepted proposal is applied to both the
   Claude and Codex skill copies with its eval case per the contract.

For the owner-escalation pilot, at the first terminal wave with this policy,
review its existing delivery question history once. Record in the process summary
how many owner questions the package, prior answers or authorized technical
work could already resolve. Identify repeated requests for the same decision.
Separate mandatory permissions and hard-limit decisions. Mark incomplete history
as unknown. Use existing records; the count is informational.

Record once at the terminal outcome. The phase is bounded like everything else here: a
few compound bash commands, no subagents, no extra reviewer calls, and it never
blocks completion or changes the release verdict. If the store is unreadable,
record what you can, note the skip, and continue.

Close with the process improvement block defined by the contract.
