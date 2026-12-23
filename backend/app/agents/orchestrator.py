from __future__ import annotations

from pathlib import Path

from pydantic import BaseModel

from app.agents.base import AuditFinding, BaseAgent
from app.agents.specialists import (
    APIContractAgent,
    ArchitectureAgent,
    BrokenCodeAgent,
    CybersecurityAgent,
    DependencyAgent,
    UITestingAgent,
)

SEVERITY_ORDER = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3}


class AuditReport(BaseModel):
    project_id: str
    total_findings: int
    severity_counts: dict[str, int]
    agents_run: list[str]
    findings: list[AuditFinding]


class OrchestratorAgent:
    """Agent 7: Coordinates all 6 specialist agents, deduplicates, and ranks findings."""

    name = "Orchestrator & Report Aggregator Agent"

    def __init__(self) -> None:
        self.specialists: list[BaseAgent] = [
            UITestingAgent(),
            BrokenCodeAgent(),
            CybersecurityAgent(),
            APIContractAgent(),
            DependencyAgent(),
            ArchitectureAgent(),
        ]

    def run_audit(self, project_id: str, project_dir: Path) -> AuditReport:
        all_findings: list[AuditFinding] = []
        agents_run: list[str] = [self.name]

        for agent in self.specialists:
            agents_run.append(agent.name)
            all_findings.extend(agent.analyze(project_dir))

        # Deduplicate by (agent, title, file_path, line)
        seen: set[tuple[str, str, str, int | None]] = set()
        unique_findings: list[AuditFinding] = []
        for f in all_findings:
            key = (f.agent, f.title, f.file_path, f.line)
            if key not in seen:
                seen.add(key)
                unique_findings.append(f)

        unique_findings.sort(key=lambda f: SEVERITY_ORDER.get(f.severity, 99))

        counts = {"Critical": 0, "High": 0, "Medium": 0, "Low": 0}
        for f in unique_findings:
            counts[f.severity] = counts.get(f.severity, 0) + 1

        return AuditReport(
            project_id=project_id,
            total_findings=len(unique_findings),
            severity_counts=counts,
            agents_run=agents_run,
            findings=unique_findings,
        )
