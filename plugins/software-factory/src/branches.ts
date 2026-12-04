// Branch tree and checkouts of every repository in a project, read with git
// on the server machine. A repository is grouped with all its working copies:
// the user's main checkout, linked worktrees (`git worktree add`) and local
// clones whose `origin` is that checkout (the AIRD clones Factory makes under
// its worktree root, `git clone --local`). Branches form a tree rooted at the
// default branch: a branch hangs under the closest other branch its tip
// descends from, otherwise under the base.
import { execFile } from "node:child_process";
import { lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SEP = "\u001f";

function git(cwd: string, args: string[], timeoutMs = 20_000): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    execFile(
      "git",
      ["-C", cwd, ...args],
      {
        timeout: timeoutMs,
        maxBuffer: 32 * 1024 * 1024,
        // Never block on a credential prompt or an optional lock: this is a read-only view.
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" },
      },
      (error, stdout) => {
        if (error) reject(error);
        else resolvePromise(stdout);
      },
    );
  });
}

async function tryGit(cwd: string, args: string[], timeoutMs?: number): Promise<string | null> {
  try {
    return await git(cwd, args, timeoutMs);
  } catch {
    return null;
  }
}

function real(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}

async function inPool<T>(items: T[], size: number, run: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) await run(items[next++]!);
    }),
  );
}

// ------------------------------------------------------------ discovery

const SKIP_DIRS = new Set(["node_modules", ".git", "vendor", "dist", "build", ".cache", ".next", "target", "__pycache__"]);

/**
 * Repository roots under a folder (the folder itself when it is one). Symlinks
 * are not followed: an AIRD workspace overlay links the user's own checkouts.
 */
export function findRepos(root: string, maxDepth: number): string[] {
  const found: string[] = [];
  const walk = (dir: string, depth: number) => {
    try {
      lstatSync(join(dir, ".git"));
      found.push(dir);
      return;
    } catch {
      // not a repository root
    }
    if (depth >= maxDepth) return;
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      if (SKIP_DIRS.has(name)) continue;
      const child = join(dir, name);
      try {
        if (!lstatSync(child).isDirectory()) continue;
      } catch {
        continue;
      }
      walk(child, depth + 1);
    }
  };
  walk(root, 0);
  return found.sort();
}

export interface RepoIdentity {
  /** Working-copy root. */
  path: string;
  /** Real path of the shared git dir: equal for a checkout and its linked worktrees. */
  common: string;
  /** The checkout owns its `.git` directory (not a linked worktree). */
  own: boolean;
  /** `origin` URL resolved to a real local path, when it points at a folder. */
  originPath: string | null;
}

/** Local path an `origin` URL names, or null for a network remote. */
export function localRemotePath(url: string, from: string): string | null {
  const value = url.trim();
  if (!value) return null;
  if (value.startsWith("file://")) {
    try {
      return real(fileURLToPath(value));
    } catch {
      return null;
    }
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//iu.test(value) || /^[^/\\]+@[^:]+:/u.test(value)) return null;
  if (isAbsolute(value)) return real(value);
  if (value.startsWith(".")) return real(resolve(from, value));
  return null;
}

function originUrl(gitDir: string): string | null {
  let text: string;
  try {
    text = readFileSync(join(gitDir, "config"), "utf8");
  } catch {
    return null;
  }
  let inOrigin = false;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      inOrigin = /^\[remote\s+"origin"\]$/u.test(line);
      continue;
    }
    if (inOrigin) {
      const match = /^url\s*=\s*(.+)$/u.exec(line);
      if (match) return match[1]!.trim();
    }
  }
  return null;
}

/** Reads `.git` only, no git calls. Null when the folder is not a repository root. */
export function identify(path: string): RepoIdentity | null {
  const dotGit = join(path, ".git");
  try {
    if (lstatSync(dotGit).isDirectory()) {
      const url = originUrl(dotGit);
      return { path, common: real(dotGit), own: true, originPath: url ? localRemotePath(url, path) : null };
    }
    const gitdir = /^gitdir:\s*(.+)$/mu.exec(readFileSync(dotGit, "utf8"))?.[1]?.trim();
    if (!gitdir) return null;
    const absolute = resolve(path, gitdir);
    const common = /[/\\]worktrees[/\\][^/\\]+[/\\]?$/u.test(absolute) ? dirname(dirname(absolute)) : absolute;
    const url = originUrl(common);
    return { path, common: real(common), own: false, originPath: url ? localRemotePath(url, path) : null };
  } catch {
    return null;
  }
}

export interface RepoGroup {
  /** The repository's main checkout (owns the git dir). */
  path: string;
  common: string;
  /** Checkouts found on disk that are linked worktrees of it. */
  worktrees: string[];
  /** Own-`.git` clones whose origin is this repository. */
  clones: string[];
}

/**
 * Groups working copies into repositories. `candidates` are the repositories
 * of the project; `extra` are checkouts elsewhere (the AIRD worktree root)
 * that only join a group, never start one.
 */
export function groupRepos(candidates: string[], extra: string[] = []): RepoGroup[] {
  const byCommon = new Map<string, RepoGroup>();
  const ids = candidates.map(identify).filter((id): id is RepoIdentity => id !== null);
  for (const id of ids) {
    const group = byCommon.get(id.common) ?? { path: id.path, common: id.common, worktrees: [], clones: [] };
    byCommon.set(id.common, group);
    if (real(group.path) !== real(id.path)) group.worktrees.push(id.path);
  }
  // The main checkout owns the git dir (`<main>/.git`), even when only a linked
  // worktree of it lies in the project.
  for (const group of byCommon.values()) {
    const main = dirname(group.common);
    if (identify(main)?.common !== group.common) continue;
    group.worktrees = [...group.worktrees, group.path].filter((path) => real(path) !== real(main));
    group.path = main;
  }
  const byMainPath = new Map<string, RepoGroup>();
  for (const group of byCommon.values()) byMainPath.set(real(group.path), group);
  // A local clone of another repository of the project is one more checkout of it.
  for (const id of ids) {
    if (!id.own || !id.originPath) continue;
    const parent = byMainPath.get(id.originPath);
    const self = byCommon.get(id.common);
    if (!parent || !self || parent === self) continue;
    parent.clones.push(self.path, ...self.worktrees);
    byCommon.delete(id.common);
    byMainPath.delete(real(self.path));
  }
  for (const path of extra) {
    const id = identify(path);
    if (!id) continue;
    const own = byCommon.get(id.common);
    if (own) {
      if (real(own.path) !== real(path)) own.worktrees.push(path);
      continue;
    }
    const origin = id.own ? id.originPath : (identify(dirname(id.common))?.originPath ?? null);
    const parent = origin ? byMainPath.get(origin) : undefined;
    if (parent) parent.clones.push(path);
  }
  for (const group of byCommon.values()) {
    const unique = (paths: string[]) => [...new Map(paths.map((path) => [real(path), path])).values()].sort();
    group.worktrees = unique(group.worktrees);
    group.clones = unique(group.clones);
  }
  return [...byCommon.values()].sort((a, b) => a.path.localeCompare(b.path));
}

// ------------------------------------------------------------ checkouts

export type CheckoutKind = "main" | "worktree" | "clone";

export interface CheckoutState {
  path: string;
  kind: CheckoutKind;
  branch: string | null;
  sha: string | null;
  detached: boolean;
  /** Changed + untracked entries; null when status could not be read. */
  dirty: number | null;
  date: string | null;
  subject: string | null;
  /** Upstream tracking (`origin/<branch>`): commits ahead / behind. */
  upstream: string | null;
  ahead: number | null;
  behind: number | null;
  /** For a clone: commits on its branch that the repository's branch does not have, and the reverse. */
  unsynced: { ahead: number; behind: number; missing: boolean } | null;
  /** The folder is gone (a prunable worktree). */
  missing: boolean;
  rebasing: string | null;
}

interface WorktreeEntry {
  path: string;
  sha: string | null;
  branch: string | null;
  prunable: boolean;
}

export function parseWorktreeList(text: string): WorktreeEntry[] {
  return text
    .split(/\n\n+/u)
    .map((block) => {
      const path = /^worktree (.+)$/mu.exec(block)?.[1] ?? null;
      if (!path) return null;
      const sha = /^HEAD ([0-9a-f]+)$/mu.exec(block)?.[1] ?? null;
      const ref = /^branch (.+)$/mu.exec(block)?.[1] ?? null;
      return {
        path,
        sha,
        branch: ref ? ref.replace(/^refs\/heads\//u, "") : null,
        prunable: /^prunable\b/mu.test(block),
      };
    })
    .filter((entry): entry is WorktreeEntry => entry !== null);
}

/** `git status --porcelain=v2 --branch` → branch, sha, upstream counts and the number of changed entries. */
export function parseStatusV2(text: string): {
  branch: string | null;
  sha: string | null;
  upstream: string | null;
  ahead: number | null;
  behind: number | null;
  dirty: number;
} {
  let branch: string | null = null;
  let sha: string | null = null;
  let upstream: string | null = null;
  let ahead: number | null = null;
  let behind: number | null = null;
  let dirty = 0;
  for (const line of text.split("\n")) {
    if (!line) continue;
    if (line.startsWith("# branch.oid ")) {
      const value = line.slice(13).trim();
      sha = value === "(initial)" ? null : value;
    } else if (line.startsWith("# branch.head ")) {
      const value = line.slice(14).trim();
      branch = value === "(detached)" ? null : value;
    } else if (line.startsWith("# branch.upstream ")) {
      upstream = line.slice(18).trim();
    } else if (line.startsWith("# branch.ab ")) {
      const match = /\+(\d+) -(\d+)/u.exec(line);
      if (match) {
        ahead = Number(match[1]);
        behind = Number(match[2]);
      }
    } else if (!line.startsWith("#")) {
      dirty += 1;
    }
  }
  return { branch, sha, upstream, ahead, behind, dirty };
}

function rebaseState(gitDir: string): string | null {
  const exists = (name: string) => {
    try {
      lstatSync(join(gitDir, name));
      return true;
    } catch {
      return false;
    }
  };
  if (exists("rebase-merge") || exists("rebase-apply")) return "rebase";
  if (exists("MERGE_HEAD")) return "merge";
  if (exists("CHERRY_PICK_HEAD")) return "cherry-pick";
  if (exists("BISECT_LOG")) return "bisect";
  return null;
}

async function checkoutState(path: string, kind: CheckoutKind, known: WorktreeEntry | null): Promise<CheckoutState> {
  const base: CheckoutState = {
    path,
    kind,
    branch: known?.branch ?? null,
    sha: known?.sha ?? null,
    detached: known ? known.branch === null : false,
    dirty: null,
    date: null,
    subject: null,
    upstream: null,
    ahead: null,
    behind: null,
    unsynced: null,
    missing: known?.prunable ?? false,
    rebasing: null,
  };
  try {
    if (!lstatSync(path).isDirectory()) return { ...base, missing: true };
  } catch {
    return { ...base, missing: true };
  }
  const [status, head, gitDir] = await Promise.all([
    tryGit(path, ["status", "--porcelain=v2", "--branch", "--untracked-files=normal", "--ignore-submodules=dirty"], 30_000),
    tryGit(path, ["log", "-1", `--format=%cI${SEP}%s`, "HEAD"]),
    tryGit(path, ["rev-parse", "--absolute-git-dir"]),
  ]);
  const parsed = status !== null ? parseStatusV2(status) : null;
  const [date = null, subject = null] = head ? head.trim().split(SEP) : [];
  const branch = parsed ? parsed.branch : base.branch;
  return {
    ...base,
    branch,
    sha: parsed?.sha ?? base.sha,
    detached: parsed ? parsed.branch === null && parsed.sha !== null : base.detached,
    dirty: parsed?.dirty ?? null,
    date: date || null,
    subject: subject || null,
    upstream: parsed?.upstream ?? null,
    ahead: parsed?.ahead ?? null,
    behind: parsed?.behind ?? null,
    rebasing: gitDir ? rebaseState(gitDir.trim()) : null,
  };
}

/** A clone's branch against the same branch in the repository it was cloned from. */
async function cloneSync(clone: CheckoutState, repoBranches: Map<string, string>): Promise<CheckoutState["unsynced"]> {
  if (!clone.branch || !clone.sha) return null;
  const target = repoBranches.get(clone.branch);
  if (!target) return { ahead: 0, behind: 0, missing: true };
  if (target === clone.sha) return { ahead: 0, behind: 0, missing: false };
  const counts = await tryGit(clone.path, ["rev-list", "--left-right", "--count", `HEAD...${target}`]);
  const match = counts ? /^(\d+)\s+(\d+)/u.exec(counts.trim()) : null;
  if (match) return { ahead: Number(match[1]), behind: Number(match[2]), missing: false };
  // The repository moved past what the clone has seen: fall back to its tracking ref.
  if (clone.upstream && clone.ahead !== null && clone.behind !== null) return { ahead: clone.ahead, behind: clone.behind, missing: false };
  return null;
}

// ------------------------------------------------------------ branch tree

export interface BranchNode {
  /** `feature/x`, or `origin/feature/x` for a branch that exists only on the remote. */
  name: string;
  sha: string;
  short: string;
  date: string | null;
  subject: string | null;
  author: string | null;
  remote: boolean;
  /** Parent branch name; null = hangs under the base (or is the base). */
  parent: string | null;
  /** Commits on the branch not on the base, and on the base not on the branch. */
  ahead: number | null;
  behind: number | null;
  /** Commits on top of the parent branch (when the parent is a branch, not the base). */
  aheadOfParent: number | null;
  merged: boolean;
  upstream: string | null;
  /** `[ahead 1, behind 2]`, `[gone]` … as git prints it, brackets removed. */
  track: string | null;
}

export interface BranchTree {
  base: string | null;
  baseSha: string | null;
  baseDate: string | null;
  baseSubject: string | null;
  branches: BranchNode[];
  /** Remote-only branches left out (when remotes were not requested). */
  hiddenRemote: number;
  /** The tree was flattened (history too large to nest). */
  flat: boolean;
}

async function verify(cwd: string, rev: string): Promise<string | null> {
  return (await tryGit(cwd, ["rev-parse", "--verify", "--quiet", `${rev}^{commit}`]))?.trim() || null;
}

/** A branch name at its most advanced form: local or `origin/`, whichever is ahead (local wins when they diverged). */
async function freshest(cwd: string, name: string): Promise<{ name: string; sha: string } | null> {
  const short = name.replace(/^origin\//u, "");
  const local = await verify(cwd, `refs/heads/${short}`);
  const remote = await verify(cwd, `refs/remotes/origin/${short}`);
  if (local && remote && local !== remote) {
    const localBehind = (await tryGit(cwd, ["merge-base", "--is-ancestor", local, remote])) !== null;
    return localBehind ? { name: `origin/${short}`, sha: remote } : { name: short, sha: local };
  }
  if (local) return { name: short, sha: local };
  if (remote) return { name: `origin/${short}`, sha: remote };
  return null;
}

/**
 * The base the tree hangs from. An explicit choice wins; otherwise the
 * remote's default branch, unless `main`/`master` already descends from it (a
 * remote HEAD left on an old branch). A stale local copy is skipped for its
 * `origin/` twin, or every branch would look ahead by the unpulled commits.
 */
export async function resolveBase(cwd: string, preferred: string | null = null): Promise<{ name: string; sha: string } | null> {
  if (preferred) {
    const chosen = await freshest(cwd, preferred);
    if (chosen) return chosen;
  }
  const remoteHead = (await tryGit(cwd, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]))?.trim() || null;
  const names = [...new Set([remoteHead?.replace(/^origin\//u, ""), "main", "master", "develop", "dev"].filter((name): name is string => Boolean(name)))];
  let best: { name: string; sha: string } | null = null;
  for (const name of names) {
    const candidate = await freshest(cwd, name);
    if (!candidate) continue;
    if (!best) {
      best = candidate;
      continue;
    }
    if (!["main", "master"].includes(name)) continue;
    if (candidate.sha !== best.sha && (await tryGit(cwd, ["merge-base", "--is-ancestor", best.sha, candidate.sha])) !== null) best = candidate;
  }
  return best;
}

/** Parent links from `rev-list --parents` restricted to commits not on the base. */
export function nestBranches(
  tips: { name: string; sha: string }[],
  revList: string,
): Map<string, { parent: string; aheadOfParent: number }> {
  const parents = new Map<string, string[]>();
  for (const line of revList.split("\n")) {
    const [sha, ...rest] = line.trim().split(" ");
    if (sha) parents.set(sha, rest);
  }
  const reach = new Map<string, Set<string>>();
  const reachOf = (tip: string): Set<string> => {
    const cached = reach.get(tip);
    if (cached) return cached;
    const seen = new Set<string>();
    const stack = [tip];
    while (stack.length) {
      const sha = stack.pop()!;
      if (seen.has(sha) || !parents.has(sha)) continue;
      seen.add(sha);
      for (const parent of parents.get(sha)!) stack.push(parent);
    }
    reach.set(tip, seen);
    return seen;
  };
  const result = new Map<string, { parent: string; aheadOfParent: number }>();
  for (const branch of tips) {
    const own = reachOf(branch.sha);
    if (own.size === 0) continue;
    let best: { name: string; size: number } | null = null;
    for (const other of tips) {
      if (other.name === branch.name || other.sha === branch.sha || !own.has(other.sha)) continue;
      const size = reachOf(other.sha).size;
      if (!best || size > best.size || (size === best.size && other.name < best.name)) best = { name: other.name, size };
    }
    if (best) result.set(branch.name, { parent: best.name, aheadOfParent: own.size - best.size });
  }
  return result;
}

const MAX_NEST_COMMITS = 40_000;

export async function branchTree(cwd: string, options: { remotes: boolean; base?: string | null }): Promise<BranchTree> {
  const base = await resolveBase(cwd, options.base ?? null);
  const fields = [
    "%(refname)",
    "%(refname:short)",
    "%(objectname)",
    "%(objectname:short)",
    "%(committerdate:iso-strict)",
    "%(contents:subject)",
    "%(authorname)",
    "%(upstream:short)",
    "%(upstream:track,nobracket)",
    base ? `%(ahead-behind:${base.sha})` : "",
  ];
  const out = (await tryGit(cwd, ["for-each-ref", `--format=${fields.join(SEP)}`, "refs/heads", "refs/remotes"])) ?? "";
  const rows = out
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [ref = "", name = "", sha = "", short = "", date = "", subject = "", author = "", upstream = "", track = "", ab = ""] = line.split(SEP);
      const counts = /^(\d+) (\d+)$/u.exec(ab.trim());
      return {
        ref,
        name,
        sha,
        short,
        date: date || null,
        subject: subject || null,
        author: author || null,
        upstream: upstream || null,
        track: track || null,
        ahead: counts ? Number(counts[1]) : null,
        behind: counts ? Number(counts[2]) : null,
      };
    });
  const local = rows.filter((row) => row.ref.startsWith("refs/heads/"));
  const tracked = new Set(local.map((row) => row.upstream).filter(Boolean));
  const localNames = new Set(local.map((row) => row.name));
  const remoteOnly = rows.filter(
    (row) =>
      row.ref.startsWith("refs/remotes/") &&
      !row.ref.endsWith("/HEAD") &&
      row.name.includes("/") &&
      !tracked.has(row.name) &&
      !localNames.has(row.name.replace(/^[^/]+\//u, "")),
  );
  const baseShort = base?.name.replace(/^origin\//u, "") ?? null;
  const isBase = (row: { name: string }) => base !== null && (row.name === base.name || row.name === baseShort || row.name === `origin/${baseShort}`);
  const visible = [...local, ...(options.remotes ? remoteOnly : [])].filter((row) => !isBase(row));
  const nodes: BranchNode[] = visible.map((row) => ({
    name: row.name,
    sha: row.sha,
    short: row.short,
    date: row.date,
    subject: row.subject,
    author: row.author,
    remote: row.ref.startsWith("refs/remotes/"),
    parent: null,
    ahead: row.ahead,
    behind: row.behind,
    aheadOfParent: null,
    merged: row.ahead === 0,
    upstream: row.upstream,
    track: row.track,
  }));
  let flat = false;
  const open = nodes.filter((node) => !node.merged);
  if (base && open.length > 1) {
    const tips = [...new Set(open.map((node) => node.sha))];
    const revList = await tryGit(cwd, ["rev-list", "--parents", `--max-count=${MAX_NEST_COMMITS + 1}`, ...tips, "--not", base.sha], 30_000);
    const count = revList ? revList.split("\n").filter(Boolean).length : 0;
    if (revList === null || count > MAX_NEST_COMMITS) {
      flat = true;
    } else {
      const links = nestBranches(open.map((node) => ({ name: node.name, sha: node.sha })), revList);
      for (const node of open) {
        const link = links.get(node.name);
        if (link) {
          node.parent = link.parent;
          node.aheadOfParent = link.aheadOfParent;
        }
      }
    }
  }
  const baseHead = base ? await tryGit(cwd, ["log", "-1", `--format=%cI${SEP}%s`, base.sha]) : null;
  const [baseDate = null, baseSubject = null] = baseHead ? baseHead.trim().split(SEP) : [];
  return {
    base: base?.name ?? null,
    baseSha: base?.sha ?? null,
    baseDate: baseDate || null,
    baseSubject: baseSubject || null,
    branches: nodes.sort((a, b) => (a.date ?? "") < (b.date ?? "") ? 1 : (a.date ?? "") > (b.date ?? "") ? -1 : a.name.localeCompare(b.name)),
    hiddenRemote: options.remotes ? 0 : remoteOnly.filter((row) => !isBase(row)).length,
    flat,
  };
}

// ------------------------------------------------------------ one repository

export interface RepoView {
  path: string;
  checkouts: CheckoutState[];
  tree: BranchTree;
  error: string | null;
}

export async function repoView(group: RepoGroup, options: { remotes: boolean; base?: string | null }): Promise<RepoView> {
  const listed = parseWorktreeList((await tryGit(group.path, ["worktree", "list", "--porcelain"])) ?? "");
  const entries: { path: string; kind: CheckoutKind; known: WorktreeEntry | null }[] = [];
  const seen = new Set<string>();
  const add = (path: string, kind: CheckoutKind, known: WorktreeEntry | null) => {
    const key = real(path);
    if (seen.has(key)) return;
    seen.add(key);
    entries.push({ path, kind, known });
  };
  if (listed.length) {
    add(listed[0]!.path, "main", listed[0]!);
    for (const entry of listed.slice(1)) add(entry.path, "worktree", entry);
  } else {
    add(group.path, "main", null);
  }
  for (const path of group.worktrees) add(path, "worktree", null);
  for (const path of group.clones) add(path, "clone", null);

  const [tree, checkouts] = await Promise.all([
    branchTree(group.path, options),
    (async () => {
      const states: CheckoutState[] = new Array(entries.length);
      await inPool(entries.map((entry, index) => ({ entry, index })), 6, async ({ entry, index }) => {
        states[index] = await checkoutState(entry.path, entry.kind, entry.known);
      });
      return states;
    })(),
  ]);
  const repoBranches = new Map(tree.branches.filter((node) => !node.remote).map((node) => [node.name, node.sha]));
  if (tree.base && tree.baseSha && !tree.base.startsWith("origin/")) repoBranches.set(tree.base, tree.baseSha);
  for (const name of ["main", "master"]) {
    if (!repoBranches.has(name)) {
      const sha = await verify(group.path, `refs/heads/${name}`);
      if (sha) repoBranches.set(name, sha);
    }
  }
  await inPool(checkouts.filter((checkout) => checkout.kind === "clone"), 6, async (checkout) => {
    checkout.unsynced = await cloneSync(checkout, repoBranches);
  });
  return { path: group.path, checkouts, tree, error: null };
}

export async function projectRepoViews(groups: RepoGroup[], options: { remotes: boolean; bases?: Record<string, string> }): Promise<RepoView[]> {
  const views: RepoView[] = new Array(groups.length);
  await inPool(groups.map((group, index) => ({ group, index })), 4, async ({ group, index }) => {
    try {
      views[index] = await repoView(group, { remotes: options.remotes, base: options.bases?.[group.path] ?? null });
    } catch (error) {
      views[index] = {
        path: group.path,
        checkouts: [],
        tree: { base: null, baseSha: null, baseDate: null, baseSubject: null, branches: [], hiddenRemote: 0, flat: false },
        error: String(error).slice(0, 300),
      };
    }
  });
  return views;
}
