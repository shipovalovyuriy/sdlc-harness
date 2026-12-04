import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { assessRun, runG14InProject, runSuite, selectScenarioScope, usesG14ProjectEnvironment, verdictText } from '../src/acceptance.ts';
const scenarios = [
  { id: 'AS-01', dodIds: ['DOD-01'], then: 'closed' },
  { id: 'AS-02', dodIds: ['DOD-02'], then: 'already closed' },
  { id: 'AS-03', dodIds: ['DOD-03'], then: 'exported' },
];
const workorders = [{ wave: 'W1', dodIds: ['DOD-01','DOD-02'] }, { wave: 'W2', dodIds: ['DOD-03','DOD-01'] }];
const result = (id: string, status: 'passed'|'failed'|'skipped', note?: string) => ({ id, status, expected: 'expected', actual: 'actual', note });
const run = (results: any[], exitCode = 0, error: string|null = null) => ({ results, exitCode, error, log: '' });
test('W1 ignores future rows; W2 keeps prior-wave regression rows', () => {
  const first = selectScenarioScope(scenarios, workorders, 'W1');
  assert.deepEqual(first.required.map(s=>s.id), ['AS-01','AS-02']);
  assert.match(verdictText([result('AS-01','passed'),result('AS-02','passed')],first.required,''), /: pass\./);
  const second = selectScenarioScope(scenarios, workorders, 'W2');
  assert.deepEqual(second.current.map(s=>s.id), ['AS-03']);
  assert.deepEqual(second.previous.map(s=>s.id), ['AS-01','AS-02']);
  assert.throws(()=>selectScenarioScope(scenarios,workorders,null), /active_wave/);
  assert.throws(()=>selectScenarioScope(scenarios,workorders,'W9'), /active_wave/);
  assert.throws(()=>selectScenarioScope([{id:'AS-99',dodIds:['DOD-99'],then:'missing owner'}],workorders,'W1'),/не связан/);
});
test('baseline distinguishes failures, skips, missing, pre-existing and prior regressions', () => {
  const current = new Set(['AS-01','AS-02']);
  const check = (r:any[]) => assessRun(run(r,1),scenarios.slice(0,2),'baseline',current).status;
  assert.equal(check([result('AS-01','failed'),result('AS-02','failed')]),'passed');
  assert.equal(check([result('AS-01','skipped'),result('AS-02','failed')]),'error');
  assert.equal(check([result('AS-01','failed')]),'error');
  assert.equal(check([result('AS-01','passed'),result('AS-02','failed')]),'failed');
  assert.equal(check([result('AS-01','passed','pre-existing: existing command'),result('AS-02','failed')]),'passed');
  assert.equal(assessRun(run([result('AS-01','failed'),result('AS-02','failed')],0), scenarios.slice(0,2),'baseline',current).status,'error');
  assert.equal(assessRun(run([result('AS-01','failed'),result('AS-02','passed'),result('AS-03','failed')],1), scenarios,'baseline',new Set(['AS-03'])).status,'failed');
});
test('wave fails closed for missing/duplicate results, exit failures, crashes and empty scope', () => {
  const passed = [result('AS-01','passed'),result('AS-02','passed')];
  assert.equal(assessRun(run(passed),scenarios.slice(0,2),'wave',new Set()).status,'passed');
  assert.equal(assessRun(run(passed,2),scenarios.slice(0,2),'wave',new Set()).status,'failed');
  assert.equal(assessRun(run(passed,0,'timeout'),scenarios.slice(0,2),'wave',new Set()).status,'error');
  assert.equal(assessRun(run(passed.slice(0,1)),scenarios.slice(0,2),'wave',new Set()).status,'error');
  assert.equal(assessRun(run([...passed,passed[0]]),scenarios.slice(0,2),'wave',new Set()).status,'error');
  assert.equal(assessRun(run([]),[],'wave',new Set()).status,'error');
});
test('failure feedback uses contract expected result and scrubs suite paths and stack lines', () => {
  const text = assessRun(run([{...result('AS-01','failed'),expected:'wrong oracle',actual:'/private/suite/test.ts at fn:8:2'}],1),scenarios.slice(0,1),'wave',new Set(),'/private/suite').text;
  assert.match(text,/Ожидалось: closed/);assert.doesNotMatch(text,/wrong oracle|\/private\/suite|fn:8:2/);
});
test('runner resolves paths from its directory, clears stale results, rejects malformed output and timeout', async () => {
  const folder=mkdtempSync(join(tmpdir(),'sf-suite-')); const dir=join(folder,'acceptance','demo');mkdirSync(dir,{recursive:true});
  const script=(body:string)=>writeFileSync(join(dir,'run.sh'),body);
  try {
    script(`printf '[{"id":"AS-01","status":"passed","note":"pre-existing: supported"}]' > results.json\n`);
    const ok=await runSuite(dir,folder,1000);assert.equal(ok.error,null);assert.equal(ok.results[0].note,'pre-existing: supported');
    script('exit 0\n');const empty=await runSuite(dir,folder,1000);assert.notEqual(empty.error,null);assert.deepEqual(empty.results,[]);
    script("printf '{}' > results.json\n");assert.notEqual((await runSuite(dir,folder,1000)).error,null);
    script(`printf '[{"id":"AS-01","status":"passed"}]' > results.json\nsleep 5\n`);
    const timeout=await runSuite(dir,folder,50);assert.match(timeout.error??'',/таймаут/);
    const controller=new AbortController();controller.abort();assert.match((await runSuite(dir,folder,1000,controller.signal)).error??'',/отменён/);
  } finally {rmSync(folder,{recursive:true,force:true});}
});

test('a preparation failure stops the suite and cannot create acceptance evidence', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'sf-preflight-'));
  try {
    writeFileSync(join(folder, 'run.sh'), `touch started
printf '[{"id":"AS-01","status":"passed"}]' > "$AIRD_ACCEPTANCE_RESULTS"
`);
    writeFileSync(join(folder, 'preflight.sh'), 'echo "Error: test database unavailable" >&2; exit 3\n');
    const blocked = await runSuite(folder, folder, 5_000);
    assert.match(blocked.error ?? '', /Подготовка preflight.sh: код выхода 3/);
    assert.match(blocked.log, /test database unavailable/);
    assert.equal(existsSync(join(folder, 'started')), false);
    assert.equal(assessRun(blocked, scenarios.slice(0, 1), 'wave', new Set()).status, 'error');
    writeFileSync(join(folder, 'preflight.sh'), 'test "$1" = "$AIRD_ACCEPTANCE_TARGET"\n');
    const passed = await runSuite(folder, folder, 5_000);
    assert.equal(passed.error, null);
    assert.equal(passed.results[0]?.status, 'passed');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

const g14Launcher = fileURLToPath(new URL('../src/acceptance.ts', import.meta.url));

function g14Fixture(env: NodeJS.ProcessEnv) {
  const root = mkdtempSync(join(tmpdir(), 'sf-project-suite-'));
  const dir = join(root, 'suite');
  mkdirSync(dir);
  const state: { output: string; launches: number; closes: number } = { output: '', launches: 0, closes: 0 };
  let child: ChildProcess;
  let done: Promise<void>;
  let exit: { code: number | null } | undefined;
  let id: string;
  const session = () => ({
    id, environmentId: 'env_example', hostId: 'host_example', initialCwd: root, createdAt: 0,
    lastUserInputAt: null, updatedAt: 0, rows: 24, cols: 80, title: 'Factory G-14', threadId: null,
    status: exit ? 'exited' as const : 'running' as const,
    closeReason: exit ? 'process-exit' as const : null, exitCode: exit?.code ?? null,
  });
  const terminals: Parameters<typeof runG14InProject>[0] = {
    async create({ id: terminalId, scope, start }) {
      assert.deepEqual(scope, { kind: 'environment', environmentId: 'env_example' });
      assert.ok(start?.mode === 'argv');
      assert.match(terminalId ?? '', /^term_[23456789abcdefghijkmnpqrstuvwxyz]{10}$/u);
      id = terminalId!;
      state.launches++;
      child = spawn(process.execPath, start.argv.slice(1), { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
      child.stdout!.on('data', (chunk) => { state.output += chunk; });
      child.stderr!.on('data', (chunk) => { state.output += chunk; });
      done = new Promise((resolve) => child.once('close', (code) => {
        exit = { code };
        resolve();
      }));
      return session();
    },
    async get() { return session(); },
    async close() {
      state.closes++;
      child.kill('SIGHUP');
      await done;
      return session();
    },
  };
  return {
    dir, state,
    script: (body: string) => writeFileSync(join(dir, 'run.sh'), body),
    run: (timeoutMs = 2_000, signal = new AbortController().signal) =>
      runG14InProject(terminals, 'env_example', g14Launcher, dir, root, timeoutMs, signal),
    remove: () => rmSync(root, { recursive: true, force: true }),
  };
}

test('only the authorized project, AIRD and wave use the G-14 project environment', () => {
  assert.equal(usesG14ProjectEnvironment('proj_2xg9z79dsx', 'provayding-v-llm-proxy-w2', 'W2'), true);
  assert.equal(usesG14ProjectEnvironment('other-project', 'provayding-v-llm-proxy-w2', 'W2'), false);
  assert.equal(usesG14ProjectEnvironment('proj_2xg9z79dsx', 'other-aird', 'W2'), false);
  assert.equal(usesG14ProjectEnvironment('proj_2xg9z79dsx', 'provayding-v-llm-proxy-w2', 'W1'), false);
});

test('G-14 receives only the allowed project secret and redacts logs and results before reporting', async () => {
  const fixture = g14Fixture({ PATH: '/usr/bin:/bin', ARK_GLM_API_KEY: 'synthetic-allowed', ARK_API_KEY: 'synthetic-other' });
  try {
    writeFileSync(join(fixture.dir, 'preflight.sh'), `set -eu
test -n "$ARK_GLM_API_KEY"
test -z "\${ARK_API_KEY+x}"
test "$1" = "$AIRD_ACCEPTANCE_TARGET"
touch preflight-passed
`);
    fixture.script(`set -eu
test -f preflight-passed
test -n "$ARK_GLM_API_KEY"
test -z "\${ARK_API_KEY+x}"
test "$1" = "$AIRD_ACCEPTANCE_TARGET"
printf 'secret: %s\\n' "$ARK_GLM_API_KEY"
printf '[{"id":"AS-01","status":"failed","actual":"%s"}]' "$ARK_GLM_API_KEY" > "$AIRD_ACCEPTANCE_RESULTS"
exit 7
`);
    const run = await fixture.run();
    assert.equal(run.error, null);
    assert.equal(run.exitCode, 7);
    assert.equal(run.log, 'secret: [REDACTED]\n');
    assert.equal(run.results[0]?.actual, '[REDACTED]');
    assert.equal(existsSync(join(fixture.dir, 'results.json')), false);
    assert.equal(fixture.state.output, '');
  } finally {
    fixture.remove();
  }
});

test('G-14 refuses to start the suite when the key is missing', async () => {
  const fixture = g14Fixture({ PATH: '/usr/bin:/bin', ARK_API_KEY: 'synthetic-other' });
  try {
    fixture.script('touch launched\n');
    const controller = new AbortController();
    controller.abort();
    assert.match((await fixture.run(2_000, controller.signal)).error ?? '', /отменён/);
    assert.equal(fixture.state.launches, 0);
    assert.match((await fixture.run()).error ?? '', /ARK_GLM_API_KEY/);
    assert.equal(existsSync(join(fixture.dir, 'launched')), false);
  } finally {
    fixture.remove();
  }
});

test('G-14 enforces host timeout and closes an active terminal on cancellation', async () => {
  const env = { PATH: '/usr/bin:/bin', ARK_GLM_API_KEY: 'synthetic-allowed' };
  const timed = g14Fixture(env);
  const cancelled = g14Fixture(env);
  try {
    timed.script('exec sleep 10\n');
    assert.match((await timed.run(500)).error ?? '', /таймаут/);
    const controller = new AbortController();
    cancelled.script('touch launched\nexec sleep 10\n');
    const run = cancelled.run(3_000, controller.signal);
    for (let attempt = 0; attempt < 40 && !existsSync(join(cancelled.dir, 'launched')); attempt++) {
      await delay(25);
    }
    controller.abort();
    assert.match((await run).error ?? '', /отменён/);
    assert.equal(existsSync(join(cancelled.dir, 'launched')), true);
    assert.equal(cancelled.state.closes, 1);
  } finally {
    timed.remove();
    cancelled.remove();
  }
});

test('a suite that never ran is reported once as an environment or suite failure, not as missing tests', () => {
  const log = "file:///secret/acceptance/demo/report.mjs:33\nReferenceError: Cannot access 'shorten' before initialization\n    at file:///secret/acceptance/demo/report.mjs:33:52";
  const verdict = assessRun({ results: [], exitCode: 1, error: 'run.sh не записал корректный results.json — нет доказательств', log }, scenarios, 'baseline', new Set(['AS-01']), '/secret/acceptance');
  assert.equal(verdict.status, 'error');
  assert.match(verdict.text, /Набор не выполнился ни по одному сценарию.*ReferenceError: Cannot access 'shorten'/);
  assert.match(verdict.text, /Верни test-author/);
  assert.doesNotMatch(verdict.text, /теста нет в наборе/);
  assert.doesNotMatch(verdict.text, /\/secret\/|report\.mjs/);
});

test('preparation failures cannot establish red-first or blame product assertions', () => {
 const run = { exitCode: 1, error: null, log: '', results: [{ id: 'AS-01', status: 'failed' as const, phase: 'preparation' as const, expected: 'queued', actual: 'daily attempts exhausted' }] };
 for (const kind of ['baseline', 'wave'] as const) {
  const result = assessRun(run, [{id:'AS-01',then:'queued'}], kind, new Set(['AS-01']));
  assert.equal(result.status,'error'); assert.match(result.text,/подготовка не завершена/);
 }
});

test('identical preparation loops stop, changed fixture errors and assertion failures do not misclassify', async () => {
 const {repeatedPreparationFailure}=await import('../src/acceptance.ts');
 const row={status:'error',results:JSON.stringify([{id:'AS-01',phase:'preparation',actual:'daily quota'}])};
 assert.equal(repeatedPreparationFailure([row,row]),true);
 assert.equal(repeatedPreparationFailure([row,{...row,results:row.results!.replace('daily quota','service unavailable')}]),false);
 assert.equal(repeatedPreparationFailure([row,{...row,status:'failed'}]),false);
});

test('shared setup failures are routed once while an independent assertion remains visible', () => {
  const rows = [
    {...result('AS-01', 'failed'), phase: 'preparation', actual: 'HTTP 403 registry disabled'},
    {...result('AS-02', 'skipped'), phase: 'preparation', actual: 'HTTP 403 registry disabled'},
    {...result('AS-03', 'failed'), phase: 'assertion', actual: 'GET returned the wrong amount'},
  ];
  const wave = assessRun(run(rows, 1), scenarios, 'wave', new Set());
  assert.equal(wave.status, 'error');
  assert.match(wave.text, /AS-01, AS-02: подготовка не завершена/);
  assert.equal(wave.text.match(/registry disabled/g)?.length, 1);
  assert.match(wave.text, /AS-03: НЕ ПРОШЁЛ/);
  assert.match(wave.text, /новое наблюдение/);
  const base = assessRun(run(rows, 1), scenarios, 'baseline', new Set(scenarios.map(s => s.id)));
  assert.match(base.text, /1 падают/);
  assert.doesNotMatch(base.text, /повторной правки/);
});
