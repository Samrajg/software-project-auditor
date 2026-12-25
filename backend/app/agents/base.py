from __future__ import annotations

from abc import ABC, abstractmethod
from pathlib import Path
from typing import Literal

from pydantic import BaseModel

Severity = Literal["Critical", "High", "Medium", "Low"]


class AuditFinding(BaseModel):
    agent: str
    severity: Severity
    title: str
    file_path: str
    line: int | None = None
    description: str
    recommendation: str


class BaseAgent(ABC):
    name: str
    scope: str

    @abstractmethod
    def analyze(self, project_dir: Path) -> list[AuditFinding]:
        """Analyze the extracted project directory and return findings."""
        raise NotImplementedError
