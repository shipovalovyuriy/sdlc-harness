import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { branchTree, findRepos, groupRepos, nestBranches, parseStatusV2, repoView, resolveBase } from '../src/branches.ts';

function fixture() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'sf-branches-')));
  const run = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const init = (path: string) => {
    mkdirSync(path, { recursive: true });
    run(path, 'init', '-q', '-b', 'main');
    run(path, 'config', 'user.email', 'fixture@example.invalid');
    run(path, 'config', 'user.name', 'Fixture');
  };
  const commit = (cwd: string, text: string) => {
    writeFileSync(join(cwd, 'file.txt'), text);
    run(cwd, 'add', 'file.txt');
    run(cwd, 'commit', '-qm', text);
    return run(cwd, 'rev-parse', 'HEAD');
  };
  return { dir, run, init, commit };
}

test('a repository groups its main checkout, linked worktrees and local clones, including clones outside the project', () => {
  const { dir, run, init, commit } = fixture();
  try {
    const workspace = join(dir, 'ws');
    const repo = join(workspace, 'back', 'api');
    init(repo);
    commit(repo, 'base');
    run(repo, 'worktree', 'add', '-q', '-b', 'feature/x', join(workspace, '.worktrees', 'api-x'));
    run(workspace, 'clone', '-q', '--local', repo, join(workspace, 'tmp', 'api-copy'));
    const other = join(workspace, 'front');
    init(other);
    commit(other, 'front');
    const airdRoot = join(dir, 'aird-worktrees');
    run(dir, 'clone', '-q', '--local', '--no-checkout', repo, join(airdRoot, 'ws', 'slug', 'back', 'api'));

    const candidates = findRepos(workspace, 3);
    assert.equal(candidates.length, 4);
    const groups = groupRepos(candidates, findRepos(airdRoot, 6));
    assert.deepEqual(groups.map((group) => group.path), [repo, other]);
    const api = groups[0]!;
    assert.deepEqual(api.worktrees, [join(workspace, '.worktrees', 'api-x')]);
    assert.deepEqual(api.clones, [join(airdRoot, 'ws', 'slug', 'back', 'api'), join(workspace, 'tmp', 'api-copy')]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('branches nest under the closest branch they descend from; merged branches are flagged', async () => {
  const { dir, run, init, commit } = fixture();
  try {
    const repo = join(dir, 'repo');
    init(repo);
    commit(repo, 'base');
    run(repo, 'branch', 'done-already');
    run(repo, 'checkout', '-qb', 'feature/a');
    commit(repo, 'a1');
    commit(repo, 'a2');
    run(repo, 'checkout', '-qb', 'feature/b');
    commit(repo, 'b1');
    run(repo, 'checkout', '-q', 'main');
    run(repo, 'checkout', '-qb', 'fix/c');
    commit(repo, 'c1');
    run(repo, 'checkout', '-q', 'main');
    commit(repo, 'main moves on');

    const tree = await branchTree(repo, { remotes: false });
    assert.equal(tree.base, 'main');
    const byName = new Map(tree.branches.map((branch) => [branch.name, branch]));
    assert.equal(byName.has('main'), false, 'the base is the root, not a child');
    assert.equal(byName.get('feature/a')!.parent, null);
    assert.equal(byName.get('feature/a')!.ahead, 2);
    assert.equal(byName.get('feature/a')!.behind, 1);
    assert.equal(byName.get('feature/b')!.parent, 'feature/a');
    assert.equal(byName.get('feature/b')!.aheadOfParent, 1);
    assert.equal(byName.get('feature/b')!.ahead, 3);
    assert.equal(byName.get('fix/c')!.parent, null);
    assert.equal(byName.get('done-already')!.merged, true);
    assert.equal(byName.get('feature/a')!.merged, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('nesting ignores branches at the same commit and keeps the deepest ancestor', () => {
  // c3 -> c2 -> c1 (base excluded); a at c1, b at c2, twin at c2, top at c3
  const revList = ['c3 c2', 'c2 c1', 'c1 base'].join('\n');
  const links = nestBranches(
    [
      { name: 'a', sha: 'c1' },
      { name: 'b', sha: 'c2' },
      { name: 'twin', sha: 'c2' },
      { name: 'top', sha: 'c3' },
    ],
    revList,
  );
  assert.deepEqual(links.get('b'), { parent: 'a', aheadOfParent: 1 });
  assert.deepEqual(links.get('twin'), { parent: 'a', aheadOfParent: 1 });
  assert.deepEqual(links.get('top'), { parent: 'b', aheadOfParent: 1 });
  assert.equal(links.has('a'), false);
});

test('checkouts report branch, dirty files, detached HEADs and clone commits the repository does not have', async () => {
  const { dir, run, init, commit } = fixture();
  try {
    const repo = join(dir, 'repo');
    init(repo);
    const first = commit(repo, 'base');
    commit(repo, 'second');
    run(repo, 'worktree', 'add', '-q', '--detach', join(dir, 'detached'), first);
    run(repo, 'branch', 'aird/demo');
    const clone = join(dir, 'clone');
    run(dir, 'clone', '-q', '--local', repo, clone);
    run(clone, 'config', 'user.email', 'fixture@example.invalid');
    run(clone, 'config', 'user.name', 'Fixture');
    run(clone, 'checkout', '-q', 'aird/demo');
    commit(clone, 'clone work 1');
    commit(clone, 'clone work 2');
    const onlyClone = join(dir, 'clone-only');
    run(dir, 'clone', '-q', '--local', repo, onlyClone);
    run(onlyClone, 'checkout', '-qb', 'aird/new');
    writeFileSync(join(repo, 'untracked.txt'), 'x');
    writeFileSync(join(repo, 'file.txt'), 'changed');

    const [group] = groupRepos([repo], [clone, onlyClone]);
    const view = await repoView(group!, { remotes: false });
    const byPath = new Map(view.checkouts.map((checkout) => [checkout.path, checkout]));
    const main = byPath.get(repo)!;
    assert.equal(main.kind, 'main');
    assert.equal(main.branch, 'main');
    assert.equal(main.dirty, 2);
    const detached = byPath.get(join(dir, 'detached'))!;
    assert.equal(detached.kind, 'worktree');
    assert.equal(detached.detached, true);
    assert.equal(detached.sha, first);
    const ahead = byPath.get(clone)!;
    assert.equal(ahead.kind, 'clone');
    assert.equal(ahead.branch, 'aird/demo');
    assert.deepEqual(ahead.unsynced, { ahead: 2, behind: 0, missing: false });
    assert.deepEqual(byPath.get(onlyClone)!.unsynced, { ahead: 0, behind: 0, missing: true });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the base skips a remote HEAD left on an old branch and a stale local copy; an explicit base wins', async () => {
  const { dir, run, init, commit } = fixture();
  try {
    const origin = join(dir, 'origin');
    init(origin);
    commit(origin, 'old default');
    run(origin, 'branch', 'legacy');
    commit(origin, 'main ahead');
    const work = join(dir, 'work');
    run(dir, 'clone', '-q', origin, work);
    run(work, 'remote', 'set-head', 'origin', 'legacy');
    assert.equal((await resolveBase(work))?.name, 'main');
    commit(origin, 'unpulled');
    run(work, 'fetch', '-q');
    assert.equal((await resolveBase(work))?.name, 'origin/main', 'local main is behind origin/main');
    assert.equal((await resolveBase(work, 'legacy'))?.name, 'origin/legacy');
    assert.equal((await resolveBase(work, 'nope'))?.name, 'origin/main');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('porcelain v2 status parses branch, upstream counts and entries', () => {
  const parsed = parseStatusV2(
    ['# branch.oid abc123', '# branch.head feature/x', '# branch.upstream origin/feature/x', '# branch.ab +2 -1', '1 .M N... 100644 100644 100644 a b file.ts', '? new.txt', ''].join('\n'),
  );
  assert.deepEqual(parsed, { branch: 'feature/x', sha: 'abc123', upstream: 'origin/feature/x', ahead: 2, behind: 1, dirty: 2 });
  assert.equal(parseStatusV2('# branch.oid abc\n# branch.head (detached)\n').branch, null);
});
