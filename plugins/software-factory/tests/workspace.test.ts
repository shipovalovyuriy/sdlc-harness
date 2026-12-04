import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakePluginHost, makeThreadResponse } from '@get-bb/plugin-sdk/testing';
import plugin from '../server.ts';
import { ensureWorkspaceCheckout, nestedRepos, repoOfPath } from '../src/worktree.ts';

function repo(path: string, file: string) {
  mkdirSync(path, { recursive: true });
  const git = (...args: string[]) => execFileSync('git', ['-C', path, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q', '-b', 'master'); git('config', 'user.email', 'fixture@example.invalid'); git('config', 'user.name', 'Fixture');
  writeFileSync(join(path, file), 'base'); git('add', file); git('commit', '-qm', 'base');
  return git;
}

test('repository of a workspace path is the deepest nested repository', () => {
  const repos = ['front/app', 'front/app/vendor-repo', 'back/api'];
  assert.equal(repoOfPath('front/app/src/x.ts', repos), 'front/app');
  assert.equal(repoOfPath('./front/app/vendor-repo/a/**', repos), 'front/app/vendor-repo');
  assert.equal(repoOfPath('.agent/aird/x/evidence/a.txt', repos), null);
  assert.equal(repoOfPath('back/api', repos), 'back/api');
});

test('delivery checks out an existing AIRD branch and recovers a clone left by a failed start', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sf-workspace-existing-branch-'));
  try {
    const ws = join(dir, 'ws');
    const gateway = join(ws, 'gateway');
    const git = repo(gateway, 'main.go');
    const packageRel = '.agent/aird/demo';
    const pkg = join(gateway, packageRel);
    const alias = join(ws, packageRel);
    git('checkout', '-qb', 'aird/demo');
    mkdirSync(pkg, { recursive: true });
    writeFileSync(join(pkg, 'STATE.md'), 'ready for delivery');
    git('add', packageRel); git('commit', '-qm', 'track the AIRD package');
    const tip = git('rev-parse', 'HEAD');
    mkdirSync(join(ws, '.agent', 'aird'), { recursive: true });
    symlinkSync(pkg, alias);

    for (const retry of [false, true]) {
      const root = join(dir, retry ? 'retry' : 'first-start');
      const overlay = join(root, 'ws', 'demo');
      const checkout = join(overlay, 'gateway');
      if (retry) {
        mkdirSync(join(overlay, packageRel), { recursive: true });
        execFileSync('git', ['clone', '--quiet', '--local', '--no-checkout', gateway, checkout]);
        assert.equal(existsSync(join(checkout, 'main.go')), false);
      }
      const result = await ensureWorkspaceCheckout(ws, 'demo', root, ['gateway'], 'master', packageRel);
      assert.equal(result.folder, overlay);
      assert.equal(readFileSync(join(checkout, 'main.go'), 'utf8'), 'base');
      assert.equal(execFileSync('git', ['-C', checkout, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), tip);
      const state = join(overlay, packageRel, 'STATE.md');
      assert.equal(realpathSync(state), realpathSync(join(checkout, packageRel, 'STATE.md')));
      assert.equal(readFileSync(state, 'utf8'), 'ready for delivery');
      writeFileSync(state, 'delivery evidence');
      await ensureWorkspaceCheckout(ws, 'demo', root, ['gateway'], 'master', packageRel);
      assert.equal(readFileSync(state, 'utf8'), 'delivery evidence', 'retry keeps edits in a complete checkout');
    }
    assert.equal(git('rev-parse', 'HEAD'), tip);
    assert.equal(git('status', '--porcelain'), '');
    assert.equal(realpathSync(alias), realpathSync(pkg));
    assert.equal(readFileSync(join(pkg, 'STATE.md'), 'utf8'), 'ready for delivery');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('polyrepo workspace: delivery gets worktrees for written repositories only and never touches the user checkouts', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sf-workspace-'));
  const ws = join(dir, 'ws');
  const front = repo(join(ws, 'front', 'app'), 'page.tsx');
  repo(join(ws, 'back', 'api'), 'main.go');
  const agent = repo(join(ws, '.agent'), 'README.md');
  writeFileSync(join(ws, 'go.work'), 'go 1.23\n');
  mkdirSync(join(ws, 'front', 'app', 'node_modules'));
  const pkg = join(ws, '.agent', 'aird', 'demo');
  mkdirSync(join(pkg, 'workorders'), { recursive: true });
  writeFileSync(join(pkg, 'STATE.md'), '---\nstatus: ready_for_delivery\nactive_wave: W1\n---\n');
  writeFileSync(join(pkg, 'REVIEW-MANIFEST.json'), JSON.stringify({ base: 'master' }));
  writeFileSync(join(pkg, 'workorders', 'WO-01.md'), '---\nid: WO-01\nkind: implementation\nstatus: ready\nwave: W1\nallowed_write_paths:\n  - front/app/page.tsx\n  - .agent/aird/demo/evidence/wo01.txt\n---\n# WO-01\n');
  agent('add', '-A'); agent('commit', '-qm', 'package');
  assert.deepEqual(nestedRepos(ws), ['.agent', 'back/api', 'front/app']);

  let spawnCount = 0;
  const threadMetadata = new Map<string, Record<string, unknown>>();
  const { bb, harness } = createFakePluginHost({ pluginId: 'software-factory', settings: { worktreeRoot: join(dir, 'worktrees') }, sdk: {
    system: { config: async () => ({ primaryHostId: 'host-fixture' }) },
    projects: { list: async () => [{ id: 'project-fixture', name: 'Fixture', sources: [{ path: ws, hostId: 'host-fixture', isDefault: true }] }] },
    providers: { list: async () => [{ id: 'claude-code', available: true }, { id: 'codex', available: true }], models: async () => ({ models: [] }) },
    threads: {
      get: async ({ threadId }: any) => makeThreadResponse({ id: threadId, providerId: 'claude-code', status: 'idle' }),
      spawn: async (args: { pluginMetadata: Record<string, unknown> }) => {
        const id = `thread-${++spawnCount}`;
        threadMetadata.set(id, args.pluginMetadata);
        return makeThreadResponse({ id, providerId: 'claude-code' });
      },
      getPluginMetadata: async ({ threadId }: { threadId: string }) => threadMetadata.get(threadId) ?? {},
      list: async () => [], send: async () => ({}),
    },
  } as any });
  try {
    await plugin(bb);
    const db = bb.storage.database();
    db.prepare(`INSERT INTO airds(id,project_id,folder,slug,title,created_at,archived,work_folder,worktree_note) VALUES ('fixture','project-fixture',?,?,?,0,0,?,?)`).run(ws, 'demo', 'Demo', ws, 'workspace');

    let detail: any = await harness.behavior.callRpc('aird_detail', { id: 'fixture' });
    assert.deepEqual(detail.deliveryRepos, ['front/app']); assert.equal(detail.deliveryReposReady, false);

    await harness.behavior.callRpc('aird_start', { id: 'fixture', stage: 'delivery' });
    const row = db.prepare(`SELECT * FROM airds WHERE id='fixture'`).get() as any;
    const overlay = row.work_folder;
    assert.equal(overlay, join(dir, 'worktrees', 'ws', 'demo'));
    const branchOf = (path: string) => execFileSync('git', ['-C', path, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' }).trim();
    assert.equal(branchOf(join(overlay, 'front', 'app')), 'aird/demo');
    // Code: an own clone whose git data lives inside the AIRD folder, not a worktree of the user's repository.
    assert.equal(lstatSync(join(overlay, 'front', 'app')).isSymbolicLink(), false);
    assert.equal(lstatSync(join(overlay, 'front', 'app', '.git')).isDirectory(), true);
    for (const linked of ['back', 'go.work']) assert.equal(lstatSync(join(overlay, linked)).isSymbolicLink(), true, linked);
    assert.equal(front('rev-parse', '--abbrev-ref', 'HEAD'), 'master', 'the user checkout keeps its branch');
    // The package is tracked in .agent here, so .agent travels as its own clone on the AIRD branch.
    assert.equal(lstatSync(join(overlay, '.agent')).isSymbolicLink(), false);
    assert.equal(branchOf(join(overlay, '.agent')), 'aird/demo');
    assert.equal(readFileSync(join(overlay, '.agent', 'aird', 'demo', 'STATE.md'), 'utf8'), readFileSync(join(pkg, 'STATE.md'), 'utf8'));

    const spawn = JSON.stringify(harness.inspection.sdk.callsTo('threads.spawn')[0]);
    assert.match(spawn, new RegExp(overlay.replace(/[/.]/g, '\\$&')));
    assert.match(spawn, /front\/app.*свой клон на ветке/);
    assert.match(spawn, /Пакет AIRD:/);
    assert.match(spawn, /node_modules/);
    assert.doesNotMatch(spawn, /worktree на ветке|в worktree/);
    assert.match(spawn, /\/aird-delivery-loop /);
    assert.doesNotMatch(spawn, /aird-delivery-pilot/);

    const pilot = await harness.behavior.callRpc('aird_start', {
      id: 'fixture', stage: 'delivery', note: 'aird-delivery-pilot\nContinue accepted W1.',
    }) as { threadId: string };
    assert.equal(threadMetadata.get(pilot.threadId)?.deliveryPilot, true);
    const pilotSpawn = JSON.stringify(harness.inspection.sdk.callsTo('threads.spawn').at(-1));
    assert.match(pilotSpawn, /\/aird-delivery-pilot /);
    assert.match(pilotSpawn, /Continue accepted W1/);
    assert.doesNotMatch(pilotSpawn, /\/aird-delivery-loop /);

    writeFileSync(join(overlay, '.agent', 'aird', 'demo', '.continue-here.md'),
      '---\ncheckpoint_kind: proactive_handoff\n---\n');
    await harness.behavior.callRpc('aird_continue', { id: 'fixture', threadId: pilot.threadId });
    const successor = `thread-${spawnCount}`;
    assert.equal(threadMetadata.get(successor)?.deliveryPilot, true);
    assert.match(JSON.stringify(harness.inspection.sdk.callsTo('threads.spawn').at(-1)), /\/aird-delivery-pilot /);

    const handoff = await harness.behavior.callAgentTool('sf_handoff', {}, { threadId: successor });
    assert.equal(handoff.isError, undefined, JSON.stringify(handoff));
    assert.equal(threadMetadata.get(`thread-${spawnCount}`)?.deliveryPilot, true);
    assert.match(JSON.stringify(harness.inspection.sdk.callsTo('threads.spawn').at(-1)), /\/aird-delivery-pilot /);

    await harness.behavior.callRpc('orchestrator_set', { stage: 'delivery', provider: 'codex', model: null, effort: null });
    await harness.behavior.callRpc('aird_start', { id: 'fixture', stage: 'delivery', note: 'aird-delivery-pilot' });
    assert.match(JSON.stringify(harness.inspection.sdk.callsTo('threads.spawn').at(-1)), /\$aird-delivery-pilot /);

    detail = await harness.behavior.callRpc('aird_detail', { id: 'fixture' });
    assert.equal(detail.deliveryReposReady, true); assert.equal(detail.summary.exists, true);
    assert.deepEqual(detail.deliveryRepos, ['front/app'], 'the package repository is not a code repository');
    assert.equal(detail.layout.ok, true, JSON.stringify(detail.layout));
    assert.deepEqual(detail.layout.checks.map((c: any) => c.label), ['Код front/app', 'Git-данные front/app', 'Пакет AIRD']);

    writeFileSync(join(overlay, 'front', 'app', 'page.tsx'), 'implemented');
    execFileSync('git', ['-C', join(overlay, 'front', 'app'), 'commit', '-qam', 'WO-01: implement']);
    const commits: any = await harness.behavior.callRpc('aird_commits', { id: 'fixture' });
    assert.ok(commits.commits.some((c: any) => c.subject === 'WO-01: implement'), JSON.stringify(commits));
    const sha = commits.commits.find((c: any) => c.subject === 'WO-01: implement').sha;
    const shown: any = await harness.behavior.callRpc('aird_commit', { id: 'fixture', sha });
    assert.equal(shown.error, null); assert.match(shown.patch, /implemented/);
    assert.equal(readFileSync(join(ws, 'front', 'app', 'page.tsx'), 'utf8'), 'base', 'the user checkout is untouched');
    assert.equal(front('rev-parse', 'refs/heads/aird/demo'), sha, 'Factory pushed the AIRD branch into the user repository');

    // A second start is idempotent; an empty note may arrive as null from the bb RPC transport.
    await harness.behavior.callRpc('aird_start', { id: 'fixture', stage: 'delivery', note: null });
    assert.equal(branchOf(join(overlay, 'front', 'app')), 'aird/demo');
  } finally { await harness.lifecycle.dispose(); rmSync(dir, { recursive: true, force: true }); }
});

test('an untracked workspace package moves inside the AIRD folder; the old path links to it; a legacy worktree becomes a clone', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sf-workspace-pkg-'));
  const ws = join(dir, 'ws');
  const front = repo(join(ws, 'front', 'app'), 'page.tsx');
  repo(join(ws, '.agent'), 'README.md');
  const pkg = join(ws, '.agent', 'aird', 'demo');
  mkdirSync(join(pkg, 'workorders'), { recursive: true });
  writeFileSync(join(pkg, 'STATE.md'), '---\nstatus: ready_for_delivery\nactive_wave: W1\n---\n');
  writeFileSync(join(pkg, 'workorders', 'WO-01.md'), '---\nid: WO-01\nkind: implementation\nstatus: ready\nwave: W1\nallowed_write_paths:\n  - front/app/page.tsx\n---\n# WO-01\n');
  // A legacy layout: a git worktree of the user's repository, made before clones.
  const overlay = join(dir, 'worktrees', 'ws', 'demo');
  mkdirSync(join(overlay, 'front'), { recursive: true });
  writeFileSync(join(ws, 'front', 'app', '.env'), 'TRACKED=1'); writeFileSync(join(ws, 'front', 'app', '.gitignore'), 'node_modules\n');
  front('add', '.env', '.gitignore'); front('commit', '-qm', 'env');
  front('worktree', 'add', '-q', '-b', 'aird/demo', join(overlay, 'front', 'app'));
  mkdirSync(join(overlay, 'front', 'app', 'node_modules', 'dep'), { recursive: true });
  const { bb, harness } = createFakePluginHost({ pluginId: 'software-factory', settings: { worktreeRoot: join(dir, 'worktrees') }, sdk: {
    system: { config: async () => ({ primaryHostId: 'host-fixture' }) },
    projects: { list: async () => [{ id: 'project-fixture', name: 'Fixture', sources: [{ path: ws, hostId: 'host-fixture', isDefault: true }] }] },
    providers: { list: async () => [{ id: 'claude-code', available: true }], models: async () => ({ models: [] }) },
    threads: { get: async ({ threadId }: any) => makeThreadResponse({ id: threadId, providerId: 'claude-code', status: 'idle' }), spawn: async () => makeThreadResponse({ id: 'thread-1' }), list: async () => [], send: async () => ({}) },
  } as any });
  try {
    await plugin(bb);
    const db = bb.storage.database();
    const repos = JSON.stringify([{ rel: 'front/app', main: join(ws, 'front', 'app'), path: join(overlay, 'front', 'app'), branch: 'aird/demo', base: 'master' }]);
    db.prepare(`INSERT INTO airds(id,project_id,folder,slug,title,created_at,archived,work_folder,worktree,branch,repos) VALUES ('fixture','project-fixture',?,?,?,0,0,?,?,?,?)`).run(ws, 'demo', 'Demo', overlay, overlay, 'aird/demo', repos);
    let detail: any = await harness.behavior.callRpc('aird_detail', { id: 'fixture' });
    assert.equal(detail.layout.ok, false, 'a worktree keeps git data outside the AIRD folder');
    assert.match(JSON.stringify(detail.layout.checks), /вне рабочей папки/);

    await harness.behavior.callRpc('aird_start', { id: 'fixture', stage: 'delivery' });
    assert.equal(lstatSync(join(overlay, 'front', 'app', '.git')).isDirectory(), true, 'the worktree became an own clone');
    assert.equal(lstatSync(join(overlay, 'front', 'app', 'node_modules', 'dep')).isDirectory(), true, 'installed dependencies survive the migration');
    assert.equal(readFileSync(join(overlay, 'front', 'app', '.env'), 'utf8'), 'TRACKED=1', 'a tracked .env comes with the clone');
    assert.equal(lstatSync(join(overlay, '.agent', 'aird', 'demo')).isDirectory(), true);
    assert.equal(lstatSync(join(overlay, '.agent', 'aird', 'demo')).isSymbolicLink(), false, 'the package lives inside the AIRD folder');
    assert.equal(lstatSync(pkg).isSymbolicLink(), true, 'the old path links to it');
    assert.equal(realpathSync(join(pkg, 'STATE.md')), realpathSync(join(overlay, '.agent', 'aird', 'demo', 'STATE.md')));
    detail = await harness.behavior.callRpc('aird_detail', { id: 'fixture' });
    assert.equal(detail.layout.ok, true, JSON.stringify(detail.layout));
  } finally { await harness.lifecycle.dispose(); rmSync(dir, { recursive: true, force: true }); }
});
