# Acceptance failures

Read the accepted AS/DoD row, last completed step and public observation.
Route shared setup failure as one task to the suite author with all affected
IDs. Verify the repaired prerequisite once before rerunning the full suite.
Use QA for a missing manual check and the suite author for missing suite
evidence. If the result is ambiguous, ask the author for the smallest public
observation from that run that distinguishes the remaining causes.

Assign a product fix only for an observed violation of the accepted
contract. For the same symptom after a fix, require a new distinguishing
observation before starting another fix. For response-order or retry
defects, use the shared case set in [the revision loop](revision-loop.md).

When a test contradicts the package or the package clauses conflict, cite
the relevant text. Batch disputes from the run into one restricted ruling
on the scenario, cited clauses, test and affected hunks. The reviewer rules
code, test or contract. Code goes into the existing fix loop. Test goes to an
independent test author with the ruling; register `class: test-coverage` and
`root_cause: code`. If contract behavior genuinely needs a decision, route one
concrete example to the owner and update the accepted package after approval.

Provide implementers with public expected/actual observations. Keep fixture
code, raw traces and private acceptance files with the independent verifier.
Close findings by a passing registered suite on the final candidate; a suite
revision needs fresh red-first evidence on the recorded base.
