from __future__ import annotations

import io
import os
import re
import tempfile
import uuid
import zipfile
from pathlib import Path
from typing import Any

import httpx
from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from pydantic import BaseModel

from app.agents.orchestrator import AuditReport, OrchestratorAgent

router = APIRouter(prefix="/api", tags=["ingestion"])

# Store extracted project directories in a dedicated temp root for the running server
EXTRACTED_ROOT = Path(tempfile.gettempdir()) / "software_project_auditor_uploads"
EXTRACTED_ROOT.mkdir(parents=True, exist_ok=True)

MAX_ZIP_SIZE_BYTES = 50 * 1024 * 1024  # 50 MB limit


class ExtractedFileInfo(BaseModel):
    path: str
    name: str
    size: int
    is_dir: bool


class UploadResponse(BaseModel):
    project_id: str
    filename: str
    total_files: int
    total_dirs: int
    total_size_bytes: int
    files: list[ExtractedFileInfo]


class FileContentResponse(BaseModel):
    project_id: str
    path: str
    size: int
    is_binary: bool
    content: str | None


class GitHubRepoRequest(BaseModel):
    repo_url: str


def _safe_extract_zip(zip_bytes: bytes, target_dir: Path) -> list[ExtractedFileInfo]:
    """Safely extract a zip archive into target_dir, preventing path traversal."""
    extracted: list[ExtractedFileInfo] = []
    target_resolved = target_dir.resolve()

    try:
        with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
            for member in zf.infolist():
                # Normalize and guard against Zip Slip
                member_path = (target_resolved / member.filename).resolve()
                if not str(member_path).startswith(str(target_resolved)):
                    raise HTTPException(
                        status_code=400,
                        detail=f"Unsafe path detected in zip archive: {member.filename}",
                    )

                rel_path = member.filename.rstrip("/")
                if not rel_path:
                    continue

                if member.is_dir():
                    member_path.mkdir(parents=True, exist_ok=True)
                    extracted.append(
                        ExtractedFileInfo(
                            path=rel_path,
                            name=Path(rel_path).name,
                            size=0,
                            is_dir=True,
                        )
                    )
                else:
                    member_path.parent.mkdir(parents=True, exist_ok=True)
                    with zf.open(member, "r") as src, open(member_path, "wb") as dst:
                        dst.write(src.read())
                    extracted.append(
                        ExtractedFileInfo(
                            path=rel_path,
                            name=Path(rel_path).name,
                            size=member.file_size,
                            is_dir=False,
                        )
                    )
    except zipfile.BadZipFile as exc:
        raise HTTPException(status_code=400, detail="Invalid or corrupted .zip file.") from exc

    return extracted


@router.post("/upload", response_model=UploadResponse)
async def upload_zip(file: UploadFile = File(...)) -> UploadResponse:
    """Module 1: Accept a .zip file upload, extract it, and return the extracted file list."""
    if not file.filename or not file.filename.lower().endswith(".zip"):
        raise HTTPException(status_code=400, detail="Only .zip files are supported.")

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(raw_bytes) > MAX_ZIP_SIZE_BYTES:
        raise HTTPException(status_code=413, detail="Zip file exceeds the 50 MB limit.")

    project_id = uuid.uuid4().hex[:12]
    project_dir = EXTRACTED_ROOT / project_id
    project_dir.mkdir(parents=True, exist_ok=True)

    extracted = _safe_extract_zip(raw_bytes, project_dir)
    total_files = sum(1 for item in extracted if not item.is_dir)
    total_dirs = sum(1 for item in extracted if item.is_dir)
    total_size = sum(item.size for item in extracted if not item.is_dir)

    return UploadResponse(
        project_id=project_id,
        filename=file.filename,
        total_files=total_files,
        total_dirs=total_dirs,
        total_size_bytes=total_size,
        files=extracted,
    )


@router.post("/upload-github", response_model=UploadResponse)
async def upload_github_repo(payload: GitHubRepoRequest) -> UploadResponse:
    """Fetch a public GitHub repository as a zipball, extract it, and return the extracted file list."""
    match = re.match(
        r"^https?://github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git|/.*)?$",
        payload.repo_url.strip(),
    )
    if not match:
        raise HTTPException(
            status_code=400,
            detail="Invalid GitHub URL. Expected format: https://github.com/owner/repo",
        )

    owner, repo = match.group(1), match.group(2)
    zipball_url = f"https://api.github.com/repos/{owner}/{repo}/zipball"

    try:
        async with httpx.AsyncClient(follow_redirects=True, timeout=30.0) as client:
            resp = await client.get(
                zipball_url,
                headers={"Accept": "application/vnd.github+json", "User-Agent": "software-project-auditor"},
            )
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Network error while contacting GitHub: {type(exc).__name__}: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Unexpected error fetching GitHub repo: {type(exc).__name__}: {exc}",
        ) from exc

    if resp.status_code == 404:
        raise HTTPException(
            status_code=404,
            detail=f"GitHub repository '{owner}/{repo}' not found or is private (GitHub API returned 404).",
        )
    if resp.status_code != 200:
        raise HTTPException(
            status_code=502,
            detail=f"GitHub API error (status {resp.status_code}): {resp.text[:200]}",
        )

    raw_bytes = resp.content
    if len(raw_bytes) > MAX_ZIP_SIZE_BYTES:
        raise HTTPException(status_code=413, detail="Repository archive exceeds the 50 MB limit.")

    project_id = uuid.uuid4().hex[:12]
    project_dir = EXTRACTED_ROOT / project_id
    project_dir.mkdir(parents=True, exist_ok=True)

    extracted = _safe_extract_zip(raw_bytes, project_dir)
    total_files = sum(1 for item in extracted if not item.is_dir)
    total_dirs = sum(1 for item in extracted if item.is_dir)
    total_size = sum(item.size for item in extracted if not item.is_dir)

    return UploadResponse(
        project_id=project_id,
        filename=f"{owner}/{repo}",
        total_files=total_files,
        total_dirs=total_dirs,
        total_size_bytes=total_size,
        files=extracted,
    )


@router.get("/projects/{project_id}/files", response_model=list[ExtractedFileInfo])
async def list_extracted_files(project_id: str) -> list[ExtractedFileInfo]:
    """Module 2: List all extracted files and directories for a given project_id."""
    project_dir = (EXTRACTED_ROOT / project_id).resolve()
    if not project_dir.exists() or not project_dir.is_dir():
        raise HTTPException(status_code=404, detail="Project not found.")

    items: list[ExtractedFileInfo] = []
    for root, dirs, files in os.walk(project_dir):
        root_path = Path(root)
        for d in sorted(dirs):
            full = root_path / d
            rel = full.relative_to(project_dir).as_posix()
            items.append(ExtractedFileInfo(path=rel, name=d, size=0, is_dir=True))
        for f in sorted(files):
            full = root_path / f
            rel = full.relative_to(project_dir).as_posix()
            items.append(
                ExtractedFileInfo(
                    path=rel,
                    name=f,
                    size=full.stat().st_size,
                    is_dir=False,
                )
            )
    return items


@router.get("/projects/{project_id}/file", response_model=FileContentResponse)
async def read_extracted_file(
    project_id: str,
    path: str = Query(..., description="Relative path of the file inside the extracted project"),
) -> FileContentResponse:
    """Module 2: Read the contents of a single extracted file."""
    project_dir = (EXTRACTED_ROOT / project_id).resolve()
    if not project_dir.exists():
        raise HTTPException(status_code=404, detail="Project not found.")

    target = (project_dir / path).resolve()
    if not str(target).startswith(str(project_dir)) or not target.exists() or target.is_dir():
        raise HTTPException(status_code=404, detail="File not found.")

    raw = target.read_bytes()
    try:
        text = raw.decode("utf-8")
        return FileContentResponse(
            project_id=project_id,
            path=path,
            size=len(raw),
            is_binary=False,
            content=text,
        )
    except UnicodeDecodeError:
        return FileContentResponse(
            project_id=project_id,
            path=path,
            size=len(raw),
            is_binary=True,
            content=None,
        )


@router.post("/projects/{project_id}/audit", response_model=AuditReport)
async def run_project_audit(project_id: str) -> AuditReport:
    """Module 3: Run all 7 audit agents on the extracted project."""
    project_dir = (EXTRACTED_ROOT / project_id).resolve()
    if not project_dir.exists() or not project_dir.is_dir():
        raise HTTPException(status_code=404, detail="Project not found.")

    orchestrator = OrchestratorAgent()
    return orchestrator.run_audit(project_id=project_id, project_dir=project_dir)
