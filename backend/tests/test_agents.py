from pathlib import Path

from app.agents.orchestrator import OrchestratorAgent


def test_orchestrator_runs_all_scoped_agents(tmp_path: Path) -> None:
    sample_py = tmp_path / "app.py"
    sample_py.write_text("SECRET_KEY = 'hardcoded-secret'\n", encoding="utf-8")

    orchestrator = OrchestratorAgent()
    for specialist in orchestrator.specialists:
        assert specialist.name
        assert specialist.scope

    report = orchestrator.run_audit("test-project", tmp_path)
    assert report.project_id == "test-project"
    assert len(report.agents_run) == 7
    assert report.total_findings >= 1
    assert report.severity_counts["Critical"] >= 1
