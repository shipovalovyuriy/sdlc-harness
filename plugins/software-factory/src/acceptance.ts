// Blind acceptance executes outside the implementer's checkout and returns
// only scenario verdicts. Full process logs remain available to the user.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { BbPluginApi } from "@get-bb/plugin-sdk";

export interface ScenarioResult {
  id: string;
  status: "passed" | "failed" | "skipped";
  expected: string | null;
  actual: string | null;
  note?: string | null;
  phase?: "preparation" | "assertion";
}

export interface SuiteRun {
  exitCode: number | null;
  results: ScenarioResult[];
  log: string;
  error: string | null;
}

interface Scenario { id: string; dodIds: string[]; then: string | null }

/** A shared DoD belongs to the earliest wave that owns it. Future rows are not gates yet. */
export function selectScenarioScope<T extends Scenario>(
  scenarios: T[], workorders: { wave: string; dodIds: string[] }[], wave: string | null,
): { current: T[]; previous: T[]; required: T[] } {
  const rank = (value: string) => /^W\d+$/u.test(value) ? Number(value.slice(1)) : NaN;
  const active = rank(wave ?? "");
  if (!Number.isFinite(active) || !workorders.some((wo) => rank(wo.wave) === active)) {
    throw new Error("Для приёмки нужна active_wave с воркордерами в STATE.md");
  }
  const firstWave = new Map<string, number>();
  for (const wo of workorders) {
    const n = rank(wo.wave);
    if (!Number.isFinite(n)) continue;
    for (const id of wo.dodIds) firstWave.set(id, Math.min(firstWave.get(id) ?? Infinity, n));
  }
  const current: T[] = [], previous: T[] = [];
  for (const scenario of scenarios) {
    const n = Math.min(...scenario.dodIds.map((id) => firstWave.get(id) ?? Infinity));
    if (!Number.isFinite(n)) throw new Error(`${scenario.id}: сценарий не связан с DoD ни одной волны`);
    if (n === active) current.push(scenario);
    else if (n < active) previous.push(scenario);
  }
  return { current, previous, required: [...previous, ...current] };
}

export function suiteDir(acceptanceFolder: string, slug: string): string {
  return join(acceptanceFolder, "acceptance", slug);
}

export function hasSuite(acceptanceFolder: string, slug: string): boolean {
  return existsSync(join(suiteDir(acceptanceFolder, slug), "run.sh"));
}

const MAX_LOG = 300_000;
const TERMINAL_ID_ALPHABET = "23456789abcdefghijkmnpqrstuvwxyz";
const CANCELLED = "Прогон отменён";
const TIMED_OUT = "Превышен таймаут прогона";
export const G14_KEY = "ARK_GLM_API_KEY";

export function usesG14ProjectEnvironment(projectId: string, slug: string, wave: string): boolean {
  return projectId === "proj_2xg9z79dsx" && slug === "provayding-v-llm-proxy-w2" && wave === "W2";
}

function suiteError(error: string): SuiteRun {
  return { exitCode: null, results: [], log: "", error };
}

function clip(value: unknown, max = 600): string | null {
  if (value === null || value === undefined) return null;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function readResults(dir: string, redact: (text: string) => string): ScenarioResult[] {
  const path = join(dir, "results.json");
  const raw = readFileSync(path, "utf8");
  const safe = redact(raw);
  // Discard generated results that echoed the credential. The report uses the filtered copy.
  if (safe !== raw) rmSync(path);
  const parsed: unknown = JSON.parse(safe);
  if (!Array.isArray(parsed) || parsed.some((r) => !r || typeof r.id !== "string" || !/^AS-\d+$/u.test(r.id))) {
    throw new Error("results.json должен быть массивом результатов с ID AS-NN");
  }
  return parsed.map((item) => ({
    id: item.id,
    status: item.status === "passed" ? "passed" : item.status === "failed" ? "failed" : "skipped",
    phase: item.phase === "preparation" ? "preparation" : item.phase === "assertion" ? "assertion" : undefined,
    expected: clip(item.expected), actual: clip(item.actual ?? item.message), note: clip(item.note),
  }));
}

/**
 * Runs the suite whose folder the test author registered (`dir` holds run.sh)
 * against `targetDir`. Nothing here derives a path: the caller passes the
 * registered suite and the checkout to judge.
 */
export async function runSuite(
  dir: string, targetDir: string, timeoutMs: number, signal?: AbortSignal,
  options?: SuiteEnvironment,
): Promise<SuiteRun> {
  if (!existsSync(join(dir, "run.sh"))) return suiteError(`Набор не найден: нет ${join(dir, "run.sh")}`);
  if (!existsSync(targetDir)) return suiteError(`Проверяемая рабочая копия не найдена: ${targetDir}`);
  if (signal?.aborted) return suiteError(CANCELLED);
  const deadline = Date.now() + timeoutMs;
  const resultsPath = join(dir, "results.json");
  rmSync(resultsPath, { force: true });
  if (existsSync(join(dir, "preflight.sh"))) {
    const preflight = await runAcceptanceScript(dir, targetDir, "preflight.sh", Math.min(60_000, timeoutMs), signal, options);
    if (preflight.exitCode !== 0 || preflight.error) {
      return { ...preflight, error: `Подготовка preflight.sh: ${preflight.error ?? `код выхода ${preflight.exitCode}`}` };
    }
    rmSync(resultsPath, { force: true });
  }
  return runAcceptanceScript(dir, targetDir, "run.sh", deadline - Date.now(), signal, options);
}

type SuiteEnvironment = { env: NodeJS.ProcessEnv; secret: string };

function runAcceptanceScript(
  dir: string, targetDir: string, script: "run.sh" | "preflight.sh", timeoutMs: number,
  signal?: AbortSignal, options?: SuiteEnvironment,
): Promise<SuiteRun> {
  if (signal?.aborted) return Promise.resolve(suiteError(CANCELLED));
  if (timeoutMs <= 0) return Promise.resolve(suiteError(TIMED_OUT));
  const secret = options?.secret;
  const jsonSecret = secret ? JSON.stringify(secret).slice(1, -1) : "";
  const redact = (text: string) => secret
    ? text.replaceAll(jsonSecret, "[REDACTED]").replaceAll(secret, "[REDACTED]") : text;
  const logLimit = MAX_LOG + jsonSecret.length;
  return new Promise((resolve) => {
    let log = "", error: string | null = null;
    const child = spawn("bash", [script, targetDir], {
      cwd: dir, detached: process.platform !== "win32",
      env: { ...(options?.env ?? process.env), AIRD_ACCEPTANCE_TARGET: targetDir, ...(script === "run.sh" ? { AIRD_ACCEPTANCE_RESULTS: join(dir, "results.json") } : {}), CI: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stop = (reason: string) => {
      error = reason;
      try {
        if (process.platform !== "win32" && child.pid) process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch { /* The process may have exited just before cancellation. */ }
    };
    const abort = () => stop(CANCELLED);
    const timer = setTimeout(() => stop(TIMED_OUT), timeoutMs);
    signal?.addEventListener("abort", abort, { once: true });
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    const append = (chunk: string) => { log = (log + chunk).slice(0, logLimit); };
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    child.on("error", () => { error = `Не удалось запустить ${script}`; });
    child.on("close", (code, killedBy) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (killedBy) error ??= "Процесс прогона завершён сигналом";
      let results: ScenarioResult[] = [];
      if (script === "run.sh") {
        try { results = readResults(dir, redact); }
        catch { error ??= "run.sh не записал корректный results.json — нет доказательств"; }
      }
      resolve({ exitCode: code, results, log: redact(log).slice(0, MAX_LOG), error });
    });
  });
}

type SuiteTerminals = Pick<BbPluginApi["sdk"]["terminals"], "create" | "get" | "close">;

/** The PTY carries no suite output. Only the host-filtered report comes back over the local filesystem. */
export async function runG14InProject(
  terminals: SuiteTerminals, environmentId: string, launcher: string,
  dir: string, targetDir: string, timeoutMs: number, signal: AbortSignal,
): Promise<SuiteRun> {
  if (signal.aborted) return suiteError(CANCELLED);
  const exchange = mkdtempSync(join(tmpdir(), "sf-g14-"));
  const terminalId = "term_" + Array.from(randomBytes(10),
    (byte) => TERMINAL_ID_ALPHABET[byte % TERMINAL_ID_ALPHABET.length]).join("");
  const deadline = Date.now() + timeoutMs;
  // Give the on-host timeout time to stop the process group and write its report.
  const wait = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs + 5_000)]);
  let exited = false;
  try {
    writeFileSync(join(exchange, "request.json"), JSON.stringify({ dir, targetDir, deadline }), { mode: 0o600 });
    let terminal = await terminals.create({
      id: terminalId, scope: { kind: "environment", environmentId }, cols: 80, rows: 24,
      title: "Factory G-14", start: { mode: "argv", argv: ["node", launcher, "--g14", exchange] },
    });
    while (terminal.status === "running" || terminal.status === "starting") {
      await delay(500, undefined, { signal: wait });
      terminal = await terminals.get({ terminalId, signal: wait });
    }
    exited = terminal.status === "exited";
    if (signal.aborted) return suiteError(CANCELLED);
    if (terminal.closeReason === "process-exit" && terminal.exitCode === 0) {
      return JSON.parse(readFileSync(join(exchange, "report.json"), "utf8")) as SuiteRun;
    }
    return suiteError("Среда BB завершила запуск G-14 без отчёта Factory");
  } catch {
    return suiteError(signal.aborted ? CANCELLED : wait.aborted ? TIMED_OUT : "Не удалось выполнить G-14 в среде проекта BB");
  } finally {
    if (!exited) {
      // The host can see cancellation even if its BB daemon disconnected.
      rmSync(join(exchange, "request.json"), { force: true });
      await terminals.close({ terminalId, mode: "force" }).catch(() => undefined);
    }
    rmSync(exchange, { recursive: true, force: true });
  }
}

async function runG14OnHost(exchange: string): Promise<void> {
  const request = join(exchange, "request.json");
  const { dir, targetDir, deadline } = JSON.parse(readFileSync(request, "utf8"));
  const secret = process.env[G14_KEY];
  const controller = new AbortController();
  for (const signal of ["SIGHUP", "SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => controller.abort());
  }
  const watchCancel = setInterval(() => {
    if (!existsSync(request)) controller.abort();
  }, 250);
  watchCancel.unref();
  // BB supplies the environment of the selected project to the terminal.
  // The suite gets only this project key and the runtime variables below.
  const env: NodeJS.ProcessEnv = {};
  for (const name of ["PATH", "HOME", "USER", "LOGNAME", "SHELL", "TMPDIR", "LANG", "LC_ALL",
    "BB_CLI", "BB_SERVER_URL", "BB_HOST_DAEMON_PORT"]) {
    env[name] = process.env[name];
  }
  const remaining = deadline - Date.now();
  const run = !secret?.trim() ? suiteError(`В среде проекта BB нет ${G14_KEY}`)
    : remaining <= 0 ? suiteError(TIMED_OUT)
    : await runSuite(dir, targetDir, remaining, controller.signal, {
      secret, env: { ...env, [G14_KEY]: secret },
    });
  writeFileSync(join(exchange, "report.json"), JSON.stringify(run), { mode: 0o600 });
}

// Only the project terminal invokes this entry. The Factory server imports the module.
if (process.argv[3] && isAbsolute(process.argv[3]) && process.argv[2] === "--g14"
  && /(?:^|[/\\])acceptance\.ts$/u.test(process.argv[1] ?? "")) {
  void runG14OnHost(process.argv[3]).catch(() => { process.exitCode = 1; });
}

/** The only verdict policy, shared by persistence, tool output and the UI. */
export function assessRun(
  run: SuiteRun, scenarios: { id: string; then: string | null }[],
  kind: "baseline" | "wave", currentIds: Set<string>, acceptanceFolder = "",
): { status: "passed" | "failed" | "error"; text: string } {
  const scrub = (value: string | null) => {
    let text = value ?? "—";
    if (acceptanceFolder) text = text.split(acceptanceFolder).join("<acceptance>");
    return text.replace(/file:\/\/\S+/gu, "<file>").replace(/\s+at\s+\S+:\d+:\d+/gu, "").slice(0, 600);
  };
  // No result for any scenario: the suite did not run. Say so once, as an
  // environment or suite failure, instead of "no test" per scenario — which
  // reads as "the plugin cannot find the suite" and invites running it by hand.
  const noResults = run.results.length === 0 && scenarios.length > 0;
  const blocked: string[] = [], failures: string[] = [];
  if (!scenarios.length) blocked.push("Нет сценариев текущей или предыдущих волн");
  if (run.error) blocked.push(scrub(run.error));
  if (noResults) {
    const cause = run.log.split("\n").map((line) => line.trim()).find((line) => /(Error|error:|ENOENT|not found|не создал|command not found|Cannot find)/u.test(line));
    blocked.push(`Набор не выполнился ни по одному сценарию — это ошибка набора или окружения, не кода${cause ? `: ${scrub(cause).slice(0, 240)}` : ""}. Верни test-author с этим текстом; сам набор не запускай и не открывай.`);
  }
  if (run.exitCode === null) blocked.push("Нет кода завершения прогона");
  const byId = new Map<string, ScenarioResult>();
  for (const result of run.results) {
    if (byId.has(result.id)) blocked.push(`${result.id}: повторный результат`);
    byId.set(result.id, result);
  }
  const preparationGroups = new Map<string | ScenarioResult, string[]>();
  let waveAssertionFailed = false;
  let matched = 0;
  for (const scenario of scenarios) {
    const r = byId.get(scenario.id);
    if (!r && noResults) continue;
    if (r?.phase === "preparation") {
      const observation = r.actual?.trim() || "";
      // Without a shared observation, keep the rows distinct.
      const key = observation || r;
      const ids = preparationGroups.get(key) ?? [];
      ids.push(scenario.id);
      preparationGroups.set(key, ids);
      continue;
    }
    if (!r || r.status === "skipped") { blocked.push(`${scenario.id}: ${r ? "пропущен" : "теста нет в наборе"} — test-author должен предоставить результат`); continue; }
    const newOnBase = kind === "baseline" && currentIds.has(scenario.id);
    if (newOnBase) {
      if (r.status === "failed" || (r.status === "passed" && /^pre-existing:\s*\S/iu.test(r.note ?? ""))) matched++;
      else failures.push(`${scenario.id}: проходит до изменений; test-author должен исправить тест или указать note: pre-existing: <причина>`);
    } else if (r.status === "passed") matched++;
    else {
      if (kind === "wave") waveAssertionFailed = true;
      failures.push(`${scenario.id}: НЕ ПРОШЁЛ. Ожидалось: ${scrub(scenario.then ?? r.expected)}. Получено: ${scrub(r.actual)}.`);
    }
  }
  for (const [observation, ids] of preparationGroups) {
    blocked.push(`${ids.join(", ")}: подготовка не завершена. Наблюдение: ${scrub(typeof observation === "string" ? observation : "нет наблюдения")}. Передай test-author; проверь общий шаг перед полным прогоном.`);
  }
  if (waveAssertionFailed) {
    failures.push("Сверь достигнутый шаг и наблюдение с требованием AS. Подтверждённое нарушение передай исполнителю. Если причина неясна, запроси наблюдение из этого прогона; если тест противоречит требованию, передай спор reviewer. Для повторной правки по тому же симптому нужно новое наблюдение.");
  }
  if (kind === "wave" && run.exitCode !== null && run.exitCode !== 0) failures.push("run.sh завершился с ненулевым кодом");
  if (kind === "baseline" && run.exitCode === 0 && scenarios.some((s) => byId.get(s.id)?.status === "failed")) {
    blocked.push("run.sh вернул 0 при упавших сценариях — нарушен контракт набора");
  }
  const status = blocked.length ? "error" : failures.length ? "failed" : "passed";
  const verdict = status === "error" ? "blocked-no-evidence" : status === "failed" ? "fail" : "pass";
  const heading = kind === "baseline" ? "Проверка на базе" : "Приёмка";
  const gate = kind === "baseline" ? "Red-first" : "Blind acceptance";
  // A run that produced no result is a launch problem, never "0 of N".
  if (noResults) {
    return { status: "error", text: `${heading}: не выполнена — проблема запуска. Гейт ${gate}: blocked-no-evidence.${blocked.map((line) => `\n- ${line}`).join("")}` };
  }
  const breakdown = kind === "baseline"
    ? (() => {
        const failing = scenarios.filter((sc) => currentIds.has(sc.id) && byId.get(sc.id)?.phase !== "preparation" && byId.get(sc.id)?.status === "failed").length;
        const previous = scenarios.filter((sc) => byId.get(sc.id)?.phase !== "preparation" && byId.get(sc.id)?.status === "passed").length;
        return ` (${failing} падают — новое поведение, ${previous} проходят — прежнее поведение)`;
      })()
    : "";
  return { status, text: `${heading}: ${matched}/${scenarios.length}${breakdown}. Гейт ${gate}: ${verdict}.${[...blocked, ...failures].map((line) => `\n- ${line}`).join("")}` };
}

export function verdictText(results: ScenarioResult[], scenarios: { id: string; then: string | null }[], acceptanceFolder: string): string {
  return assessRun({ results, exitCode: 0, error: null, log: "" }, scenarios, "wave", new Set(), acceptanceFolder).text;
}

/** Only identical, evidenced preparation failures stop automatic retries. Assertions still use defect handling. */
export function repeatedPreparationFailure(runs: Array<{ status: string; results: string | null }>): boolean {
  const signature = (run: {status:string;results:string|null}) => {
    if (run.status !== 'error') return null;
    try {
      const rows = JSON.parse(run.results ?? '[]') as ScenarioResult[];
      if (!Array.isArray(rows) || !rows.some(r => r.phase === 'preparation')) return null;
      return JSON.stringify(rows.filter(r => r.phase === 'preparation').map(r => [r.id,r.actual]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
    } catch { return null; }
  };
  return runs.length >= 2 && signature(runs[0]!) !== null && signature(runs[0]!) === signature(runs[1]!);
}
