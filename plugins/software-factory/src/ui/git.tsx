// Branches and checkouts: every repository of a project with its branch tree
// (rooted at the default branch) and every working copy on it — the user's
// main checkout, linked worktrees and AIRD clones — marked on the branch it
// stands on, with uncommitted changes, unpushed clone commits and the bb
// threads working there.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useBbNavigate } from "@get-bb/plugin-sdk/app";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { GitBranch, GitCheckout, GitOverview, GitRepo } from "../contract";
import { errorText, isRunningThread, relativeTime, shortPath, TONE_COLORS, useFactoryRpc, useOverview, type Tone } from "./data";
import { Chip, Dot, EmptyState, ErrorText, Pill, Segmented, Select, Stat, TextInput } from "./kit";

const ROOT = "\u0000root";
const COPIES_SHOWN = 8;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

function useGitOverview(projectId: string | null, remotes: boolean, bases: Record<string, string>) {
  const rpc = useFactoryRpc();
  const [data, setData] = useState<GitOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  const basesKey = JSON.stringify(bases);
  const load = useCallback(() => {
    if (!projectId) return;
    const id = ++seq.current;
    setLoading(true);
    rpc.call("git_overview", { projectId, remotes, bases: JSON.parse(basesKey) as Record<string, string> }).then(
      (value) => {
        if (id !== seq.current) return;
        setData(value);
        setError(null);
        setLoading(false);
      },
      (cause) => {
        if (id !== seq.current) return;
        setError(errorText(cause));
        setLoading(false);
      },
    );
  }, [rpc, projectId, remotes, basesKey]);
  useEffect(() => {
    setData((current) => (current && current.projectId === projectId ? current : null));
    load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 30_000);
    return () => clearInterval(timer);
  }, [load, projectId]);
  return { data, error, loading, reload: load };
}

// ------------------------------------------------------------ derived model

const baseName = (path: string) => path.split("/").filter(Boolean).at(-1) ?? path;

function onBase(checkout: GitCheckout, repo: GitRepo): boolean {
  const base = repo.tree.base;
  if (!base) return false;
  const local = base.replace(/^origin\//u, "");
  return checkout.branch === local || checkout.branch === base;
}

function isActive(repo: GitRepo): boolean {
  return repo.checkouts.some(
    (checkout) =>
      !checkout.missing &&
      (checkout.running > 0 || (checkout.dirty ?? 0) > 0 || checkout.kind !== "main" || !onBase(checkout, repo) || checkout.rebasing !== null),
  );
}

function runningOf(repo: GitRepo): number {
  return new Set(repo.checkouts.flatMap((checkout) => checkout.threads.filter((thread) => isRunningThread(thread.status)).map((thread) => thread.id))).size;
}

interface TreeNode {
  key: string;
  branch: GitBranch | null;
  /** A branch only a clone has, or a detached HEAD: not a ref of the repository. */
  label: string;
  note: string | null;
  checkouts: GitCheckout[];
}

interface RepoTree {
  root: TreeNode;
  children: Map<string, TreeNode[]>;
  merged: TreeNode[];
  remoteOnly: number;
}

function buildTree(repo: GitRepo): RepoTree {
  const { tree } = repo;
  const root: TreeNode = { key: ROOT, branch: null, label: tree.base ?? "без базовой ветки", note: null, checkouts: [] };
  const nodes = new Map<string, TreeNode>();
  for (const branch of tree.branches) nodes.set(branch.name, { key: branch.name, branch, label: branch.name, note: null, checkouts: [] });
  const bySha = new Map<string, TreeNode>();
  for (const node of nodes.values()) if (node.branch && !bySha.has(node.branch.sha)) bySha.set(node.branch.sha, node);
  const virtual = new Map<string, TreeNode>();
  for (const checkout of repo.checkouts) {
    if (checkout.missing) continue;
    if (onBase(checkout, repo) || (checkout.detached && checkout.sha && checkout.sha === tree.baseSha)) {
      root.checkouts.push(checkout);
      continue;
    }
    if (checkout.branch && nodes.has(checkout.branch)) {
      nodes.get(checkout.branch)!.checkouts.push(checkout);
      continue;
    }
    if (checkout.detached && checkout.sha && bySha.has(checkout.sha)) {
      bySha.get(checkout.sha)!.checkouts.push(checkout);
      continue;
    }
    const key = checkout.branch ? `branch:${checkout.branch}` : `detached:${checkout.sha ?? checkout.path}`;
    const node = virtual.get(key) ?? {
      key,
      branch: null,
      label: checkout.branch ?? `detached @${(checkout.sha ?? "").slice(0, 8)}`,
      note: checkout.branch ? (checkout.kind === "clone" ? "только в клоне" : "нет в репозитории") : "HEAD не на ветке",
      checkouts: [],
    };
    node.checkouts.push(checkout);
    virtual.set(key, node);
  }
  const children = new Map<string, TreeNode[]>();
  const merged: TreeNode[] = [];
  const push = (parent: string, node: TreeNode) => children.set(parent, [...(children.get(parent) ?? []), node]);
  for (const node of nodes.values()) {
    const branch = node.branch!;
    if (branch.merged && node.checkouts.length === 0) {
      merged.push(node);
      continue;
    }
    push(branch.parent && nodes.has(branch.parent) ? branch.parent : ROOT, node);
  }
  for (const node of virtual.values()) push(ROOT, node);
  // Working copies first, then the freshest.
  const weight = (node: TreeNode) => (node.checkouts.some((checkout) => checkout.running > 0) ? 2 : node.checkouts.length > 0 ? 1 : 0);
  for (const list of children.values()) {
    list.sort((a, b) => weight(b) - weight(a) || (b.branch?.date ?? "").localeCompare(a.branch?.date ?? "") || a.label.localeCompare(b.label));
  }
  return { root, children, merged, remoteOnly: tree.hiddenRemote };
}

function checkoutLabel(checkout: GitCheckout): { label: string; tone: Tone; icon: string; title: string } {
  const where = shortPath(checkout.path);
  if (checkout.kind === "main") return { label: "основной checkout", tone: "accent", icon: "FolderGit", title: where };
  if (checkout.aird) {
    const role = checkout.aird.role === "acceptance" ? "приёмка AIRD" : "AIRD";
    return { label: `${role} · ${checkout.aird.slug}`, tone: "info", icon: "Bot", title: `${checkout.aird.title}\n${where}` };
  }
  if (checkout.kind === "worktree") return { label: `worktree · ${baseName(checkout.path)}`, tone: "info", icon: "GitBranch", title: where };
  return { label: `клон · ${baseName(checkout.path)}`, tone: "neutral", icon: "Copy", title: where };
}

// ------------------------------------------------------------ view

export function GitView({
  initialProjectId,
  onBack,
  onOpenAird,
  onProject,
}: {
  initialProjectId: string | null;
  onBack: () => void;
  onOpenAird: (id: string) => void;
  onProject: (projectId: string) => void;
}) {
  const { data: overview } = useOverview();
  const projects = (overview?.projects ?? []).filter((project) => project.local);
  const stored = readJson<string | null>("sf.git.project", null);
  const projectId =
    [initialProjectId, stored, readJson<string | null>("sf.project", null)].find((id) => id && projects.some((project) => project.id === id)) ??
    projects[0]?.id ??
    null;
  useEffect(() => {
    if (projectId) writeJson("sf.git.project", projectId);
  }, [projectId]);

  const [remotes, setRemotes] = useState<boolean>(() => readJson("sf.git.remotes", false));
  const [scope, setScope] = useState<"active" | "all">(() => readJson("sf.git.scope", "active"));
  const [bases, setBases] = useState<Record<string, string>>(() => readJson("sf.git.bases", {}));
  const [query, setQuery] = useState("");
  useEffect(() => writeJson("sf.git.remotes", remotes), [remotes]);
  useEffect(() => writeJson("sf.git.scope", scope), [scope]);
  useEffect(() => writeJson("sf.git.bases", bases), [bases]);

  const { data, error, loading, reload } = useGitOverview(projectId, remotes, bases);
  const repos = useMemo(() => {
    const list = (data?.repos ?? []).slice();
    list.sort((a, b) => runningOf(b) - runningOf(a) || Number(isActive(b)) - Number(isActive(a)) || a.rel.localeCompare(b.rel));
    return list;
  }, [data]);
  const needle = query.trim().toLowerCase();
  const visible = repos.filter((repo) => {
    if (needle) {
      const hay = [repo.rel, ...repo.tree.branches.map((branch) => branch.name), ...repo.checkouts.flatMap((checkout) => [checkout.path, checkout.branch ?? "", checkout.aird?.slug ?? ""])]
        .join("\n")
        .toLowerCase();
      return hay.includes(needle);
    }
    return scope === "all" || isActive(repo);
  });

  const stats = useMemo(() => {
    const live = repos.flatMap((repo) => repo.checkouts.filter((checkout) => !checkout.missing).map((checkout) => ({ repo, checkout })));
    const threads = new Set(live.flatMap(({ checkout }) => checkout.threads.filter((thread) => isRunningThread(thread.status)).map((thread) => thread.id)));
    return {
      active: repos.filter(isActive).length,
      copies: live.length,
      offBase: live.filter(({ repo, checkout }) => !onBase(checkout, repo)).length,
      dirty: live.filter(({ checkout }) => (checkout.dirty ?? 0) > 0).length,
      running: threads.size,
      unpushed: live.filter(({ checkout }) => checkout.kind === "clone" && (checkout.unsynced?.ahead ?? 0) > 0).length,
    };
  }, [repos]);

  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => readJson("sf.git.expanded", {}));
  useEffect(() => writeJson("sf.git.expanded", expanded), [expanded]);
  const isOpen = (repo: GitRepo) => expanded[repo.path] ?? (isActive(repo) || repos.length <= 3);

  return (
    <div className="h-full min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-7xl space-y-4 px-4 py-4 md:px-6 md:py-5">
        <button type="button" onClick={onBack} className="inline-flex cursor-pointer items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <Icon name="ArrowLeft" className="size-4" />
          Все AIRD
        </button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold">Ветки и чекауты</h2>
            <p className="text-sm text-muted-foreground">
              Дерево веток каждого репозитория от базовой ветки и все рабочие копии на нём: основной checkout, git worktree и клоны AIRD. Только чтение — Factory
              здесь ничего не переключает.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {data ? (
              <span className="text-xs text-muted-foreground" title={`git читался ${data.tookMs} мс`}>
                {relativeTime(data.generatedAt)}
              </span>
            ) : null}
            <Button variant="ghost" size="icon" aria-label="Обновить" onClick={reload} disabled={loading}>
              <Icon name="ArrowReloadHorizontal" className={cn("size-4", loading && "animate-spin")} />
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={projectId ?? ""}
            onChange={(event) => onProject(event.target.value)}
            className="w-auto min-w-48"
            aria-label="Проект"
          >
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </Select>
          <div className="relative min-w-56 flex-1 md:max-w-sm">
            <Icon name="Search" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <TextInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Репозиторий, ветка, путь…" className="pl-8" />
          </div>
          <Segmented
            value={scope}
            onChange={setScope}
            items={[
              { value: "active", label: `Где идёт работа · ${stats.active}` },
              { value: "all", label: `Все · ${repos.length}` },
            ]}
          />
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
            <input type="checkbox" checked={remotes} onChange={(event) => setRemotes(event.target.checked)} className="size-3.5 cursor-pointer" />
            ветки только на origin
          </label>
        </div>

        <ErrorText>{error ?? data?.error ?? null}</ErrorText>

        {data ? (
          <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
            <Stat label="Рабочих копий" value={stats.copies} sub={`в ${repos.length} репозиториях`} />
            <Stat label="Не на базе" value={stats.offBase} tone={stats.offBase ? "info" : undefined} sub="checkout на другой ветке" />
            <Stat label="С изменениями" value={stats.dirty} tone={stats.dirty ? "warn" : undefined} sub="незакоммиченное" />
            <Stat label="Агенты работают" value={stats.running} tone={stats.running ? "good" : undefined} sub="треды bb в копиях" />
            <Stat label="Не отправлено" value={stats.unpushed} tone={stats.unpushed ? "warn" : undefined} sub="клоны впереди репо" />
          </div>
        ) : null}

        {!projectId ? (
          <EmptyState icon="FolderGit">Нет локальных проектов bb.</EmptyState>
        ) : data === null ? (
          <EmptyState icon="Loading">{loading ? "Читаю git во всех репозиториях проекта…" : "Нет данных"}</EmptyState>
        ) : visible.length === 0 ? (
          <EmptyState icon="GitBranch">
            {needle ? "Ничего не нашлось." : scope === "active" ? "Все checkout'ы на базовых ветках, без изменений и агентов." : "В папках проекта нет git-репозиториев."}
          </EmptyState>
        ) : (
          <div className="space-y-3">
            {visible.map((repo) => (
              <RepoCard
                key={repo.path}
                repo={repo}
                open={needle ? true : isOpen(repo)}
                onToggle={() => setExpanded((current) => ({ ...current, [repo.path]: !isOpen(repo) }))}
                onOpenAird={onOpenAird}
                base={bases[repo.path] ?? null}
                onBase={(name) =>
                  setBases((current) => {
                    const next = { ...current };
                    if (name) next[repo.path] = name;
                    else delete next[repo.path];
                    return next;
                  })
                }
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function RepoCard({
  repo,
  open,
  onToggle,
  onOpenAird,
  base,
  onBase,
}: {
  repo: GitRepo;
  open: boolean;
  onToggle: () => void;
  onOpenAird: (id: string) => void;
  base: string | null;
  onBase: (name: string | null) => void;
}) {
  const main = repo.checkouts.find((checkout) => checkout.kind === "main") ?? null;
  const live = useMemo(() => {
    const rank = (checkout: GitCheckout) =>
      checkout.kind === "main" ? 4 : checkout.running > 0 ? 3 : (checkout.dirty ?? 0) > 0 || (checkout.unsynced?.ahead ?? 0) > 0 || checkout.rebasing ? 2 : checkout.aird ? 1 : 0;
    return repo.checkouts
      .filter((checkout) => !checkout.missing)
      .sort((a, b) => rank(b) - rank(a) || (b.date ?? "").localeCompare(a.date ?? "") || a.path.localeCompare(b.path));
  }, [repo]);
  const [allCopies, setAllCopies] = useState(false);
  const shown = allCopies ? live : live.slice(0, COPIES_SHOWN);
  const gone = repo.checkouts.filter((checkout) => checkout.missing);
  const running = runningOf(repo);
  const openBranches = repo.tree.branches.filter((branch) => !branch.merged).length;
  const tree = useMemo(() => buildTree(repo), [repo]);
  const baseOptions = useMemo(
    () => [...new Set([repo.tree.base, ...repo.tree.branches.filter((branch) => !branch.remote).map((branch) => branch.name)].filter((name): name is string => Boolean(name)))].sort(),
    [repo],
  );

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5 text-left hover:bg-state-hover">
        <Icon name="ChevronRight" className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
        <Icon name="FolderGit" fallback="Folder" className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 truncate font-mono text-sm font-medium" title={repo.path}>
          {repo.rel}
        </span>
        {main ? <HeadPill checkout={main} repo={repo} /> : null}
        {main && (main.dirty ?? 0) > 0 ? (
          <Pill tone="warn" title="Изменённые и неотслеживаемые файлы в основном checkout">
            ±{main.dirty}
          </Pill>
        ) : null}
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          {running > 0 ? (
            <Pill tone="good">
              <Dot tone="good" pulse />
              {running} {plural(running, "агент", "агента", "агентов")}
            </Pill>
          ) : null}
          {live.length > 1 ? <Chip>{live.length} рабочих копий</Chip> : null}
          <Chip title="Ветки, которых нет в базовой">{openBranches} открытых веток</Chip>
        </span>
      </button>
      {open ? (
        <div className="space-y-4 border-t border-border px-3 py-3">
          {repo.error ? <ErrorText>{repo.error}</ErrorText> : null}
          <div>
            <SectionTitle>Где стоят рабочие копии</SectionTitle>
            <div className="divide-y divide-border rounded-md border border-border">
              {shown.map((checkout) => (
                <CheckoutRow key={checkout.path} checkout={checkout} repo={repo} onOpenAird={onOpenAird} />
              ))}
            </div>
            {live.length > COPIES_SHOWN ? (
              <button type="button" onClick={() => setAllCopies((value) => !value)} className="mt-1.5 cursor-pointer text-xs text-muted-foreground hover:text-foreground">
                {allCopies ? "Свернуть" : `Ещё ${live.length - COPIES_SHOWN} — без агентов и изменений, по давности`}
              </button>
            ) : null}
            {gone.length ? (
              <details className="mt-2 text-xs text-muted-foreground">
                <summary className="cursor-pointer select-none">
                  {gone.length} {plural(gone.length, "worktree", "worktree", "worktree")} без папки — git их помнит, папок уже нет (<code>git worktree prune</code>)
                </summary>
                <ul className="mt-1 space-y-0.5 pl-4">
                  {gone.map((checkout) => (
                    <li key={checkout.path} className="truncate font-mono" title={checkout.path}>
                      {checkout.branch ?? `detached @${(checkout.sha ?? "").slice(0, 8)}`} — {shortPath(checkout.path)}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <SectionTitle className="mb-0">Дерево веток</SectionTitle>
              <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                база
                <Select value={base ?? ""} onChange={(event) => onBase(event.target.value || null)} className="h-7 w-auto py-0 font-mono text-xs">
                  <option value="">авто{repo.tree.base && !base ? ` · ${repo.tree.base}` : ""}</option>
                  {baseOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </Select>
              </label>
            </div>
            {repo.tree.flat ? <p className="mb-1 text-xs text-muted-foreground">История слишком большая — ветки показаны без вложенности.</p> : null}
            <BranchTreeView tree={tree} repo={repo} onOpenAird={onOpenAird} />
          </div>
        </div>
      ) : null}
    </section>
  );
}

function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground", className)}>{children}</div>;
}

function HeadPill({ checkout, repo }: { checkout: GitCheckout; repo: GitRepo }) {
  if (checkout.missing) return <Pill tone="bad">папки нет</Pill>;
  if (checkout.rebasing) return <Pill tone="bad" title="Операция не завершена">{checkout.rebasing} · {checkout.branch ?? checkout.sha?.slice(0, 8)}</Pill>;
  if (checkout.detached || !checkout.branch) return <Pill tone="warn" title="HEAD не на ветке">detached @{(checkout.sha ?? "").slice(0, 8)}</Pill>;
  const base = onBase(checkout, repo);
  return (
    <Pill tone={base ? "good" : "info"} title={base ? "Основной checkout на базовой ветке" : "Основной checkout не на базовой ветке"}>
      <Icon name="GitBranch" className="size-3" />
      <span className="font-mono">{checkout.branch}</span>
    </Pill>
  );
}

function CheckoutRow({ checkout, repo, onOpenAird }: { checkout: GitCheckout; repo: GitRepo; onOpenAird: (id: string) => void }) {
  const navigate = useBbNavigate();
  const label = checkoutLabel(checkout);
  const runningThreads = checkout.threads.filter((thread) => isRunningThread(thread.status));
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2.5 py-2 text-sm">
      <span className="inline-flex min-w-0 items-center gap-1.5" title={label.title}>
        <Icon name={label.icon} fallback="Folder" className="size-3.5 shrink-0" style={{ color: TONE_COLORS[label.tone] }} />
        <span className="truncate text-xs font-medium">{label.label}</span>
      </span>
      <HeadPill checkout={checkout} repo={repo} />
      <CheckoutBadges checkout={checkout} />
      {checkout.aird ? (
        <button type="button" onClick={() => onOpenAird(checkout.aird!.id)} className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground hover:text-foreground" title={checkout.aird.title}>
          <span className="max-w-56 truncate">{checkout.aird.title}</span>
          <Icon name="ArrowRight" className="size-3" />
        </button>
      ) : null}
      {runningThreads.length ? (
        <button
          type="button"
          onClick={() => navigate.toThread(runningThreads[0]!.id, { split: true })}
          className="inline-flex cursor-pointer items-center gap-1.5 text-xs hover:underline"
          style={{ color: TONE_COLORS.good }}
          title={runningThreads.map((thread) => thread.title ?? thread.id).join("\n")}
        >
          <Dot tone="good" pulse />
          {runningThreads.length === 1 ? (runningThreads[0]!.title ?? "агент работает") : `${runningThreads.length} ${plural(runningThreads.length, "агент", "агента", "агентов")} работают`}
        </button>
      ) : null}
      <span className="ml-auto flex min-w-[7rem] flex-1 items-center justify-end gap-2 text-xs text-muted-foreground">
        <span className="hidden min-w-0 max-w-[26rem] truncate lg:inline" title={checkout.subject ?? ""}>
          {checkout.subject}
        </span>
        <span className="whitespace-nowrap">{relativeTime(checkout.date)}</span>
      </span>
      <div className="w-full truncate pl-5 font-mono text-[11px] text-muted-foreground" title={checkout.path}>
        {shortPath(checkout.path)}
      </div>
    </div>
  );
}

function CheckoutBadges({ checkout }: { checkout: GitCheckout }) {
  const items: ReactNode[] = [];
  if ((checkout.dirty ?? 0) > 0) items.push(<Pill key="dirty" tone="warn" title="Изменённые и неотслеживаемые файлы">±{checkout.dirty}</Pill>);
  if (checkout.kind === "clone" && checkout.unsynced) {
    const { ahead, behind, missing } = checkout.unsynced;
    if (missing) items.push(<Pill key="only" tone="warn" title="Ветки нет в основном репозитории: Factory её ещё не отправила">только в клоне</Pill>);
    else if (ahead > 0) items.push(<Pill key="ahead" tone="warn" title="Коммиты клона, которых нет в ветке основного репозитория">не отправлено +{ahead}</Pill>);
    if (!missing && behind > 0) items.push(<Pill key="behind" tone="neutral" title="В ветке основного репозитория есть коммиты, которых нет в клоне">репо впереди на {behind}</Pill>);
  } else if (checkout.upstream && (checkout.ahead || checkout.behind)) {
    items.push(
      <Chip key="up" title={`Относительно ${checkout.upstream}`}>
        {checkout.ahead ? `↑${checkout.ahead}` : ""}
        {checkout.ahead && checkout.behind ? " " : ""}
        {checkout.behind ? `↓${checkout.behind}` : ""} {checkout.upstream}
      </Chip>,
    );
  }
  return items.length ? <>{items}</> : null;
}

// ------------------------------------------------------------ tree

function BranchTreeView({ tree, repo, onOpenAird }: { tree: RepoTree; repo: GitRepo; onOpenAird: (id: string) => void }) {
  const [showMerged, setShowMerged] = useState(false);
  const top = tree.children.get(ROOT) ?? [];
  return (
    <div className="rounded-md border border-border px-2.5 py-2">
      <NodeRow node={tree.root} repo={repo} onOpenAird={onOpenAird} isRoot />
      <Children nodes={top} tree={tree} repo={repo} onOpenAird={onOpenAird} />
      {tree.merged.length ? (
        <div className="ml-[7px] border-l border-dashed border-border pl-4 pt-1">
          <button type="button" onClick={() => setShowMerged((value) => !value)} className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <Icon name="ChevronRight" className={cn("size-3 transition-transform", showMerged && "rotate-90")} />
            {tree.merged.length} {plural(tree.merged.length, "ветка влита", "ветки влиты", "веток влиты")} в {repo.tree.base ?? "базу"}, рабочих копий на них нет
          </button>
          {showMerged ? (
            <div className="mt-1 space-y-0.5">
              {tree.merged.map((node) => (
                <NodeRow key={node.key} node={node} repo={repo} onOpenAird={onOpenAird} dim />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      {tree.remoteOnly > 0 ? (
        <p className="mt-1.5 pl-4 text-[11px] text-muted-foreground">
          + {tree.remoteOnly} {plural(tree.remoteOnly, "ветка", "ветки", "веток")} только на origin — включи «ветки только на origin».
        </p>
      ) : null}
    </div>
  );
}

function Children({ nodes, tree, repo, onOpenAird }: { nodes: TreeNode[]; tree: RepoTree; repo: GitRepo; onOpenAird: (id: string) => void }) {
  if (!nodes.length) return null;
  return (
    <div className="ml-[7px] border-l border-border">
      {nodes.map((node) => (
        <div key={node.key} className="relative pl-4">
          <span aria-hidden className="absolute left-0 top-[13px] w-3 border-t border-border" />
          <NodeRow node={node} repo={repo} onOpenAird={onOpenAird} />
          <Children nodes={tree.children.get(node.key) ?? []} tree={tree} repo={repo} onOpenAird={onOpenAird} />
        </div>
      ))}
    </div>
  );
}

function NodeRow({ node, repo, onOpenAird, isRoot = false, dim = false }: { node: TreeNode; repo: GitRepo; onOpenAird: (id: string) => void; isRoot?: boolean; dim?: boolean }) {
  const branch = node.branch;
  const running = node.checkouts.some((checkout) => checkout.running > 0);
  const tone: Tone = isRoot ? "good" : running ? "good" : node.checkouts.length ? "info" : branch?.merged ? "neutral" : node.note ? "warn" : "neutral";
  const date = isRoot ? repo.tree.baseDate : branch?.date ?? node.checkouts[0]?.date ?? null;
  const subject = isRoot ? repo.tree.baseSubject : branch?.subject ?? node.checkouts[0]?.subject ?? null;
  const sha = isRoot ? repo.tree.baseSha?.slice(0, 8) : branch?.short ?? node.checkouts[0]?.sha?.slice(0, 8);
  const track = branch?.track === "gone" ? "удалена на origin" : branch?.track ? branch.track.replace(/ahead (\d+)/u, "↑$1").replace(/behind (\d+)/u, "↓$1").replace(", ", " ") : null;
  return (
    <div className={cn("flex min-h-[26px] flex-wrap items-center gap-x-2 gap-y-0.5 py-0.5 text-xs", dim && "opacity-60")}>
      <span className="relative inline-flex size-3.5 shrink-0 items-center justify-center">
        <span className="size-2.5 rounded-full border-2" style={{ borderColor: TONE_COLORS[tone], backgroundColor: node.checkouts.length || isRoot ? TONE_COLORS[tone] : "transparent" }} />
      </span>
      <span className={cn("font-mono text-[13px]", (isRoot || node.checkouts.length > 0) && "font-semibold", branch?.remote && "italic")} title={branch?.upstream ? `upstream: ${branch.upstream}` : undefined}>
        {node.label}
      </span>
      {isRoot ? <Chip>база</Chip> : null}
      {node.note ? <Pill tone="warn">{node.note}</Pill> : null}
      {branch ? <Counts branch={branch} base={repo.tree.base} /> : null}
      {track ? <Chip title={`Относительно ${branch?.upstream ?? "upstream"}`}>{track}</Chip> : null}
      {branch?.remote ? <Chip>только origin</Chip> : null}
      {node.checkouts.map((checkout) => (
        <Marker key={checkout.path} checkout={checkout} onOpenAird={onOpenAird} />
      ))}
      <span className="ml-auto flex min-w-[9rem] flex-1 items-center justify-end gap-2 text-muted-foreground">
        <span className="hidden min-w-0 max-w-[26rem] truncate md:inline" title={subject ?? ""}>
          {subject}
        </span>
        {sha ? <span className="font-mono text-[11px]">{sha}</span> : null}
        <span className="whitespace-nowrap">{relativeTime(date)}</span>
      </span>
    </div>
  );
}

function Counts({ branch, base }: { branch: GitBranch; base: string | null }) {
  if (branch.merged) return <Chip title={`Все коммиты ветки уже в ${base ?? "базе"}`}>влита</Chip>;
  const parts: string[] = [];
  if (branch.aheadOfParent !== null && branch.parent) parts.push(`+${branch.aheadOfParent} к ${branch.parent}`);
  else if (branch.ahead !== null) parts.push(`+${branch.ahead}`);
  if (branch.behind) parts.push(`−${branch.behind}`);
  if (!parts.length) return null;
  return (
    <span className="font-mono text-[11px] text-muted-foreground" title={`Коммитов впереди ${base ?? "базы"}: ${branch.ahead ?? "?"}, позади: ${branch.behind ?? "?"}`}>
      {parts.join(" ")}
    </span>
  );
}

function Marker({ checkout, onOpenAird }: { checkout: GitCheckout; onOpenAird: (id: string) => void }) {
  const navigate = useBbNavigate();
  const label = checkoutLabel(checkout);
  const running = checkout.threads.filter((thread) => isRunningThread(thread.status));
  const extra: string[] = [];
  if ((checkout.dirty ?? 0) > 0) extra.push(`±${checkout.dirty}`);
  if (checkout.kind === "clone" && checkout.unsynced?.ahead) extra.push(`+${checkout.unsynced.ahead} не отпр.`);
  if (checkout.detached) extra.push("detached");
  if (checkout.rebasing) extra.push(checkout.rebasing);
  const color = TONE_COLORS[running.length ? "good" : label.tone];
  const title = [label.title, ...running.map((thread) => `▶ ${thread.title ?? thread.id}`)].join("\n");
  const click = running.length ? () => navigate.toThread(running[0]!.id, { split: true }) : checkout.aird ? () => onOpenAird(checkout.aird!.id) : undefined;
  return (
    <button
      type="button"
      onClick={click}
      disabled={!click}
      title={title}
      className={cn("inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium leading-4", click ? "cursor-pointer hover:brightness-110" : "cursor-default")}
      style={{ color, backgroundColor: `${color}1f`, boxShadow: `inset 0 0 0 1px ${color}40` }}
    >
      {running.length ? <Dot tone="good" pulse /> : <Icon name={label.icon} fallback="Folder" className="size-3" />}
      <span className="truncate">{label.label}</span>
      {extra.length ? <span className="opacity-80">· {extra.join(" · ")}</span> : null}
    </button>
  );
}

function plural(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
  return many;
}
