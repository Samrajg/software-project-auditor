from __future__ import annotations

import ast
import json
import re
from pathlib import Path

from app.agents.base import AuditFinding, BaseAgent

TEXT_EXTENSIONS = {
    ".py", ".js", ".jsx", ".ts", ".tsx", ".html", ".css",
    ".json", ".txt", ".md", ".env", ".yml", ".yaml",
}


def _iter_text_files(project_dir: Path):
    for path in project_dir.rglob("*"):
        if path.is_file() and path.suffix.lower() in TEXT_EXTENSIONS:
            try:
                content = path.read_text(encoding="utf-8", errors="ignore")
                rel = path.relative_to(project_dir).as_posix()
                yield rel, path, content
            except OSError:
                continue


class UITestingAgent(BaseAgent):
    name = "UI & Frontend Testing Agent"
    scope = "Exclusively audits HTML/JSX/TSX/JS/TS UI markup for accessibility (missing alt) and inline DOM event handlers."

    def analyze(self, project_dir: Path) -> list[AuditFinding]:
        findings: list[AuditFinding] = []
        for rel, path, content in _iter_text_files(project_dir):
            if path.suffix.lower() not in {".html", ".jsx", ".tsx", ".js", ".ts"}:
                continue
            lines = content.splitlines()
            for idx, line in enumerate(lines, start=1):
                if "<img" in line and "alt=" not in line:
                    findings.append(AuditFinding(
                        agent=self.name,
                        severity="Medium",
                        title="Image missing alt attribute",
                        file_path=rel,
                        line=idx,
                        description="An <img> tag is missing an alt attribute, hurting accessibility.",
                        recommendation="Add a descriptive alt=\"...\" attribute to the <img> element.",
                    ))
                if "onclick=" in line.lower():
                    findings.append(AuditFinding(
                        agent=self.name,
                        severity="Low",
                        title="Inline DOM event handler detected",
                        file_path=rel,
                        line=idx,
                        description="Inline onclick= handlers mix markup with logic and complicate testing.",
                        recommendation="Use addEventListener or framework event bindings instead.",
                    ))
        return findings


class BrokenCodeAgent(BaseAgent):
    name = "Broken Code & Static Analysis Agent"
    scope = "Exclusively audits Python syntax errors, bare except clauses, and unhandled JS/TS fetch() promises."

    def analyze(self, project_dir: Path) -> list[AuditFinding]:
        findings: list[AuditFinding] = []
        for rel, path, content in _iter_text_files(project_dir):
            if path.suffix.lower() == ".py":
                try:
                    ast.parse(content)
                except SyntaxError as exc:
                    findings.append(AuditFinding(
                        agent=self.name,
                        severity="Critical",
                        title="Python syntax error",
                        file_path=rel,
                        line=exc.lineno,
                        description=f"SyntaxError: {exc.msg}",
                        recommendation="Fix the Python syntax error before running the application.",
                    ))
                for idx, line in enumerate(content.splitlines(), start=1):
                    if re.search(r"except\s*:", line):
                        findings.append(AuditFinding(
                            agent=self.name,
                            severity="Medium",
                            title="Bare except clause",
                            file_path=rel,
                            line=idx,
                            description="Bare except: catches SystemExit and KeyboardInterrupt and hides bugs.",
                            recommendation="Catch specific exception types (e.g., except ValueError:).",
                        ))
            if path.suffix.lower() in {".js", ".ts"}:
                if "fetch(" in content and "catch" not in content and "try" not in content:
                    findings.append(AuditFinding(
                        agent=self.name,
                        severity="Medium",
                        title="Unhandled fetch() promise",
                        file_path=rel,
                        line=None,
                        description="Network calls using fetch() lack try/catch or .catch() error handling.",
                        recommendation="Wrap fetch() calls in try/catch and check response.ok.",
                    ))
        return findings


class CybersecurityAgent(BaseAgent):
    name = "Cybersecurity & Vulnerability Agent"
    scope = "Exclusively audits source files for hardcoded secrets, API keys, tokens, and unsafe security patterns."

    SECRET_PATTERNS = [
        re.compile(r"(SECRET_KEY|API_KEY|PASSWORD|TOKEN)\s*=\s*['\"][^'\"]{4,}['\"]", re.IGNORECASE),
    ]

    def analyze(self, project_dir: Path) -> list[AuditFinding]:
        findings: list[AuditFinding] = []
        for rel, path, content in _iter_text_files(project_dir):
            lines = content.splitlines()
            for idx, line in enumerate(lines, start=1):
                for pat in self.SECRET_PATTERNS:
                    if pat.search(line):
                        findings.append(AuditFinding(
                            agent=self.name,
                            severity="Critical",
                            title="Hardcoded secret or credential",
                            file_path=rel,
                            line=idx,
                            description="A secret key, password, or token appears hardcoded in source code.",
                            recommendation="Move secrets to environment variables (.env) and out of source control.",
                        ))
                if re.search(r"execute\(\s*f['\"].*\{", line) or re.search(r"SELECT\s+.*%s|SELECT\s+.*\+", line, re.IGNORECASE):
                    findings.append(AuditFinding(
                        agent=self.name,
                        severity="Critical",
                        title="Potential SQL Injection",
                        file_path=rel,
                        line=idx,
                        description="SQL query appears constructed via string interpolation or concatenation.",
                        recommendation="Use parameterized queries (e.g., cursor.execute(sql, (param,))).",
                    ))
                if ".innerHTML" in line:
                    findings.append(AuditFinding(
                        agent=self.name,
                        severity="High",
                        title="Potential XSS via innerHTML",
                        file_path=rel,
                        line=idx,
                        description="Assigning dynamic data to innerHTML can allow Cross-Site Scripting (XSS).",
                        recommendation="Use textContent / innerText or sanitize HTML before rendering.",
                    ))
                if "eval(" in line:
                    findings.append(AuditFinding(
                        agent=self.name,
                        severity="High",
                        title="Use of eval()",
                        file_path=rel,
                        line=idx,
                        description="eval() executes arbitrary code and is a major security risk.",
                        recommendation="Replace eval() with safe parsing (e.g., JSON.parse).",
                    ))
        return findings


class APIContractAgent(BaseAgent):
    name = "API & Integration Contract Agent"
    scope = "Exclusively audits REST API endpoints, route definitions, and request/response contract consistency."

    def analyze(self, project_dir: Path) -> list[AuditFinding]:
        findings: list[AuditFinding] = []
        for rel, path, content in _iter_text_files(project_dir):
            if path.suffix.lower() in {".js", ".jsx", ".ts", ".tsx"}:
                for idx, line in enumerate(content.splitlines(), start=1):
                    if "http://localhost" in line or "http://127.0.0.1" in line:
                        findings.append(AuditFinding(
                            agent=self.name,
                            severity="Medium",
                            title="Hardcoded localhost API URL",
                            file_path=rel,
                            line=idx,
                            description="Frontend API call uses a hardcoded localhost URL, which breaks in other environments.",
                            recommendation="Use a relative path or an environment variable (e.g., NEXT_PUBLIC_API_URL).",
                        ))
        return findings


class DependencyAgent(BaseAgent):
    name = "Dependency & Supply-Chain Agent"
    scope = "Exclusively audits package manifests (package.json, requirements.txt) for unpinned or risky dependencies."

    def analyze(self, project_dir: Path) -> list[AuditFinding]:
        findings: list[AuditFinding] = []
        for rel, path, content in _iter_text_files(project_dir):
            if path.name == "requirements.txt":
                for idx, line in enumerate(content.splitlines(), start=1):
                    stripped = line.strip()
                    if stripped and not stripped.startswith("#") and "==" not in stripped and ">=" not in stripped:
                        findings.append(AuditFinding(
                            agent=self.name,
                            severity="Low",
                            title="Unpinned Python dependency",
                            file_path=rel,
                            line=idx,
                            description=f"Dependency '{stripped}' has no version pin, risking non-reproducible builds.",
                            recommendation="Pin exact or minimum compatible versions (e.g., package==1.2.3).",
                        ))
            elif path.name == "package.json":
                try:
                    pkg = json.loads(content)
                    deps = {**pkg.get("dependencies", {}), **pkg.get("devDependencies", {})}
                    for name, ver in deps.items():
                        if ver in {"*", "latest"}:
                            findings.append(AuditFinding(
                                agent=self.name,
                                severity="Medium",
                                title="Wildcard npm dependency version",
                                file_path=rel,
                                line=None,
                                description=f"Package '{name}' uses '{ver}', which can pull breaking or compromised releases.",
                                recommendation="Pin a specific semver range.",
                            ))
                except json.JSONDecodeError:
                    findings.append(AuditFinding(
                        agent=self.name,
                        severity="High",
                        title="Invalid package.json",
                        file_path=rel,
                        line=None,
                        description="package.json could not be parsed as valid JSON.",
                        recommendation="Fix the JSON syntax in package.json.",
                    ))
        return findings


class ArchitectureAgent(BaseAgent):
    name = "Architecture & Configuration Agent"
    scope = "Exclusively audits project structure, modularity, and separation of concerns."

    def analyze(self, project_dir: Path) -> list[AuditFinding]:
        findings: list[AuditFinding] = []
        has_readme = any(p.name.lower() == "readme.md" for p in project_dir.rglob("*") if p.is_file())
        if not has_readme:
            findings.append(AuditFinding(
                agent=self.name,
                severity="Low",
                title="Missing README.md",
                file_path=".",
                line=None,
                description="No README.md found to document setup, architecture, or usage.",
                recommendation="Add a README.md with setup and run instructions.",
            ))

        for rel, path, content in _iter_text_files(project_dir):
            line_count = len(content.splitlines())
            if line_count > 400:
                findings.append(AuditFinding(
                    agent=self.name,
                    severity="Low",
                    title="Large monolithic file",
                    file_path=rel,
                    line=None,
                    description=f"File has {line_count} lines, which may indicate mixed responsibilities.",
                    recommendation="Consider splitting into smaller, single-purpose modules.",
                ))
        return findings
