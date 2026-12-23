# Software Project Auditor

AI-powered Agentic Software Project Analysis System built with **Next.js**, **FastAPI**, and **LangGraph**.

## Structure

- `frontend/` — Next.js + TypeScript + Tailwind CSS dashboard
- `backend/` — FastAPI + LangGraph + Python static analysis tools (`ruff`, `bandit`, `pip-audit`)
- `docs/` — Architecture and project documentation

## Quick Start

### Backend
```bash
cd backend
.venv\Scripts\activate
uvicorn app.main:app --reload
```

### Frontend
```bash
cd frontend
npm run dev
```
