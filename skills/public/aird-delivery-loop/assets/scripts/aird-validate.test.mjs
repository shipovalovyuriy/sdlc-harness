#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { acceptWave } from './aird-contract.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const validator = join(here, 'aird-validate.mjs');
const root = mkdtempSync(join(tmpdir(), 'aird-validate-test-'));

const baseline = [
  '00-intake.md',
  '00-discussion-log.md',
  '01-prd.md',
  '03-risk-register.md',
  '04-trd.md',
  '07-implementation-plan.md',
  '08-quality-gates.md',
  '09-dod.md',
];

// Baseline docs carry the minimum contract the new gates require: a PRD that
// names a persona, and a DoD that says who observes what per wave.
const baselineContent = {
  '01-prd.md': `# PRD

| Persona | Job to be done |
|---|---|
| Operator | Sees the new result in the product |
`,
  '09-dod.md': `---
wave_outcomes:
  - wave: W1
    user_observable_outcome: The operator sees the new result in the product.
    persona: Operator
  - wave: W2
    user_observable_outcome: The operator can filter the new result.
    persona: Operator
---

# Definition of Done
`,
};

function git(repo, ...args) {
  const result = spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed\n${result.stdout}\n${result.stderr}`);
  return result.stdout.trim();
}

function stateText({
  status = 'discovery',
  activeWave = 'none',
  profile = 'standard',
  packageClass = 'product',
  blockers = '[]',
  reviewCallsUsed = 1,
  findingCutoff = 'sealed',
  reviewCoverage = 'complete',
  findings = '[]',
  extraFrontmatter = '',
  readiness = null,
} = {}) {
  const gated = ['ready_for_delivery', 'in_delivery', 'implementation_complete', 'verifying', 'ready_for_release', 'complete'];
  const readinessLines = readiness ?? [
    `ready_for_implementation: ${gated.includes(status) ? 'ready' : 'blocked'}`,
    `ready_for_runtime_verification: ${['verifying', 'ready_for_release', 'complete'].includes(status) ? 'not_required' : 'blocked'}`,
    `ready_for_release: ${['ready_for_release', 'complete'].includes(status) ? 'ready' : 'blocked'}`,
  ].join('\n');
  return `---
aird_state_version: '4.0'
discovery_profile: ${profile}
package_class: ${packageClass}
status: ${status}
active_wave: ${activeWave}
${readinessLines}
blockers: ${blockers}
review_calls_used: ${reviewCallsUsed}
finding_cutoff: ${findingCutoff}
review_coverage: ${reviewCoverage}
review_exception: none
findings: ${findings}
${extraFrontmatter}---

## Blockers

- None.
`;
}

function workorderText({
  id,
  kind = 'implementation',
  status = 'ready',
  wave = 'W1',
  surface = 'backend',
  workClass = 'product',
  runtimeProfiles = ['unit'],
  dependsOn = [],
  riskIds = [],
  gateIds = [],
  dodIds = [],
  writePaths = null,
  impactRadius = '[]',
  docsToRead = ['04-trd.md#Target'],
  tasks = 1,
  extraFrontmatter = '',
  body = 'Implement one coherent behavior.',
  consumes = null,
  negativeCases = null,
  scopeEvidence = 'None — the fixture widens no closed set.',
} = {}) {
  const taskLines = Array.from({ length: tasks }, (_, index) => `${index + 1}. ${body} (${index + 1})`).join('\n');
  const consumesSection = consumes === null
    ? 'None.'
    : `| Input | Kind | Produced by |\n|---|---|---|\n${consumes.map((row) => `| ${row.input} | ${row.kind} | ${row.producedBy} |`).join('\n')}`;
  const verificationSection = negativeCases === null
    ? ''
    : `\n## Verification\n\n- Negative/edge cases: ${negativeCases.join(', ')}\n`;
  return `---
aird_workorder_schema_version: '4.0'
id: ${id}
kind: ${kind}
status: ${status}
wave: ${wave}
surface: ${surface}
work_class: ${workClass}
runtime_profiles: [${runtimeProfiles.join(', ')}]
depends_on: [${dependsOn.join(', ')}]
risk_ids: [${riskIds.join(', ')}]
gate_ids: [${gateIds.join(', ')}]
dod_ids: [${dodIds.join(', ')}]
allowed_write_paths: [${(writePaths ?? [`src/${id}.txt`]).join(', ')}]
impact_radius: ${impactRadius}
docs_to_read: [${docsToRead.join(', ')}]
${extraFrontmatter}---

# Workorder

## Consumes

${consumesSection}

## Scope Evidence

${scopeEvidence}

## Task Breakdown

${taskLines}

## Must Haves

- Observable behavior exists and is tested.

## Shared Error And Public Wiring Pre-flight

- Error/public surface introduced or changed: not applicable — fixture workorder
- Shared service error renderer/mapper: not applicable — fixture workorder
- Public route/export/registration root: not applicable — fixture workorder
- Evidence command: rg -n 'error|route' src > evidence/preflight.log 2>&1; wc -l evidence/preflight.log
${verificationSection}`;
}

function makeRepository(name, workorders, options = {}) {
  const repo = join(root, name);
  mkdirSync(repo, { recursive: true });
  git(repo, 'init', '-b', 'main');
  git(repo, 'config', 'user.name', 'AIRD Test');
  git(repo, 'config', 'user.email', 'aird-test@example.invalid');
  writeFileSync(join(repo, 'base.txt'), 'base\n');
  git(repo, 'add', 'base.txt');
  git(repo, 'commit', '-m', 'base');
  git(repo, 'checkout', '-b', 'aird/test');

  const packageDir = join(repo, '.agent', 'aird', 'feature');
  mkdirSync(join(packageDir, 'workorders'), { recursive: true });
  mkdirSync(join(packageDir, 'evidence'), { recursive: true });
  writeFileSync(join(packageDir, 'STATE.md'), stateText(options));
  for (const file of baseline) writeFileSync(join(packageDir, file), baselineContent[file] ?? `# ${file}\n`);
  for (const workorder of workorders) {
    writeFileSync(join(packageDir, 'workorders', `${workorder.id}.md`), workorderText(workorder));
  }
  return { repo, packageDir };
}

function setState(packageDir, options) {
  writeFileSync(join(packageDir, 'STATE.md'), stateText(options));
}

function advanceMain(repo) {
  git(repo, 'checkout', 'main');
  writeFileSync(join(repo, 'base.txt'), `${readFileSync(join(repo, 'base.txt'), 'utf8')}advanced\n`);
  git(repo, 'add', 'base.txt');
  git(repo, 'commit', '-m', 'advance base');
  git(repo, 'checkout', 'aird/test');
}

function run(packageDir, extraArgs = []) {
  const result = spawnSync(process.execPath, [validator, packageDir, '--json', ...extraArgs], { encoding: 'utf8' });
  let parsed = null;
  try { parsed = JSON.parse(result.stdout); } catch { /* asserted below */ }
  return { code: result.status, parsed, stdout: result.stdout, stderr: result.stderr };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

let cases = 0;
function assertResult(name, result, expectedCode, expectedText = null) {
  cases += 1;
  assert(result.code === expectedCode, `${name}: exit ${result.code}, expected ${expectedCode}\n${result.stdout}\n${result.stderr}`);
  assert(result.parsed, `${name}: validator did not return JSON\n${result.stdout}\n${result.stderr}`);
  if (expectedText) {
    const messages = [...result.parsed.errors, ...result.parsed.warnings];
    assert(messages.some((message) => message.includes(expectedText)), `${name}: missing ${JSON.stringify(expectedText)}\n${result.stdout}`);
  }
}

const validBackendEvidence = `---
result: pass
required_checks: 5
passed_checks: 5
failed_checks: 0
skipped_checks: 0
runtime_integration: pass
runtime_integration_evidence: evidence/runtime.log
business_flow_smoke: pass
business_flow_smoke_evidence: evidence/flow.log
migration_upgrade: pass
migration_upgrade_evidence: evidence/upgrade.log
api_smoke: pass
api_smoke_evidence: evidence/api.log
artifact_smoke: pass
artifact_smoke_evidence: evidence/artifact.log
---
`;

function addBackendEvidence(packageDir, evidence = validBackendEvidence) {
  writeFileSync(join(packageDir, '10-backend-verification.md'), evidence);
  for (const file of ['runtime.log', 'flow.log', 'upgrade.log', 'api.log', 'artifact.log']) {
    writeFileSync(join(packageDir, 'evidence', file), `PASS ${file}\n`);
  }
}

const validUIEvidence = `---
result: pass
preview_url: http://localhost:3000
browser_tool: playwright
required_states: 1
passed_states: 1
failed_states: 0
skipped_states: 0
usability_result: pass
screenshot_paths:
  - evidence/ui-happy.png
---

# UI Verification

| State | Result | Screenshot |
|---|---|---|
| Happy | pass | evidence/ui-happy.png |
`;

function addUIEvidence(packageDir, evidence = validUIEvidence) {
  writeFileSync(join(packageDir, '10-ui-verification.md'), evidence);
  writeFileSync(join(packageDir, 'evidence', 'ui-happy.png'), 'non-empty screenshot fixture\n');
}

try {
  {
    const { packageDir } = makeRepository('draft-later-wave', [
      { id: 'WO-01', wave: 'W1' },
      { id: 'WO-02', wave: 'W2', status: 'draft' },
    ]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'ready_for_delivery' });
    const result = run(packageDir);
    assertResult('accepted W1 ignores draft W2', result, 0);
    assert(result.parsed.readyWaves.includes('W1'), 'accepted W1 was not reported ready');
    const digest = result.parsed.waveDigest.find((entry) => entry.wave === 'W1');
    assert(digest?.workorders?.[0]?.surface === 'backend', `wave digest omitted surface: ${result.stdout}`);
    assert(Array.isArray(digest?.workorders?.[0]?.dependsOn), `wave digest omitted dependencies: ${result.stdout}`);
    assert(Array.isArray(digest?.workorders?.[0]?.writeScope), `wave digest omitted write scope: ${result.stdout}`);
    assert(Array.isArray(digest?.workorders?.[0]?.impactRadius), `wave digest omitted impact radius: ${result.stdout}`);
    assert(digest?.workorders?.[0]?.runtimeProfiles?.includes('unit'), `wave digest omitted runtime profiles: ${result.stdout}`);
    const textResult = spawnSync(process.execPath, [validator, packageDir], { encoding: 'utf8' });
    assert(textResult.stdout.includes('wave digest W1:'), `plain validator output omitted wave digest:\n${textResult.stdout}`);
  }

  {
    const { packageDir } = makeRepository('shared-handler-preflight-required', [{ id: 'WO-01' }]);
    const path = join(packageDir, 'workorders', 'WO-01.md');
    writeFileSync(path, readFileSync(path, 'utf8').replace(/\n## Shared Error And Public Wiring Pre-flight[\s\S]*$/, '\n'));
    assertResult(
      'strict discovery requires shared error and public wiring pre-flight',
      run(packageDir, ['--strict']),
      1,
      'missing `## Shared Error And Public Wiring Pre-flight` section',
    );
  }

  {
    const { packageDir } = makeRepository('state-slice-entry-overflow', [{ id: 'WO-01' }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    writeFileSync(
      join(packageDir, 'STATE.md'),
      `${stateText({ status: 'in_delivery', activeWave: 'W1' })}
## Current Wave Slice Index

### WO-01
- Срез: implementation
- Волна: W1
- Вердикт: pass
- Числа: evidence/wo-01.md#counts
- Доказательства: evidence/wo-01.md
- Открытые остатки: none
- Следующее действие: WO-02
- Лишняя строка: должна быть отклонена
`,
    );
    assertResult('STATE slice entries are capped at eight lines', run(packageDir), 1, 'exactly 8 non-empty lines');
  }

  {
    const { repo, packageDir } = makeRepository('stale-base-validation', [{ id: 'WO-01' }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'ready_for_delivery' });
    advanceMain(repo);
    assertResult('moved target base blocks delivery', run(packageDir), 1, 'target base main moved');
  }

  {
    const { repo, packageDir } = makeRepository('stale-base-acceptance', [{ id: 'WO-01' }]);
    advanceMain(repo);
    let message = '';
    try { acceptWave(packageDir, { wave: 'W1', baseRef: 'main' }); } catch (error) { message = error.message; }
    assert(message.includes('behind target base'), `stale accept-wave did not fail correctly: ${message}`);
  }

  {
    const { packageDir } = makeRepository('wave-local-hash', [
      { id: 'WO-01', wave: 'W1' },
      { id: 'WO-02', wave: 'W2' },
    ]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    acceptWave(packageDir, { wave: 'W2', baseRef: 'main' });
    setState(packageDir, { status: 'ready_for_delivery' });
    const path = join(packageDir, 'workorders', 'WO-01.md');
    writeFileSync(path, `${readFileSync(path, 'utf8')}\nChanged after review.\n`);
    const result = run(packageDir);
    assertResult('one changed wave leaves independent wave ready', result, 0, 'contract hash changed after semantic acceptance');
    assert(result.parsed.readyWaves.includes('W2') && !result.parsed.readyWaves.includes('W1'), `unexpected ready waves: ${result.parsed.readyWaves}`);
  }

  {
    const { packageDir } = makeRepository('lifecycle-status-does-not-invalidate', [{ id: 'WO-01', wave: 'W1' }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    const path = join(packageDir, 'workorders', 'WO-01.md');
    writeFileSync(path, readFileSync(path, 'utf8').replace('status: ready', 'status: done'));
    setState(packageDir, { status: 'implementation_complete', activeWave: 'W1' });
    const result = run(packageDir);
    assertResult('lifecycle status change preserves acceptance', result, 0);
    assert(result.parsed.readyWaves.includes('W1'), 'status-only transition invalidated W1');
  }

  {
    const { packageDir } = makeRepository('evidence-nonblocking', [
      { id: 'WO-01', wave: 'W1' },
      { id: 'EV-01', kind: 'evidence', wave: 'none', status: 'draft', surface: 'tooling', runtimeProfiles: ['none'] },
    ]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'ready_for_delivery' });
    assertResult('evidence work does not block W1', run(packageDir), 0);
  }

  {
    const { packageDir } = makeRepository('evidence-dependency', [
      { id: 'EV-01', kind: 'evidence', wave: 'none', surface: 'tooling', runtimeProfiles: ['none'] },
      { id: 'WO-01', wave: 'W1', dependsOn: ['EV-01'] },
    ]);
    let message = '';
    try { acceptWave(packageDir, { wave: 'W1', baseRef: 'main' }); } catch (error) { message = error.message; }
    assert(message.includes('depends on non-implementation'), `evidence dependency was not rejected: ${message}`);
  }

  {
    const { packageDir } = makeRepository('typed-frontend', [{
      id: 'WO-01',
      status: 'done',
      surface: 'frontend',
      runtimeProfiles: ['browser'],
      body: 'Render API results without changing any backend runtime.',
    }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'complete' });
    addUIEvidence(packageDir);
    const result = run(packageDir);
    assertResult('frontend prose does not trigger backend gates', result, 0);
    assert(result.parsed.backendRuntimeWorkorders.length === 0, `frontend was misclassified as backend: ${result.stdout}`);
  }

  {
    const { packageDir } = makeRepository('frontend-missing-screenshot', [{
      id: 'WO-01', status: 'done', surface: 'frontend', runtimeProfiles: ['browser'],
    }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'complete' });
    addUIEvidence(packageDir, validUIEvidence.replace('screenshot_paths:\n  - evidence/ui-happy.png', 'screenshot_paths: []'));
    assertResult('frontend screenshot evidence is fail-closed', run(packageDir), 1, 'screenshot_paths must contain');
  }

  {
    const { packageDir } = makeRepository('backend-ui-docs-do-not-route-browser', [{
      id: 'WO-01', status: 'done', surface: 'backend', runtimeProfiles: ['unit'],
    }]);
    for (const file of ['02-ux-problem-framing.md', '02-ui-spec.md', '02-ui-prototype.md']) {
      writeFileSync(join(packageDir, file), `# ${file}\n`);
    }
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'complete' });
    assertResult('backend-only wave ignores unrelated UI docs at completion', run(packageDir), 0);
  }

  {
    const { packageDir } = makeRepository('missing-backend-evidence', [{
      id: 'WO-01', status: 'done', surface: 'backend', runtimeProfiles: ['database', 'migration', 'api', 'artifact'],
    }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'complete' });
    assertResult('typed backend requires evidence', run(packageDir), 1, '10-backend-verification.md is missing');
  }

  {
    const { packageDir } = makeRepository('skipped-backend-check', [{
      id: 'WO-01', status: 'done', surface: 'backend', runtimeProfiles: ['database', 'migration', 'api', 'artifact'],
    }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'complete' });
    addBackendEvidence(packageDir, validBackendEvidence.replace('passed_checks: 5', 'passed_checks: 4').replace('skipped_checks: 0', 'skipped_checks: 1'));
    assertResult('required backend skip blocks completion', run(packageDir), 1, 'skipped_checks must be 0');
  }

  {
    const { packageDir } = makeRepository('valid-backend', [{
      id: 'WO-01', status: 'done', surface: 'backend', runtimeProfiles: ['database', 'migration', 'api', 'artifact'],
    }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'complete' });
    addBackendEvidence(packageDir);
    assertResult('complete typed backend evidence passes', run(packageDir), 0);
  }

  // Release readiness needs the same evidence as completion; counters cannot
  // override the current verdicts or execution counts in the evidence tables.
  for (const status of ['ready_for_release', 'complete']) {
    {
      const { packageDir } = makeRepository(`unfinished-${status}`, [{ id: 'WO-01' }]);
      acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
      setState(packageDir, { status });
      assertResult(`${status} rejects unfinished accepted work`, run(packageDir), 1, 'WO-01 to be done');
    }
    {
      const { packageDir } = makeRepository(`future-wave-${status}`, [
        { id: 'WO-01', status: 'done', wave: 'W1' },
        { id: 'WO-02', status: 'draft', wave: 'W2' },
      ]);
      acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
      setState(packageDir, { status, activeWave: 'W1' });
      assertResult(`${status} ignores unaccepted draft backlog`, run(packageDir), 0);
    }
    {
      const { packageDir } = makeRepository(`accepted-future-wave-${status}`, [
        { id: 'WO-01', status: 'done', wave: 'W1' },
        { id: 'WO-02', status: 'ready', wave: 'W2' },
      ]);
      acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
      acceptWave(packageDir, { wave: 'W2', baseRef: 'main' });
      setState(packageDir, { status, activeWave: 'W1' });
      assertResult(`${status} rejects unfinished work in another accepted wave`, run(packageDir), 1, 'WO-02 to be done');
    }
    for (const surface of ['backend', 'frontend']) {
      const backend = surface === 'backend';
      const { packageDir } = makeRepository(`release-evidence-${status}-${surface}`, [{
        id: 'WO-01', status: 'done', surface, runtimeProfiles: backend ? ['api'] : ['browser'],
      }]);
      acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
      setState(packageDir, { status });
      const evidenceName = backend ? '10-backend-verification.md' : '10-ui-verification.md';
      assertResult(`${status} requires ${surface} evidence`, run(packageDir), 1, `${evidenceName} is missing`);
      if (backend) addBackendEvidence(packageDir); else addUIEvidence(packageDir);
      assertResult(`${status} accepts valid ${surface} evidence`, run(packageDir), 0);

      const backendTable = (verdict, counts = ['1', '1', '0', '0']) => `
## Required Check Accounting

| Gate | Required | Exact command / request | Executed | Passed | Failed | Skipped | Result | Evidence path |
|---|---|---|---:|---:|---:|---:|---|---|
| API permission check | yes | tests -run 'Allowed\\|Denied' | ${counts.join(' | ')} | ${verdict} | evidence/api.log |
`;
      const uiTable = (verdict) => `
## State Checks

| State | Flow / route | Result (pass/fail) | Evidence (screenshot path / note) |
|---|---|---|---|
| Permission denied | /private | ${verdict} | evidence/ui-happy.png |
`;
      for (const verdict of ['fail', 'blocked-no-evidence', 'waived', 'skipped', 'pending', '']) {
        if (backend) addBackendEvidence(packageDir, validBackendEvidence + backendTable(verdict));
        else addUIEvidence(packageDir, validUIEvidence + uiTable(verdict));
        assertResult(`${status} rejects ${surface} row ${verdict || '(empty)'}`, run(packageDir), 1, evidenceName);
      }
      if (backend) {
        addBackendEvidence(packageDir, validBackendEvidence + backendTable('pass').split('| API permission check')[0]);
        assertResult(`${status} rejects an empty backend accounting table`, run(packageDir), 1, 'no check rows');
        for (const counts of [['0', '0', '0', '0'], ['1', '1', '1', '0'], ['1', '1', '0', '1']]) {
          addBackendEvidence(packageDir, validBackendEvidence + backendTable('pass', counts));
          assertResult(`${status} rejects backend pass without clean execution`, run(packageDir), 1, evidenceName);
        }
        addBackendEvidence(packageDir, validBackendEvidence + backendTable('not_required'));
        assertResult(`${status} rejects required backend row marked not_required`, run(packageDir), 1, evidenceName);
        addBackendEvidence(packageDir, validBackendEvidence + backendTable('pass') + '| Schema upgrade | no | - | 0 | 0 | 0 | 0 | not_required | - |\n\n## Notes\n\nThe API check failed and was skipped initially; the fixed run above passed.\n');
        assertResult(`${status} accepts fixed backend history and escaped pipes`, run(packageDir), 0);
        addBackendEvidence(packageDir, validBackendEvidence + backendTable('pass') + '| Optional diagnostic | no | - | 1 | 0 | 1 | 0 | fail | evidence/api.log |\n');
        assertResult(`${status} does not promote optional diagnostics to required gates`, run(packageDir), 0);
      } else {
        addUIEvidence(packageDir, validUIEvidence + uiTable('pass').split('| Permission denied')[0]);
        assertResult(`${status} rejects an empty UI state table`, run(packageDir), 1, 'no check rows');
        addUIEvidence(packageDir, validUIEvidence + uiTable('pass') + '\n## Issues Found And Fixed\n\nThe previous permission check failed; it now passes.\n\n| Previous state | Result |\n|---|---|\n| Earlier attempt | blocked-no-evidence |\n');
        assertResult(`${status} accepts fixed UI history`, run(packageDir), 0);
      }
    }
  }

  {
    const { packageDir } = makeRepository('budget-limit', Array.from({ length: 6 }, (_, index) => ({
      id: `WO-${String(index + 1).padStart(2, '0')}`,
      wave: 'W1',
    })), { profile: 'lite' });
    let message = '';
    try { acceptWave(packageDir, { wave: 'W1', baseRef: 'main' }); } catch (error) { message = error.message; }
    assert(message.includes('limit is 5'), `lite budget was not enforced: ${message}`);
  }

  {
    const { packageDir } = makeRepository('progressive-legacy-normalization', [{ id: 'WO-01', wave: 'W1' }]);
    for (let index = 0; index < 30; index += 1) {
      writeFileSync(join(packageDir, 'workorders', `LEGACY-${index}.md`), `---
aird_workorder_schema_version: '3.0'
id: LEGACY-${index}
kind: implementation
status: ready
depends_on: []
---

# Legacy backlog
`);
    }
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'ready_for_delivery' });
    const result = run(packageDir);
    assertResult('selected V4 wave ignores legacy backlog', result, 0, 'legacy backlog workorder(s)');
    assert(result.parsed.readyWaves.includes('W1'), 'normalized W1 was not ready with legacy backlog present');
  }

  {
    const repo = join(root, 'legacy-paused');
    mkdirSync(join(repo, 'workorders'), { recursive: true });
    writeFileSync(join(repo, 'STATE.md'), '---\nstatus: paused\n---\n\n## Blockers\n\n- waiting\n');
    writeFileSync(join(repo, 'workorders', 'legacy.md'), '# Legacy workorder\n');
    assertResult('paused legacy package remains inspectable', run(repo), 0);
  }

  // --- ported V3-lint coverage, now enforced on V4 packages ---

  {
    const { packageDir } = makeRepository('sizing-tasks', [{ id: 'WO-01', tasks: 4 }]);
    assertResult('oversized Task Breakdown is reported', run(packageDir), 0, 'Task Breakdown has 4 atomic task(s)');
    assertResult('oversized Task Breakdown fails under --strict', run(packageDir, ['--strict']), 1);
  }

  {
    const { packageDir } = makeRepository('unbounded-writes', [{ id: 'WO-01', writePaths: ['.'] }]);
    assertResult('unbounded write scope is reported', run(packageDir), 0, 'unbounded scope');
  }

  {
    const { packageDir } = makeRepository('missing-dependency', [
      { id: 'WO-01', dependsOn: ['WO-99'] },
    ]);
    assertResult('missing dependency is reported', run(packageDir), 0, 'depends on missing WO-99');
  }

  {
    const { packageDir } = makeRepository('dependency-cycle', [
      { id: 'WO-01', dependsOn: ['WO-02'] },
      { id: 'WO-02', dependsOn: ['WO-01'] },
    ]);
    assertResult('dependency cycle is reported', run(packageDir), 0, 'dependency cycle');
  }

  {
    const { packageDir } = makeRepository('evidence-dependency-pre-acceptance', [
      { id: 'WO-01', dependsOn: ['WO-90'] },
      { id: 'WO-90', kind: 'evidence', wave: 'none', surface: 'tooling', runtimeProfiles: ['none'] },
    ]);
    assertResult('evidence dependency is caught before acceptance too', run(packageDir), 0, 'depends on non-implementation WO-90');
  }

  {
    const { packageDir } = makeRepository('write-collision', [
      { id: 'WO-01', writePaths: ['src/shared.go'] },
      { id: 'WO-02', writePaths: ['src/shared.go'] },
    ]);
    assertResult('parallel write-scope collision is reported', run(packageDir), 0, 'write-scope collision');
  }

  {
    const { packageDir } = makeRepository('write-collision-sequenced', [
      { id: 'WO-01', writePaths: ['src/shared.go'] },
      { id: 'WO-02', writePaths: ['src/shared.go'], dependsOn: ['WO-01'] },
    ]);
    const messages = [...run(packageDir).parsed.errors, ...run(packageDir).parsed.warnings];
    assert(!messages.some((message) => message.includes('write-scope collision')), 'sequenced workorders must not collide');
  }

  {
    const { packageDir } = makeRepository('unknown-ids', [{ id: 'WO-01', riskIds: ['R-42'], dodIds: ['DOD-42'] }]);
    writeFileSync(join(packageDir, '03-risk-register.md'), '# Risks\n\n- R-01: something\n');
    writeFileSync(join(packageDir, '09-dod.md'), '# DoD\n\n- DOD-01: something\n');
    assertResult('unknown risk ID is reported', run(packageDir), 0, 'references unknown risk R-42');
    assertResult('unknown DoD ID is reported', run(packageDir), 0, 'references unknown DoD item DOD-42');
  }

  {
    const { packageDir } = makeRepository('gate-dod-coverage', [{ id: 'WO-01' }]);
    writeFileSync(join(packageDir, '09-dod.md'), '# DoD\n\n- DOD-01: shipped\n- DOD-02: uncovered\n');
    writeFileSync(join(packageDir, '08-quality-gates.md'), `# Gates

- G-01: tests

### Gate -> DoD Mapping

| Gate | Protects DoD item | Verification level |
|---|---|---|
| G-01 | DOD-01 | functional |
`);
    assertResult('uncovered DoD item is reported', run(packageDir), 0, 'DOD-02 is not covered by any gate');
    setState(packageDir, { status: 'ready_for_delivery' });
    assertResult('uncovered DoD item blocks a gated status', run(packageDir), 1, 'DOD-02 is not covered by any gate');
  }

  {
    const { packageDir } = makeRepository('product-first', [
      { id: 'WO-01', workClass: 'supporting' },
      { id: 'WO-02', workClass: 'supporting' },
      { id: 'WO-03' },
    ]);
    assertResult('supporting detour over budget is reported', run(packageDir), 1, 'product-first budget allows 1');
    writeFileSync(
      join(packageDir, 'STATE.md'),
      stateText({}).replace('status: discovery', 'supporting_detour_approved: true\nstatus: discovery'),
    );
    assertResult('explicit user approval releases the detour budget', run(packageDir), 0);
  }

  {
    const { packageDir } = makeRepository('spike-contract', [
      { id: 'WO-01', kind: 'spike' },
    ]);
    assertResult('spike without a fixed question is reported', run(packageDir), 0, 'spike is missing spike_question');
  }

  {
    const { packageDir } = makeRepository('ui-honest-prose', [
      { id: 'WO-01', surface: 'frontend', runtimeProfiles: ['browser'], status: 'done', docsToRead: ['02-ui-prototype.md'] },
    ]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    writeFileSync(join(packageDir, 'evidence', 'ui-happy.png'), 'x');
    writeFileSync(
      join(packageDir, '10-ui-verification.md'),
      `${validUIEvidence}\n## Notes\n\nThe dev server could not run at first; fixed by installing deps. The preview was unavailable for 40s during startup.\n`,
    );
    setState(packageDir, { status: 'complete', activeWave: 'W1' });
    assertResult('honest debugging prose does not block completion', run(packageDir), 0);

    writeFileSync(
      join(packageDir, '10-ui-verification.md'),
      `${validUIEvidence}\n## State Checks\n\n| State | Verdict | Screenshot |\n|---|---|---|\n| error | blocked-no-evidence | - |\n`,
    );
    assertResult('a blocked state row still blocks completion', run(packageDir), 1, 'blocked-no-evidence');
  }

  // --- existential probe gate ---

  function setExistentialRisk(packageDir, {
    id = 'R-01',
    status,
    probe = null,
    claimLockedAt = null,
    realBoundaries = null,
    fakedBoundaries = null,
  }) {
    const field = (name, value) => (value === null ? '' : `\n    ${name}: ${value}`);
    writeFileSync(
      join(packageDir, '03-risk-register.md'),
      `---
existential_risks:
  - id: ${id}
    claim: The provider accepts the body our serializer emits.${field('claim_locked_at', claimLockedAt)}${field('real_boundaries', realBoundaries)}${field('faked_boundaries', fakedBoundaries)}
    status: ${status}${probe ? `\n    probe: ${probe}` : ''}
---

# Risks

- ${id}: provider contract shape
`,
    );
  }

  {
    // The failure this gate exists for: 1 spike + 10 dependent workorders
    // designed and accepted before the spike ever ran.
    const { packageDir } = makeRepository('existential-premature-design', [
      { id: 'WO-01', kind: 'spike', extraFrontmatter: 'spike_question: does the count endpoint accept our body?\non_pass: unblock WO-02\non_fail: return_to_discovery\n' },
      ...Array.from({ length: 10 }, (_, index) => ({
        id: `WO-${String(index + 2).padStart(2, '0')}`,
        dependsOn: ['WO-01'],
      })),
    ]);
    setExistentialRisk(packageDir, { status: 'unproven' });
    const result = run(packageDir);
    assertResult('unproven existential risk blocks premature design', result, 1, 'may contain only the spike that probes them');
    assertResult('spike may not share a wave with its dependents', result, 1, 'owns its wave alone');
  }

  {
    const { packageDir } = makeRepository('existential-spike-only', [
      { id: 'WO-01', kind: 'spike', extraFrontmatter: 'spike_question: does the count endpoint accept our body?\non_pass: unblock W2\non_fail: return_to_discovery\n' },
    ]);
    setExistentialRisk(packageDir, { status: 'unproven' });
    assertResult('a spike-only package is allowed while the risk is unproven', run(packageDir), 0);
  }

  {
    const { packageDir } = makeRepository('existential-proven-without-evidence', [{ id: 'WO-01' }]);
    setExistentialRisk(packageDir, { status: 'proven' });
    assertResult('proven without a probe file is rejected', run(packageDir), 1, 'names no probe evidence file');

    setExistentialRisk(packageDir, { status: 'proven', probe: 'evidence/r-01.log' });
    assertResult('proven pointing at a missing probe file is rejected', run(packageDir), 1, 'probe evidence does not resolve');

    writeFileSync(join(packageDir, 'evidence', 'r-01.log'), 'POST /v1/responses/input_tokens -> 200\n');
    assertResult('proven with real probe output unblocks the package', run(packageDir), 0);
  }

  {
    const { packageDir } = makeRepository('existential-refuted', [{ id: 'WO-01' }]);
    setExistentialRisk(packageDir, { status: 'refuted', probe: 'evidence/r-01.log' });
    writeFileSync(join(packageDir, 'evidence', 'r-01.log'), 'POST with real providerBody -> 400\n');
    assertResult('a refuted assumption stops the package', run(packageDir), 1, 'is refuted; return to the discussion gate');
  }

  {
    const { packageDir } = makeRepository('existential-undeclared', [{ id: 'WO-01' }]);
    assertResult('an undeclared existential block is surfaced', run(packageDir), 0, 'declares no `existential_risks:` block');
    assertResult('and it is fatal under --strict', run(packageDir, ['--strict']), 1);
    setExistentialRisk(packageDir, { status: 'proven', probe: 'evidence/r-01.log' });
    writeFileSync(join(packageDir, 'evidence', 'r-01.log'), 'probe output\n');
    const after = run(packageDir);
    assert(
      ![...after.parsed.errors, ...after.parsed.warnings].some((message) => message.includes('declares no `existential_risks:` block')),
      'declaring existential_risks did not clear the finding',
    );
  }

  {
    const { packageDir } = makeRepository('existential-empty-inline', [{ id: 'WO-01' }]);
    writeFileSync(join(packageDir, '03-risk-register.md'), '---\nexistential_risks: []\n---\n\n# Risks\n');
    const result = run(packageDir);
    assertResult('an explicit empty existential list is accepted', result, 0);
    assert(
      ![...result.parsed.errors, ...result.parsed.warnings].some((message) => message.includes('declares no `existential_risks:` block')),
      '`existential_risks: []` was still reported as undeclared',
    );
  }

  // --- Claim freeze and substituted boundaries -------------------------------
  // The expensive failure is not a missing probe. It is a claim quietly
  // narrowed to whatever the probe managed to run, with the load-bearing
  // boundary replaced by a double, then marked proven.

  {
    const { packageDir } = makeRepository('existential-faked-boundary', [{ id: 'WO-01' }]);
    writeFileSync(join(packageDir, 'evidence', 'r-01.log'), 'pipeline executed against a local snapshot\n');
    setExistentialRisk(packageDir, {
      status: 'proven',
      probe: 'evidence/r-01.log',
      realBoundaries: '[reader-api]',
      fakedBoundaries: '[llm-gateway]',
    });
    assertResult('a proven risk that declares a faked boundary is rejected', run(packageDir), 1, 'while declaring faked boundaries');
  }

  {
    const { packageDir } = makeRepository('existential-substitution-scan', [{ id: 'WO-01' }]);
    writeFileSync(
      join(packageDir, 'evidence', 'r-01.log'),
      'gateway: deterministic structured-output contract double\n"live_gateway_verified": false\n',
    );
    setExistentialRisk(packageDir, { status: 'proven', probe: 'evidence/r-01.log', realBoundaries: '[reader-api]' });
    assertResult('an undeclared substitution in the probe log is caught', run(packageDir), 1, 'reads like a substituted boundary');

    setExistentialRisk(packageDir, {
      status: 'proven',
      probe: 'evidence/r-01.log',
      realBoundaries: '[reader-api]',
      fakedBoundaries: '[]',
    });
    const after = run(packageDir);
    assert(
      !after.parsed.errors.some((message) => message.includes('reads like a substituted boundary')),
      'declaring faked_boundaries: [] did not clear the substitution scan',
    );
  }

  {
    const { packageDir } = makeRepository('existential-claim-locked-after-probe', [{ id: 'WO-01' }]);
    writeFileSync(join(packageDir, 'evidence', 'r-01.log'), 'POST /v1/count -> 200 {"tokens": 12}\n');
    setExistentialRisk(packageDir, {
      status: 'proven',
      probe: 'evidence/r-01.log',
      claimLockedAt: "'2999-01-01T00:00:00Z'",
      realBoundaries: '[provider-api]',
      fakedBoundaries: '[]',
    });
    assertResult('a claim locked after its probe ran is rejected', run(packageDir), 1, 'the claim was written after the result was known');

    setExistentialRisk(packageDir, {
      status: 'proven',
      probe: 'evidence/r-01.log',
      claimLockedAt: "'2000-01-01T00:00:00Z'",
      realBoundaries: '[provider-api]',
      fakedBoundaries: '[]',
    });
    assertResult('a claim locked before its probe ran is accepted', run(packageDir), 0);
  }

  // --- Consumed-input closure ------------------------------------------------

  {
    const { packageDir } = makeRepository('consumes-missing-producer', [{
      id: 'WO-01',
      consumes: [{ input: 'ontology release v1', kind: 'artifact', producedBy: 'WO-00' }],
    }]);
    assertResult('an input produced by nothing is caught', run(packageDir), 0, 'which no workorder defines');
  }

  {
    const { packageDir } = makeRepository('consumes-undeclared-dependency', [
      { id: 'WO-01' },
      {
        id: 'WO-02',
        consumes: [{ input: 'src/settings.py', kind: 'file', producedBy: 'WO-01' }],
      },
    ]);
    assertResult('a consumed input without depends_on is caught', run(packageDir), 0, 'depends_on does not include it');
  }

  {
    const { packageDir } = makeRepository('consumes-declared', [
      { id: 'WO-01' },
      {
        id: 'WO-02',
        dependsOn: ['WO-01'],
        consumes: [
          { input: 'src/settings.py', kind: 'file', producedBy: 'WO-01' },
          { input: 'approved gateway endpoint', kind: 'config', producedBy: 'release-binding' },
        ],
      },
    ]);
    const result = run(packageDir);
    assertResult('a declared and depended-on input passes', result, 0);
    assert(
      ![...result.parsed.errors, ...result.parsed.warnings].some((message) => message.includes('Consumes')),
      'a fully declared Consumes table still produced a finding',
    );
  }

  {
    const { packageDir } = makeRepository('consumes-missing-section', [{ id: 'WO-01' }]);
    const path = join(packageDir, 'workorders', 'WO-01.md');
    writeFileSync(path, readFileSync(path, 'utf8').replace(/## Consumes\n\nNone\.\n\n/, ''));
    assertResult('an omitted Consumes section is surfaced', run(packageDir), 0, 'has no `## Consumes` table');
  }

  // --- STATE.md blockers -----------------------------------------------------

  {
    const { packageDir } = makeRepository('blocker-needs-user-decision', [{ id: 'WO-01' }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, {
      status: 'ready_for_delivery',
      blockers: `
  - id: B-01
    statement: the console repository has no reviewable git baseline
    blocks: [W2]
    owner: user
    needs_user_decision: true
    resolved: false`,
    });
    assertResult('an unresolved user decision blocks readiness', run(packageDir), 1, 'needs a user decision and is unresolved');
  }

  {
    const { packageDir } = makeRepository('blocker-blocks-accepted-wave', [{ id: 'WO-01' }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, {
      status: 'ready_for_delivery',
      blockers: `
  - id: B-01
    statement: the runtime credential is unavailable
    blocks: [W1]
    owner: platform
    needs_user_decision: false
    resolved: false`,
    });
    assertResult('a blocker on an accepted wave is caught', run(packageDir), 1, 'which is recorded as an accepted ready wave');
  }

  {
    const { packageDir } = makeRepository('blockers-undeclared', [{ id: 'WO-01' }]);
    writeFileSync(
      join(packageDir, 'STATE.md'),
      stateText({ status: 'discovery' }).replace(/^blockers: \[\]\n/m, ''),
    );
    assertResult('an undeclared blockers list is surfaced', run(packageDir), 0, 'declares no `blockers:` list');
  }

  // --- Review budget, coverage, and finding closure ---------------------------

  {
    const { packageDir } = makeRepository('review-budget-exceeded', [{ id: 'WO-01' }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'ready_for_delivery', reviewCallsUsed: 2 });
    assertResult('a second final combined review is rejected', run(packageDir), 1, 'discovery permits one');
  }

  {
    const { packageDir } = makeRepository('review-cutoff-open', [{ id: 'WO-01' }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'ready_for_delivery', findingCutoff: 'open' });
    assertResult('an unsealed finding window blocks readiness', run(packageDir), 1, 'requires STATE.md finding_cutoff: sealed');
  }

  {
    const { packageDir } = makeRepository('review-coverage-partial', [{ id: 'WO-01' }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'ready_for_delivery', reviewCoverage: 'partial' });
    assertResult('a review that covered part of the package blocks readiness', run(packageDir), 1, 'requires STATE.md review_coverage: complete');

    setState(packageDir, { status: 'ready_for_delivery', reviewCoverage: 'unverified' });
    assertResult('unreported coverage blocks readiness', run(packageDir), 1, 'requires STATE.md review_coverage: complete');
  }

  {
    const { packageDir } = makeRepository('review-no-review-at-all', [{ id: 'WO-01' }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'ready_for_delivery', reviewCallsUsed: 0, findingCutoff: 'open', reviewCoverage: 'unverified' });
    assertResult('an accepted wave with no review at all is caught', run(packageDir), 1, 'the final combined review has not run');
  }

  {
    const { packageDir } = makeRepository('finding-without-evidence-command', [{ id: 'WO-01' }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, {
      status: 'ready_for_delivery',
      findings: `
  - id: F-0001
    statement: WO-01 consumes an ontology no workorder produces
    closure_criterion: WO-01 cites docs/ontology.yaml and the validator passes
    closed: true`,
    });
    assertResult('a finding with no runnable evidence is caught', run(packageDir), 1, 'rubber stamp with extra steps');
  }

  {
    const { packageDir } = makeRepository('finding-left-open', [{ id: 'WO-01' }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, {
      status: 'ready_for_delivery',
      findings: `
  - id: F-0001
    statement: WO-01 consumes an ontology no workorder produces
    closure_criterion: WO-01 cites docs/ontology.yaml and the validator passes
    evidence_command: node aird-validate.mjs .agent/aird/feature --strict
    closed: false`,
    });
    assertResult('an open finding blocks readiness', run(packageDir), 1, 'is open; close it against its original criterion');
  }

  {
    const { packageDir } = makeRepository('review-ledger-undeclared', [{ id: 'WO-01' }]);
    writeFileSync(
      join(packageDir, 'STATE.md'),
      stateText({ status: 'discovery' }).replace(/^review_calls_used: .*\n/m, '').replace(/^findings: \[\]\n/m, ''),
    );
    const result = run(packageDir);
    assertResult('an undeclared review budget is surfaced', result, 0, 'declares no `review_calls_used:`');
    assertResult('an undeclared findings list is surfaced', result, 0, 'declares no `findings:` list');
  }

  // --- Impact radius ----------------------------------------------------------

  {
    const { packageDir } = makeRepository('impact-radius-outside-scope', [{
      id: 'WO-01',
      writePaths: ['src/api/handler.go'],
      impactRadius: '[src/api/testdata/handler.golden, tests/contract/enum_lock_test.go]',
    }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'ready_for_delivery' });
    assertResult(
      'an impact-radius path outside the write scope is caught',
      run(packageDir),
      1,
      'outside allowed_write_paths',
    );
  }

  {
    const { packageDir } = makeRepository('impact-radius-covered', [{
      id: 'WO-01',
      writePaths: ['src/api/**', 'tests/contract/enum_lock_test.go'],
      impactRadius: '[src/api/testdata/handler.golden, tests/contract/enum_lock_test.go]',
    }]);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'ready_for_delivery' });
    assertResult('an impact radius inside the write scope passes', run(packageDir), 0);
  }

  {
    const { packageDir } = makeRepository('impact-radius-undeclared', [{ id: 'WO-01' }]);
    writeFileSync(
      join(packageDir, 'workorders', 'WO-01.md'),
      readFileSync(join(packageDir, 'workorders', 'WO-01.md'), 'utf8').replace(/^impact_radius: \[\]\n/m, ''),
    );
    assertResult('an undeclared impact radius is surfaced', run(packageDir), 0, 'declares no `impact_radius:` list');
  }

  // --- Product-first measured by outcome -------------------------------------

  {
    const { packageDir } = makeRepository('platform-slice-unapproved', [{ id: 'WO-01' }]);
    writeFileSync(join(packageDir, '09-dod.md'), '# Definition of Done\n');
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'ready_for_delivery' });
    assertResult('an accepted wave with no user-observable outcome is rejected', run(packageDir), 1, 'declares no user-observable outcome');

    setState(packageDir, { status: 'ready_for_delivery', extraFrontmatter: 'platform_slice_approved: true\n' });
    assertResult('an explicitly approved platform slice is allowed', run(packageDir), 0);
  }

  {
    const { packageDir } = makeRepository('outcome-persona-not-in-prd', [{ id: 'WO-01' }]);
    writeFileSync(
      join(packageDir, '09-dod.md'),
      `---
wave_outcomes:
  - wave: W1
    user_observable_outcome: A curl client receives the payload.
    persona: Integration engineer
---

# Definition of Done
`,
    );
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'ready_for_delivery' });
    assertResult('a persona the PRD never names is surfaced', run(packageDir), 0, 'which 01-prd.md never mentions');
  }

  // --- Cross-document integrity ----------------------------------------------

  {
    const { packageDir } = makeRepository('dangling-risk-reference', [{ id: 'WO-01' }]);
    setExistentialRisk(packageDir, { status: 'proven', probe: 'evidence/r-01.log', realBoundaries: '[api]', fakedBoundaries: '[]' });
    writeFileSync(join(packageDir, 'evidence', 'r-01.log'), 'POST -> 200\n');
    writeFileSync(join(packageDir, '01-prd.md'), `${baselineContent['01-prd.md']}\nR-01 and R-05 remain material.\n`);
    assertResult('a dangling risk id in prose is caught', run(packageDir), 0, 'references unknown risk R-05');
  }

  // --- Deep-profile non-functional targets ------------------------------------

  {
    const { packageDir } = makeRepository('deep-without-non-functional', [{ id: 'WO-01' }], { profile: 'deep' });
    assertResult('a deep package with no scale/latency/cost targets is surfaced', run(packageDir), 0, 'states no non-functional targets');

    writeFileSync(join(packageDir, '04-trd.md'), '# TRD\n\n## Non-functional targets\n\n- 200 rps, p95 300 ms, $400/month.\n');
    const after = run(packageDir);
    assert(
      ![...after.parsed.errors, ...after.parsed.warnings].some((message) => message.includes('states no non-functional targets')),
      'stating non-functional targets did not clear the finding',
    );
  }

  // --- Implicit properties of existing entities ------------------------------

  {
    const message = 'Implicit Properties Of Existing Entities';
    const has = (result) => [...result.parsed.errors, ...result.parsed.warnings].some((text) => text.includes(message));
    const { packageDir } = makeRepository('implicit-properties', [{ id: 'WO-01' }]);
    assert(!has(run(packageDir)), 'a package without 06-data-models.md must not be asked for implicit properties');

    writeFileSync(join(packageDir, '06-data-models.md'), '# Data models\n\n- Entities: lesson\n');
    assertResult('a data-model package with no implicit-properties answer is surfaced', run(packageDir), 0, message);
    assertResult('and it is fatal under --strict', run(packageDir, ['--strict']), 1, message);

    writeFileSync(join(packageDir, '04-trd.md'), '# TRD\n\n## Implicit Properties Of Existing Entities\n\n## Rollout\n');
    assert(has(run(packageDir)), 'an empty section is not an answer');

    writeFileSync(join(packageDir, '04-trd.md'), '# TRD\n\n## Implicit Properties Of Existing Entities\n\nНет. Новых путей создания существующих сущностей нет.\n');
    assert(!has(run(packageDir)), 'an explicit Russian none is an answer');

    writeFileSync(join(packageDir, '04-trd.md'), [
      '# TRD', '', '## Implicit Properties Of Existing Entities', '',
      '| Property of existing rows | Who relies on it | What the new path produces | Decision |',
      '|---|---|---|---|',
      '| `content` is never NULL | previous build on rollback | NULL | DEFAULT `{}` |', '',
    ].join('\n'));
    assert(!has(run(packageDir)), 'a property table is an answer');

    writeFileSync(join(packageDir, '04-trd.md'), '# TRD\n');
    writeFileSync(join(packageDir, 'REVIEW-MANIFEST.json'), JSON.stringify({ waves: { W1: { accepted_at: '2026-10-09T08:00:00.000Z' } } }));
    assert(!has(run(packageDir)), 'a package with a wave accepted before the rule keeps its contract');
  }

  // --- Transition closure of asynchronous boundaries --------------------------

  {
    const message = 'Transition Closure';
    const found = (result) => [...result.parsed.errors, ...result.parsed.warnings].filter((text) => text.includes(message));
    const has = (result) => found(result).length > 0;
    const { packageDir } = makeRepository('transition-closure', [{ id: 'WO-01' }]);
    assert(!has(run(packageDir)), 'a standard package without job/external workorders must not be asked for transition closure');

    writeFileSync(join(packageDir, 'workorders', 'WO-01.md'), workorderText({ id: 'WO-01', runtimeProfiles: ['external'] }));
    assertResult('an external workorder with no transition-closure answer is surfaced', run(packageDir), 0, message);
    assertResult('and it is fatal under --strict', run(packageDir, ['--strict']), 1, message);

    writeFileSync(join(packageDir, 'workorders', 'WO-01.md'), workorderText({ id: 'WO-01' }));
    setState(packageDir, { profile: 'deep' });
    assert(has(run(packageDir)), 'a deep package is asked even without job/external workorders');

    writeFileSync(join(packageDir, '04-trd.md'), '# TRD\n\n## Transition Closure\n\n## Rollout\n');
    assert(has(run(packageDir)), 'an empty section is not an answer');

    writeFileSync(join(packageDir, '04-trd.md'), '# TRD\n\n## Transition Closure\n\nNone. Every step is one synchronous transaction.\n');
    assert(!has(run(packageDir)), 'an explicit none is an answer');

    writeFileSync(join(packageDir, '01-prd.md'), `${baselineContent['01-prd.md']}\n| Edge case | Expected |\n|---|---|\n| EC-01 | crash after reserve is recovered |\n`);
    writeFileSync(join(packageDir, '04-trd.md'), [
      '# TRD', '', '## Transition Closure', '',
      '| Boundary | After / before | State left behind | Recovery owner | Edge case |',
      '|---|---|---|---|---|',
      '| gateway -> asset API | after `reserved` is committed, before CreateAsset | reservation | WO-01: lease expiry | EC-01 |', '',
    ].join('\n'));
    assert(!has(run(packageDir)), 'a row with an existing owner and a declared edge case closes the point');

    writeFileSync(join(packageDir, '04-trd.md'), [
      '# TRD', '', '## Transition Closure', '',
      '| Boundary | After / before | State left behind | Recovery owner | Edge case |',
      '|---|---|---|---|---|',
      '| cancel vs create | after DELETE 404, before late PUT | live remote asset | WO-09 | EC-07 |',
      '| projector | after event stored, before projection | stale view | nobody | — |', '',
    ].join('\n'));
    const rows = found(run(packageDir));
    assert(rows.some((text) => text.includes('row 1') && text.includes('WO-09 not found')), 'an owner that is not a workorder is surfaced');
    assert(rows.some((text) => text.includes('row 1') && text.includes('EC-07 not declared')), 'an undeclared edge case is surfaced');
    assert(rows.filter((text) => text.includes('row 2')).length === 2, 'a row with neither owner nor edge case is surfaced twice');
    cases += 1;

    writeFileSync(join(packageDir, '04-trd.md'), '# TRD\n');
    writeFileSync(join(packageDir, 'REVIEW-MANIFEST.json'), JSON.stringify({ waves: { W1: { accepted_at: '2026-11-16T08:00:00.000Z' } } }));
    assert(!has(run(packageDir)), 'a package with a wave accepted before the rule keeps its contract');
  }

  // --- UX accepted for an undecomposed wave -----------------------------------

  {
    const { packageDir } = makeRepository('prototype-without-consumer', [{ id: 'WO-01', surface: 'backend' }]);
    for (const file of ['02-ux-problem-framing.md', '02-ui-spec.md', '02-ui-prototype.md']) {
      writeFileSync(join(packageDir, file), `# ${file}\n`);
    }
    writeFileSync(
      join(packageDir, 'STATE.md'),
      `${stateText({ status: 'discovery' })}
| Artifact | Status | Notes |
|---|---|---|
| 02-ui-prototype.md | accepted | reviewed with the user |
`,
    );
    assertResult('UX accepted for a wave nobody decomposed is surfaced', run(packageDir), 0, 'no frontend/mixed workorder can consume it');
  }

  // --- Prototype linkage -------------------------------------------------------

  {
    const prototypeNote = `# UI Prototype

## What Is Shown

- Reuses the existing \`confirm-dialog.tsx\` and \`topbar.tsx\` from the app.

## Delivery Handoff

- Prototype files a delivery worker must read:
  - \`prototype/index.html\` — screens and states
- UI spec sections to follow: States
`;
    const screen = { id: 'WO-01', surface: 'frontend', runtimeProfiles: ['browser'], docsToRead: ['02-ui-prototype.md#Delivery Handoff'], body: 'Build the screen from prototype/index.html' };
    const student = { id: 'WO-02', surface: 'frontend', runtimeProfiles: ['browser'], writePaths: ['src/student.txt'] };
    const { packageDir } = makeRepository('prototype-linkage', [screen, student]);
    for (const file of ['02-ux-problem-framing.md', '02-ui-spec.md']) writeFileSync(join(packageDir, file), `# ${file}\n`);
    writeFileSync(join(packageDir, '02-ui-prototype.md'), prototypeNote);
    const draft = run(packageDir);
    assertResult('a frontend workorder without the prototype is surfaced before acceptance', draft, 0, 'WO-02.md is frontend/mixed work but docs_to_read omits 02-ui-prototype.md');
    assert(draft.parsed.warnings.some((message) => message.includes('WO-02.md is frontend/mixed work')), 'a draft-wave prototype gap must be a warning (fatal only under --strict)');
    assert(
      ![...draft.parsed.errors, ...draft.parsed.warnings].some((message) => message.includes('confirm-dialog.tsx') || message.includes('topbar.tsx')),
      'files named outside Delivery Handoff were treated as declared prototype artifacts',
    );

    writeFileSync(join(packageDir, 'workorders', 'WO-02.md'), workorderText({ ...student, extraFrontmatter: 'prototype_not_applicable: student pages keep their look; only the data source changes\n' }));
    const exempted = run(packageDir);
    assertResult('a reasoned prototype_not_applicable is accepted', exempted, 0);
    assert(!exempted.parsed.warnings.some((message) => message.includes('is frontend/mixed work')), 'prototype_not_applicable did not clear the per-workorder rule');

    writeFileSync(join(packageDir, 'workorders', 'WO-01.md'), workorderText({ ...screen, body: 'Build the screen' }));
    assertResult('a declared prototype file no workorder names is surfaced', run(packageDir), 0, 'declared prototype artifact prototype/index.html');

    writeFileSync(join(packageDir, 'workorders', 'WO-01.md'), workorderText(screen));
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'ready_for_delivery' });
    const accepted = run(packageDir);
    assertResult('covered prototype with one reader and one reasoned exemption accepts', accepted, 0);
    assert(![...accepted.parsed.errors, ...accepted.parsed.warnings].some((message) => message.includes('is frontend/mixed work') || message.includes('declared prototype artifact')), 'an accepted, covered prototype was still reported');
  }

  {
    const { packageDir } = makeRepository('prototype-linkage-accepted-gap', [
      { id: 'WO-01', surface: 'frontend', runtimeProfiles: ['browser'] },
    ]);
    for (const file of ['02-ux-problem-framing.md', '02-ui-spec.md']) writeFileSync(join(packageDir, file), `# ${file}\n`);
    writeFileSync(join(packageDir, '02-ui-prototype.md'), '# UI Prototype\n\n## Delivery Handoff\n\n- `prototype/index.html`\n');
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'ready_for_delivery' });
    assertResult('an accepted frontend workorder without the prototype fails', run(packageDir), 1, 'WO-01.md is frontend/mixed work but docs_to_read omits 02-ui-prototype.md');
  }

  // --- Soft sizing proxies ----------------------------------------------------

  {
    const { packageDir } = makeRepository('sizing-proxies', [{
      id: 'WO-01',
      writePaths: ['a/one.py', 'a/two.py', 'a/three.py', 'a/four.py', 'a/five.py', 'a/six.py', 'a/seven.py', 'tests/test_a.py'],
      dodIds: ['DOD-01', 'DOD-02', 'DOD-03', 'DOD-04'],
      negativeCases: Array.from({ length: 12 }, (_, index) => `case ${index + 1}`),
    }]);
    writeFileSync(join(packageDir, '09-dod.md'), `${baselineContent['09-dod.md']}\nDOD-01 DOD-02 DOD-03 DOD-04\n`);
    const result = run(packageDir);
    assertResult('too many non-test write paths is surfaced', result, 0, 'non-test write paths (soft limit 6)');
    assertResult('too many DoD items in one slice is surfaced', result, 0, 'DoD items (soft limit 3)');
    assertResult('too many negative cases is surfaced', result, 0, 'negative cases (soft limit 10)');

    const path = join(packageDir, 'workorders', 'WO-01.md');
    writeFileSync(path, readFileSync(path, 'utf8').replace(
      /^docs_to_read: .*$/m,
      (line) => `${line}\noversize_justification: one migration that cannot be split without leaving the schema half-applied`,
    ));
    const justified = run(packageDir);
    assert(
      ![...justified.parsed.errors, ...justified.parsed.warnings].some((message) => message.includes('soft limit')),
      'oversize_justification did not silence the sizing proxies',
    );
  }

  // --- Reading budget ----------------------------------------------------------

  {
    const { packageDir } = makeRepository('reading-budget', [{ id: 'WO-01' }]);
    const path = join(packageDir, 'workorders', 'WO-01.md');
    const padding = `\n## Current Behavior\n\n${'Пересказ раздела TRD вместо ссылки на него. '.repeat(260)}\n`;
    writeFileSync(path, `${readFileSync(path, 'utf8')}${padding}`);
    writeFileSync(join(packageDir, '04-trd.md'), `# TRD\n\n${'Абзац, который уже есть в контракте. '.repeat(1800)}\n`);
    writeFileSync(join(packageDir, '07-implementation-plan.md'), '# Plan\n\n```yaml\nid: WO-01\nallowed_write_paths: [a/one.py]\n```\n');
    writeFileSync(join(packageDir, 'DISCOVERY-SUMMARY.md'), `# Итог\n\n${'Второй экземпляр пакета. '.repeat(1200)}\n`);
    const result = run(packageDir);
    assertResult('an oversized workorder is surfaced', result, 0, 'WO-01.md: 20 KB (reading budget 12 KB)');
    assertResult('the workorder warning names its budget', result, 0, 'reading budget 12 KB');
    assertResult('an oversized TRD is surfaced', result, 0, '04-trd.md: ');
    assertResult('a plan that copies frontmatter is surfaced', result, 0, 'copies workorder frontmatter');
    assertResult('an oversized discovery summary is surfaced', result, 0, 'reading budget 25 KB');
    assertResult('the reading budget fails under --strict', run(packageDir, ['--strict']), 1);

    writeFileSync(path, readFileSync(path, 'utf8').replace(
      /^docs_to_read: .*$/m,
      (line) => `${line}\noversize_justification: one migration that cannot be split without leaving the schema half-applied`,
    ));
    const justified = run(packageDir);
    assert(
      !justified.parsed.warnings.some((message) => message.startsWith('WO-01.md') && message.includes('reading budget')),
      'oversize_justification did not silence the workorder reading budget',
    );
  }

  {
    // Accepted contracts are grandfathered: the budget shapes authoring and
    // never reopens a wave that already passed its final review.
    const { packageDir } = makeRepository('reading-budget-accepted', [{ id: 'WO-01' }]);
    const path = join(packageDir, 'workorders', 'WO-01.md');
    writeFileSync(path, `${readFileSync(path, 'utf8')}\n## Current Behavior\n\n${'Длинный принятый текст. '.repeat(700)}\n`);
    writeFileSync(join(packageDir, '04-trd.md'), `# TRD\n\n${'Принятый абзац. '.repeat(4000)}\n`);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    const result = run(packageDir);
    assertResult('an accepted package is not reread against the budget', result, 0);
    assert(!result.parsed.warnings.some((message) => message.includes('reading budget')), 'accepted contracts were checked against the reading budget');
  }

  // Readiness fields are contract data; a status may not claim a stage nobody
  // marked ready.
  {
    const { packageDir } = makeRepository('readiness-fields', [{ id: 'WO-01' }]);
    setState(packageDir, { readiness: '' });
    assertResult('undeclared readiness fields are surfaced', run(packageDir), 0, 'declares no `ready_for_implementation:`');
    assertResult('and they are fatal under --strict', run(packageDir, ['--strict']), 1);
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'in_delivery', activeWave: 'W1', readiness: 'ready_for_implementation: blocked\nready_for_runtime_verification: blocked\nready_for_release: blocked' });
    assertResult('in_delivery without implementation readiness is rejected', run(packageDir), 1, 'requires STATE.md ready_for_implementation: ready');
    setState(packageDir, { status: 'verifying', activeWave: 'W1', readiness: 'ready_for_implementation: ready\nready_for_runtime_verification: blocked\nready_for_release: blocked' });
    assertResult('verifying without runtime readiness is rejected', run(packageDir), 1, 'requires STATE.md ready_for_runtime_verification: ready|not_required');
    setState(packageDir, { status: 'in_delivery', activeWave: 'W1', readiness: 'ready_for_implementation: maybe\nready_for_runtime_verification: blocked\nready_for_release: blocked' });
    assertResult('an unknown readiness value is rejected', run(packageDir), 1, 'ready_for_implementation must be one of blocked|ready');
    setState(packageDir, { status: 'in_delivery', activeWave: 'W1' });
    assertResult('consistent readiness fields pass', run(packageDir), 0);
  }

  // Scope Evidence: declared write paths come from a search, not from memory.
  {
    const { packageDir } = makeRepository('scope-evidence', [{ id: 'WO-01', scopeEvidence: '' }]);
    assertResult('a missing Scope Evidence section is surfaced', run(packageDir), 0, 'has no `## Scope Evidence` section');
    assertResult('and it is fatal under --strict', run(packageDir, ['--strict']), 1);
    const path = join(packageDir, 'workorders', 'WO-01.md');
    writeFileSync(path, workorderText({ id: 'WO-01', scopeEvidence: '| Declared paths | Search that produced them | Result |\n|---|---|---|\n| the three pins | from the previous wave | 3 files |' }));
    assertResult('a row without a search command is surfaced', run(packageDir), 0, 'names no search command');
    writeFileSync(path, workorderText({ id: 'WO-01', scopeEvidence: '| Declared paths | Search that produced them | Result |\n|---|---|---|\n| the three pins | `rg -n "EXPECTED_COUNT ==" src/ tests/` | 3 files |' }));
    const searched = run(packageDir);
    assertResult('a searched scope passes', searched, 0);
    assert(![...searched.parsed.errors, ...searched.parsed.warnings].some((message) => message.includes('Scope Evidence')), 'a searched scope was still reported');
  }

  // Edge case -> gate mapping: every EC-NN the PRD declares is selected by a gate.
  {
    const { packageDir } = makeRepository('edge-case-gates', [{ id: 'WO-01', gateIds: ['G-01'], dodIds: ['DOD-01'] }]);
    writeFileSync(join(packageDir, '01-prd.md'), `${baselineContent['01-prd.md']}\n### Edge Cases\n\n| ID | Case | Expected behavior |\n|---|---|---|\n| EC-01 | queue is empty | an empty list with a flag |\n| EC-02 | duplicate submit | second submit is ignored |\n`);
    writeFileSync(join(packageDir, '09-dod.md'), `${baselineContent['09-dod.md']}\nDOD-01\n`);
    const gates = (mapping) => `# Gates\n\nG-01 runs the API tests.\n\n### Gate -> DoD Mapping\n\n| Gate | Protects DoD item | Level |\n|---|---|---|\n| G-01 | DOD-01 | functional |\n${mapping}`;
    writeFileSync(join(packageDir, '08-quality-gates.md'), gates(''));
    assertResult('a PRD with edge cases and no mapping table is surfaced', run(packageDir), 0, 'has no `Edge Case -> Gate Mapping` table');
    writeFileSync(join(packageDir, '08-quality-gates.md'), gates('\n### Edge Case -> Gate Mapping\n\n| Edge case | Gate | Selector proof |\n|---|---|---|\n| EC-01 | G-01 | -k empty_queue selects test_empty_queue |\n'));
    assertResult('an unselected edge case is surfaced', run(packageDir), 0, 'EC-02 is declared in 01-prd.md but no gate selects it');
    writeFileSync(join(packageDir, '08-quality-gates.md'), gates('\n### Edge Case -> Gate Mapping\n\n| Edge case | Gate | Selector proof |\n|---|---|---|\n| EC-01 | G-01 | -k empty_queue |\n| EC-02 | G-07 | -k duplicate |\n'));
    assertResult('a mapping onto an undefined gate is surfaced', run(packageDir), 0, 'references G-07, which 08-quality-gates.md does not define');
    writeFileSync(join(packageDir, '08-quality-gates.md'), gates('\n### Edge Case -> Gate Mapping\n\n| Edge case | Gate | Selector proof |\n|---|---|---|\n| EC-01 | G-01 | -k empty_queue |\n| EC-02 | G-01 | -k duplicate |\n'));
    const selected = run(packageDir);
    assertResult('fully selected edge cases pass', selected, 0);
    assert(![...selected.parsed.errors, ...selected.parsed.warnings].some((message) => message.includes('Edge Case') || message.includes('EC-')), 'selected edge cases were still reported');
  }

  // Non-functional targets may be stated in Russian; the gate reads both.
  {
    const { packageDir } = makeRepository('deep-nfr-russian', [{ id: 'WO-01' }], { profile: 'deep' });
    assertResult('a deep package with no targets is surfaced', run(packageDir), 0, 'states no non-functional targets');
    writeFileSync(join(packageDir, '04-trd.md'), '# ТР\n\nБюджет задержки: 200 мс на запрос при ожидаемом масштабе 50 запросов в секунду.\n');
    const result = run(packageDir);
    assert(![...result.parsed.errors, ...result.parsed.warnings].some((message) => message.includes('non-functional')), 'Russian non-functional targets were not recognised');
  }

  // Baseline runs: a gate of a live-service workorder ran once on the delivery base.
  {
    const { packageDir } = makeRepository('baseline-runs', [
      { id: 'WO-01', runtimeProfiles: ['unit', 'database'], gateIds: ['G-01', 'G-02'], dodIds: ['DOD-01'] },
    ]);
    writeFileSync(join(packageDir, '09-dod.md'), `${baselineContent['09-dod.md']}\nDOD-01\n`);
    const gates = (rows) => `# Gates\n\nG-01 runs the unit tests. G-02 runs the database tests.\n\n### Gate -> DoD Mapping\n\n| Gate | Protects DoD item | Level |\n|---|---|---|\n| G-01 | DOD-01 | functional |\n| G-02 | DOD-01 | functional |\n${rows}`;
    const table = (g02) => `\n### Baseline Runs\n\n| Gate | Services | Base revision | Command | Duration | Known red | Evidence |\n|---|---|---|---|---|---|---|\n| G-01 | none | — | — | — | — | — |\n${g02}`;
    writeFileSync(join(packageDir, '08-quality-gates.md'), gates(''));
    assertResult('a live-service gate with no baseline row is surfaced', run(packageDir), 0, 'G-02 (gate of WO-01, live-service runtime profile) has no row in the `Baseline Runs` table');
    let refused = '';
    try { acceptWave(packageDir, { wave: 'W1', baseRef: 'main' }); } catch (error) { refused = error.message; }
    assert(refused.includes('no baseline run on the delivery base'), `accept-wave accepted a gate with no baseline run: ${refused || '(accepted)'}`);
    writeFileSync(join(packageDir, '08-quality-gates.md'), gates(table('| G-02 | postgres | main@abc123 | `pytest -m postgres` | 4m | 0 | `evidence/baseline-G-02.txt` |\n')));
    assertResult('baseline evidence that is not on disk is surfaced', run(packageDir), 0, 'has no baseline evidence on disk');
    writeFileSync(join(packageDir, 'evidence', 'baseline-G-02.txt'), 'main@abc123: 41 passed, known red: none\n');
    const recorded = run(packageDir);
    assertResult('a recorded baseline passes', recorded, 0);
    assert(![...recorded.parsed.errors, ...recorded.parsed.warnings].some((message) => message.includes('Baseline Runs') || message.includes('baseline')), 'a recorded baseline was still reported');
    acceptWave(packageDir, { wave: 'W1', baseRef: 'main' });
    setState(packageDir, { status: 'ready_for_delivery' });
    assertResult('the accepted wave with its baseline passes', run(packageDir), 0);
    rmSync(join(packageDir, 'evidence', 'baseline-G-02.txt'));
    assertResult('an accepted wave that loses its baseline evidence fails', run(packageDir), 1, 'has no baseline evidence on disk');
  }

  // Acceptance supplements existing gates; it cannot satisfy ordinary coverage alone.
  {
    const { packageDir } = makeRepository('blind-not-ordinary-coverage', [{ id: 'WO-01', gateIds: ['G-01'], dodIds: ['DOD-01'] }]);
    writeFileSync(join(packageDir, '01-prd.md'), `${baselineContent['01-prd.md']}\nEC-01: duplicate request\n`);
    writeFileSync(join(packageDir, '09-dod.md'), `${baselineContent['09-dod.md']}\nDOD-01\nLiteral values: ORDER-1001 ERR-409 ORG-7 CONFIG-2.\n`);
    const gates = (ordinary) => `# Gates\nG-01 unit tests\nG-02 Blind acceptance\n### Gate -> DoD Mapping\n| Gate | DoD |\n|---|---|\n| ${ordinary ? 'G-01' : 'G-02'} | DOD-01 |\n### Edge Case -> Gate Mapping\n| Edge case | Gate |\n|---|---|\n| EC-01 | ${ordinary ? 'G-01' : 'G-02'} |\n`;
    writeFileSync(join(packageDir, '08-quality-gates.md'), gates(false));
    const blindOnly = run(packageDir);
    assertResult('blind acceptance alone does not cover DoD', blindOnly, 0, 'DOD-01 is not covered');
    assertResult('blind acceptance alone does not cover edge cases', blindOnly, 0, 'EC-01 is declared');
    assert(![...blindOnly.parsed.errors, ...blindOnly.parsed.warnings].some((m) => /unknown (risk|gate).*?(1001|409|7|2)/u.test(m)), 'literal identifiers were misread as risk/gate references');
    writeFileSync(join(packageDir, '08-quality-gates.md'), gates(true));
    const covered = run(packageDir);
    assertResult('ordinary gates retain coverage alongside blind acceptance', covered, 0);
    assert(![...covered.parsed.errors, ...covered.parsed.warnings].some((m) => m.includes('DOD-01 is not covered') || m.includes('EC-01 is declared')), 'ordinary coverage was lost');
    writeFileSync(join(packageDir, 'workorders', 'WO-01.md'), workorderText({ id: 'WO-01', gateIds: ['G-02'], dodIds: ['DOD-01'] }));
    assertResult('independent acceptance is not a workorder gate', run(packageDir), 0, 'must not appear in workorder gate_ids');
  }

  // Strict-YAML frontmatter: Software Factory parses headers with a strict YAML
  // parser and falls back to defaults on failure, so two shapes that the lenient
  // parser accepts must fail here (eval `frontmatter-strict-yaml`).
  {
    const { packageDir } = makeRepository('strict-yaml-frontmatter', [{ id: 'WO-01' }]);
    const statePath = join(packageDir, 'STATE.md');
    const original = readFileSync(statePath, 'utf8');
    writeFileSync(statePath, original.replace(/^status: (.*)$/m, 'status: $1\nnote_command: "rg -n \\"a\\.b\\""'));
    assertResult('an invalid escape in a double-quoted STATE value fails', run(packageDir), 1, 'STATE.md:');
    writeFileSync(statePath, original.replace(/^status: (.*)$/m, "status: $1\nnote_command: 'rg -n \"a\\.b\"'"));
    assertResult('the same value in single quotes passes', run(packageDir), 0);
    writeFileSync(statePath, original);
    const woPath = join(packageDir, 'workorders', 'WO-01.md');
    const wo = readFileSync(woPath, 'utf8');
    writeFileSync(woPath, wo.replace(/^impact_radius:.*$/m, 'impact_radius: []\n  - src/extra.go'));
    assertResult('a list under an inline empty list fails', run(packageDir), 1, 'indented list item under a key that already has an inline value');
    writeFileSync(woPath, wo);
    assertResult('the restored workorder passes', run(packageDir), 0);
  }

  console.log(`aird-validate tests: PASS (${cases} cases)`);
} finally {
  rmSync(root, { recursive: true, force: true });
}
