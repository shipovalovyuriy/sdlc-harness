# Conditional pre-flight checks

Start from the validator's ready waves and wave digest. A moved base or
changed accepted hash invalidates only the affected wave and requires
re-review there. A legacy package may be structurally normalized to V4 for
the selected wave and its dependencies. Route an incomplete or changed
product contract back to discovery.

Use the [workorder contract](../../aird-discovery-loop/references/delivery-contract.md)
to check dependency closure and verifiable requirements. A workorder should
have 1–3 atomic tasks and fit one executor below about half its context
window; an oversized workorder blocks its own wave. Historical migration
changes block the affected implementation.


Discovery declares the impact radius. Every contract-changing workorder carries an `impact_radius` list
naming the enum/schema/count locks, snapshots, fixtures, generated expectations,
and direct consumer tests it touches, all inside its write scope;
`aird-validate.mjs` fails the workorder otherwise, so pre-flight already caught
an undeclared or out-of-scope radius.

Before implementing or spawning a contract-changing slice, spot-check that
declared radius with one bounded search from the symbols actually being changed,
and enumerate or run the relevant existing regressions. A correct declaration
costs one command to confirm. If the search finds a lock the radius missed,
that is a discovery defect: repair the package before acceptance, or route an
already-accepted wave through the smallest scoped contract revision before
starting. Do not manufacture a later fix-agent cycle. Record the searched paths
and the result in the delivery brief.

For an auth/API/protocol/restart-sensitive workorder, perform one bounded
plumbing check before spawning implementation. Record a four-column table in
the delivery brief: required datum, trusted source, durable restart source, and
server-side recheck. Missing project/build/tenant IDs, credentials, cursor
state, or restart bindings are contract blockers; route them to one scoped
revision before code. This is not a broad semantic re-review.

**The plumbing check tests the real payload, not an equivalent one.** Discovery
proved the external contract at its phase-3.5 probe gate; pre-flight confirms
that the code path still emits what that probe accepted: drive the actual
serializer/client with its unmodified output against the real boundary and
assert the terminal observable. The proxy-probe red flags are in
[verification patterns](verification-patterns.md). If an existential risk in
`03-risk-register.md` is `proven` while its probe substituted a boundary or its
claim was narrowed after the fact (the validator checks `faked_boundaries` and
`claim_locked_at`, per the discovery contract's Existential Risk Contract), the
assumption is unproven regardless of the `status` field: delivery does not
re-litigate design, but it does not implement against an untested contract
either — stop and route it back through the discovery probe gate.

When `02-ui-prototype.md` exists and the selected wave has `surface: frontend`
or `mixed`, its `docs_to_read` and acceptance evidence must name the prototype
contract and declared artifacts. Browser/usability verification stays a gate,
not a prerequisite workorder in the implementation dependency chain.
