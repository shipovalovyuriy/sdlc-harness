#!/usr/bin/env python3
"""
Run installed third-party scanners and normalize their output to the common findings JSON
(the same shape `repo_audit.py` and `trivy_scan.py` emit, readable by `make_report.py`).

Scanners (each is skipped with a note when the binary is missing):
- gitleaks     secrets in the working tree AND in git history
- osv-scanner  known-vulnerable dependencies from lockfiles/manifests
- semgrep      static analysis
- zizmor       GitHub Actions workflow audit

Safety:
- Read-only: nothing in the target repo is modified.
- Secrets are never written to the summary; gitleaks runs with --redact.
- Network: osv-scanner queries osv.dev and semgrep downloads rules unless a local config is
  given. Nothing runs that needs the network unless --online is passed.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any, Callable, Optional

ALL_TOOLS = ["gitleaks", "osv", "semgrep", "zizmor"]
NEEDS_NETWORK = {"osv", "semgrep"}
EVIDENCE_MAX = 300


def _utc_now_iso() -> str:
    return dt.datetime.now(tz=dt.timezone.utc).replace(microsecond=0).isoformat()


def _run(cmd: list[str], cwd: Optional[Path] = None, timeout: int = 1800) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=timeout, check=False)


def _version(binary: str, args: list[str]) -> Optional[str]:
    try:
        proc = _run([binary, *args], timeout=30)
    except Exception:
        return None
    for line in (proc.stdout + "\n" + proc.stderr).splitlines():
        line = line.strip()
        if line and any(ch.isdigit() for ch in line) and "new version" not in line.lower():
            return line
    return None


def _load_json(path: Path) -> Any:
    if not path.exists() or path.stat().st_size == 0:
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None


def _clip(text: str) -> str:
    text = " ".join(str(text).split())
    return text if len(text) <= EVIDENCE_MAX else text[: EVIDENCE_MAX - 1] + "…"


def _fingerprint(*parts: Any) -> str:
    """Stable id for de-duplicating a finding across runs (no line number: lines drift)."""
    raw = "\x1f".join("" if p is None else str(p) for p in parts)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


def _finding(
    *,
    tool: str,
    rule: str,
    title: str,
    severity: str,
    category: str,
    confidence: str,
    file: str,
    line: Optional[int],
    evidence: str,
    recommendation: str,
    fp_extra: Any = None,
) -> dict[str, Any]:
    return {
        "id": f"{tool}.{rule}",
        "tool": tool,
        "title": title,
        "severity": severity,
        "category": category,
        "confidence": confidence,
        "file": file,
        "line": line,
        "evidence": _clip(evidence),
        "recommendation": recommendation,
        "fingerprint": _fingerprint(tool, rule, file, fp_extra),
    }


# --- gitleaks -----------------------------------------------------------------


def _gitleaks_cmds(repo: Path, out_history: Path, out_tree: Path) -> list[tuple[str, list[str], Path]]:
    help_text = _run(["gitleaks", "--help"], timeout=30).stdout
    modern = "\n  git " in help_text or "\n  dir " in help_text  # v8.19+ subcommands
    common = ["--redact", "--no-banner", "--exit-code", "0", "--report-format", "json"]
    cmds: list[tuple[str, list[str], Path]] = []
    is_git = (repo / ".git").exists()
    if modern:
        if is_git:
            cmds.append(("history", ["gitleaks", "git", *common, "--report-path", str(out_history), str(repo)], out_history))
        cmds.append(("tree", ["gitleaks", "dir", *common, "--report-path", str(out_tree), str(repo)], out_tree))
    else:
        if is_git:
            cmds.append(("history", ["gitleaks", "detect", *common, "--source", str(repo), "--report-path", str(out_history)], out_history))
        cmds.append(("tree", ["gitleaks", "detect", "--no-git", *common, "--source", str(repo), "--report-path", str(out_tree)], out_tree))
    return cmds


def run_gitleaks(repo: Path, raw_dir: Path, _args: argparse.Namespace) -> tuple[list[dict[str, Any]], list[str]]:
    findings: list[dict[str, Any]] = []
    notes: list[str] = []
    for scope, cmd, out in _gitleaks_cmds(repo, raw_dir / "gitleaks-history.json", raw_dir / "gitleaks-tree.json"):
        proc = _run(cmd)
        data = _load_json(out)
        if data is None:
            notes.append(f"gitleaks {scope}: no report produced (exit {proc.returncode}): {_clip(proc.stderr)}")
            continue
        for item in data:
            rule = str(item.get("RuleID") or "unknown")
            file = str(item.get("File") or "")
            if Path(file).is_absolute():  # `gitleaks dir` reports absolute paths
                try:
                    file = str(Path(file).resolve().relative_to(repo))
                except ValueError:
                    pass
            commit = str(item.get("Commit") or "")
            where = f"commit {commit[:12]}" if commit else "working tree"
            in_history_only = bool(commit) and not (repo / file).exists()
            evidence = f"{item.get('Description') or rule} ({where}"
            if item.get("Date"):
                evidence += f", {item.get('Date')}"
            evidence += ")"
            if in_history_only:
                evidence += " — file no longer in the tree, secret still in history"
            findings.append(
                _finding(
                    tool="gitleaks",
                    rule=rule,
                    title=f"Secret in {'git history' if commit else 'working tree'}: {rule}",
                    severity="critical",
                    category="secrets",
                    confidence="medium",
                    file=file,
                    line=item.get("StartLine"),
                    evidence=evidence,
                    recommendation="Treat as leaked: revoke/rotate the credential first, then remove it. "
                    "Rewriting history does not un-leak a pushed secret.",
                    fp_extra=item.get("Fingerprint") or commit,
                )
            )
    return findings, notes


# --- osv-scanner --------------------------------------------------------------


def _osv_severity(score: Any) -> str:
    try:
        value = float(score)
    except (TypeError, ValueError):
        return "medium"
    if value >= 9.0:
        return "critical"
    if value >= 7.0:
        return "high"
    if value >= 4.0:
        return "medium"
    return "low"


def run_osv(repo: Path, raw_dir: Path, _args: argparse.Namespace) -> tuple[list[dict[str, Any]], list[str]]:
    out = raw_dir / "osv-scanner.json"
    help_text = _run(["osv-scanner", "--help"], timeout=30).stdout
    if "scan" in help_text:  # v2 CLI
        cmd = ["osv-scanner", "scan", "source", "-r", "--format", "json", "--output-file", str(out),
               "--allow-no-lockfiles", "--verbosity", "error", str(repo)]
    else:  # v1 CLI
        cmd = ["osv-scanner", "--format", "json", "--output", str(out), "-r", str(repo)]
    proc = _run(cmd)
    data = _load_json(out)
    if data is None:
        return [], [f"osv-scanner: no report produced (exit {proc.returncode}): {_clip(proc.stderr)}"]

    findings: list[dict[str, Any]] = []
    for result in data.get("results") or []:
        source = str((result.get("source") or {}).get("path") or "")
        try:
            source = str(Path(source).resolve().relative_to(repo))
        except ValueError:
            pass
        for pkg in result.get("packages") or []:
            info = pkg.get("package") or {}
            name, version, eco = info.get("name", ""), info.get("version", ""), info.get("ecosystem", "")
            vulns = {v.get("id"): v for v in pkg.get("vulnerabilities") or []}
            for group in pkg.get("groups") or []:
                ids = group.get("ids") or []
                if not ids:
                    continue
                primary = next((i for i in ids if str(i).startswith(("GHSA-", "CVE-"))), ids[0])
                vuln = next((vulns[i] for i in ids if i in vulns), {})
                aliases = sorted({*ids, *(vuln.get("aliases") or [])} - {primary})
                fixed = sorted(
                    {
                        str(ev["fixed"])
                        for aff in vuln.get("affected") or []
                        for rng in aff.get("ranges") or []
                        for ev in rng.get("events") or []
                        if "fixed" in ev
                    }
                )
                evidence = f"{eco} {name}@{version}: {vuln.get('summary') or 'no summary'}"
                if aliases:
                    evidence += f" [aliases: {', '.join(aliases[:4])}]"
                findings.append(
                    _finding(
                        tool="osv",
                        rule=str(primary),
                        title=f"{primary} in {name}@{version}",
                        severity=_osv_severity(group.get("max_severity")),
                        category="dependency-vuln",
                        confidence="high",
                        file=source,
                        line=None,
                        evidence=evidence,
                        recommendation=(
                            f"Upgrade {name} to a fixed version ({', '.join(fixed[:5])})."
                            if fixed
                            else f"No fixed version listed for {name}; assess reachability and apply compensating controls."
                        ),
                        fp_extra=f"{eco}/{name}",
                    )
                )
    return findings, []


# --- semgrep ------------------------------------------------------------------

_SEMGREP_SEVERITY = {
    "CRITICAL": "critical",
    "ERROR": "high",
    "HIGH": "high",
    "WARNING": "medium",
    "MEDIUM": "medium",
    "LOW": "low",
    "INFO": "info",
    "INVENTORY": "info",
    "EXPERIMENT": "info",
}


def run_semgrep(repo: Path, raw_dir: Path, args: argparse.Namespace) -> tuple[list[dict[str, Any]], list[str]]:
    out = raw_dir / "semgrep.json"
    cmd = ["semgrep", "scan", "--json", "--quiet", "--metrics", "off", "--output", str(out)]
    for config in args.semgrep_config:
        cmd += ["--config", config]
    cmd.append(str(repo))
    proc = _run(cmd)
    data = _load_json(out)
    if data is None:
        return [], [f"semgrep: no report produced (exit {proc.returncode}): {_clip(proc.stderr)}"]

    notes = [f"semgrep: {_clip(e.get('message') or e.get('type') or '')}" for e in (data.get("errors") or [])[:5]]
    findings: list[dict[str, Any]] = []
    for item in data.get("results") or []:
        extra = item.get("extra") or {}
        meta = extra.get("metadata") or {}
        rule = str(item.get("check_id") or "unknown")
        path = str(item.get("path") or "")
        try:
            path = str(Path(path).resolve().relative_to(repo))
        except ValueError:
            pass
        refs = []
        for key in ("cwe", "owasp"):
            value = meta.get(key)
            if value:
                refs += value if isinstance(value, list) else [value]
        evidence = str(extra.get("message") or "")
        if refs:
            evidence += f" [{'; '.join(str(r) for r in refs[:4])}]"
        findings.append(
            _finding(
                tool="semgrep",
                rule=rule,
                title=f"Semgrep: {rule.rsplit('.', 1)[-1]}",
                severity=_SEMGREP_SEVERITY.get(str(extra.get("severity", "")).upper(), "medium"),
                category=str(meta.get("category") or "sast"),
                confidence=str(meta.get("confidence") or "medium").lower(),
                file=path,
                line=(item.get("start") or {}).get("line"),
                # The matched source line is deliberately not copied: it may contain a secret.
                evidence=evidence,
                recommendation="Candidate only: confirm the source reaches the sink with attacker-controlled input "
                "before reporting (see references/codex-security-method.md, validation phase).",
                fp_extra=(extra.get("fingerprint") or "")[:32] or None,
            )
        )
    return findings, notes


# --- zizmor -------------------------------------------------------------------

_ZIZMOR_SEVERITY = {"high": "high", "medium": "medium", "low": "low", "informational": "info", "unknown": "low"}


def _zizmor_location(item: dict[str, Any]) -> tuple[str, Optional[int], str]:
    locations = item.get("locations") or []
    primary = next(
        (loc for loc in locations if ((loc.get("symbolic") or {}).get("kind") == "Primary")),
        locations[0] if locations else {},
    )
    symbolic = primary.get("symbolic") or {}
    key = symbolic.get("key") or {}
    local = key.get("Local") or {}
    path = str(local.get("verbatim_path") or local.get("given_path") or local.get("path") or "")
    if path.startswith("./"):
        path = path[2:]
    if not path and key:
        path = json.dumps(key, sort_keys=True)
    start = ((primary.get("concrete") or {}).get("location") or {}).get("start_point") or {}
    row = start.get("row")
    line = int(row) + 1 if isinstance(row, int) else None
    return path, line, str(symbolic.get("annotation") or "")


def run_zizmor(repo: Path, raw_dir: Path, args: argparse.Namespace) -> tuple[list[dict[str, Any]], list[str]]:
    if not (repo / ".github").is_dir():
        return [], ["zizmor: no .github directory, skipped"]
    cmd = ["zizmor", "--format", "json"]
    if not args.online:
        cmd.append("--offline")
    cmd.append(".")
    proc = _run(cmd, cwd=repo)
    (raw_dir / "zizmor.json").write_text(proc.stdout, encoding="utf-8")
    try:
        data = json.loads(proc.stdout) if proc.stdout.strip() else None
    except json.JSONDecodeError:
        data = None
    if data is None:
        return [], [f"zizmor: no JSON output (exit {proc.returncode}): {_clip(proc.stderr)}"]
    if isinstance(data, dict):
        data = data.get("findings") or []

    findings: list[dict[str, Any]] = []
    for item in data:
        rule = str(item.get("ident") or "unknown")
        det = item.get("determinations") or {}
        path, line, annotation = _zizmor_location(item)
        evidence = str(item.get("desc") or rule)
        if annotation:
            evidence += f": {annotation}"
        if item.get("url"):
            evidence += f" ({item['url']})"
        findings.append(
            _finding(
                tool="zizmor",
                rule=rule,
                title=f"GitHub Actions: {item.get('desc') or rule}",
                severity=_ZIZMOR_SEVERITY.get(str(det.get("severity", "")).lower(), "medium"),
                category="ci-cd",
                confidence=str(det.get("confidence") or "medium").lower(),
                file=path,
                line=line,
                evidence=evidence,
                recommendation="See references/ci-cd-security.md for the fix pattern for this audit.",
                fp_extra=annotation,
            )
        )
    return findings, []


# --- driver -------------------------------------------------------------------

RUNNERS: dict[str, tuple[str, list[str], Callable[..., tuple[list[dict[str, Any]], list[str]]]]] = {
    "gitleaks": ("gitleaks", ["version"], run_gitleaks),
    "osv": ("osv-scanner", ["--version"], run_osv),
    "semgrep": ("semgrep", ["--version"], run_semgrep),
    "zizmor": ("zizmor", ["--version"], run_zizmor),
}

_SEVERITY_RANK = {"critical": 4, "high": 3, "medium": 2, "low": 1, "info": 0}


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Run installed security scanners and normalize findings.")
    parser.add_argument("--repo", default=".", help="Path to repository (default: .)")
    parser.add_argument("--out", default="security-artifacts/scanners.json", help="Normalized findings JSON path")
    parser.add_argument("--raw-dir", default=None, help="Directory for raw tool output (default: <out dir>/raw)")
    parser.add_argument("--tools", default=",".join(ALL_TOOLS), help=f"Comma-separated subset of: {', '.join(ALL_TOOLS)}")
    parser.add_argument(
        "--online",
        action="store_true",
        help="Allow tools that need the network (osv-scanner -> osv.dev, semgrep registry rules, zizmor online audits)",
    )
    parser.add_argument(
        "--semgrep-config",
        action="append",
        default=[],
        help="Semgrep config (repeatable). Default: p/default (registry, needs --online). A local rules path works offline.",
    )
    parser.add_argument(
        "--fail-on",
        choices=["critical", "high", "medium", "low", "never"],
        default="never",
        help="Exit 1 when a finding at or above this severity exists (for CI gates). Default: never",
    )
    args = parser.parse_args(argv)

    repo = Path(args.repo).resolve()
    out = Path(args.out).resolve()
    raw_dir = Path(args.raw_dir).resolve() if args.raw_dir else out.parent / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)

    selected = [t.strip() for t in args.tools.split(",") if t.strip()]
    unknown = [t for t in selected if t not in RUNNERS]
    if unknown:
        parser.error(f"unknown tool(s): {', '.join(unknown)}")

    semgrep_local = bool(args.semgrep_config) and all(Path(c).exists() for c in args.semgrep_config)
    if not args.semgrep_config:
        args.semgrep_config = ["p/default"]

    findings: list[dict[str, Any]] = []
    tools_meta: dict[str, dict[str, Any]] = {}
    for tool in selected:
        binary, version_args, runner = RUNNERS[tool]
        meta: dict[str, Any] = {"status": "ran", "notes": []}
        tools_meta[tool] = meta
        if shutil.which(binary) is None:
            meta["status"] = "skipped: not installed"
            continue
        if tool in NEEDS_NETWORK and not args.online and not (tool == "semgrep" and semgrep_local):
            meta["status"] = "skipped: needs network, rerun with --online"
            continue
        meta["version"] = _version(binary, version_args)
        try:
            tool_findings, notes = runner(repo, raw_dir, args)
        except subprocess.TimeoutExpired:
            meta["status"] = "failed: timeout"
            continue
        except Exception as exc:  # a broken tool must not hide the others' results
            meta["status"] = f"failed: {type(exc).__name__}: {exc}"
            continue
        meta["notes"] = notes
        meta["findings"] = len(tool_findings)
        findings.extend(tool_findings)

    seen: set[str] = set()
    unique: list[dict[str, Any]] = []
    for f in findings:
        key = f"{f['fingerprint']}:{f.get('line')}"
        if key in seen:
            continue
        seen.add(key)
        unique.append(f)
    unique.sort(key=lambda f: (-_SEVERITY_RANK.get(f["severity"], 0), f["tool"], f["file"]))

    by_severity: dict[str, int] = {}
    for f in unique:
        by_severity[f["severity"]] = by_severity.get(f["severity"], 0) + 1

    report = {
        "generated_at": _utc_now_iso(),
        "tool": "scanner_run",
        "repo": str(repo),
        "tools": tools_meta,
        "summary": {"total": len(unique), "by_severity": by_severity},
        "findings": unique,
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    for tool, meta in tools_meta.items():
        print(f"{tool:9} {meta['status']}" + (f" ({meta['findings']} findings)" if "findings" in meta else ""))
        for note in meta.get("notes") or []:
            print(f"          note: {note}")
    print(f"total: {len(unique)} findings {by_severity} -> {out}")

    if args.fail_on != "never":
        threshold = _SEVERITY_RANK[args.fail_on]
        if any(_SEVERITY_RANK.get(f["severity"], 0) >= threshold for f in unique):
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
