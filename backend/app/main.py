from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config.settings import settings
from app.modules.ingestion import router as ingestion_router

app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description="AI-powered Agentic Software Project Analysis System",
)

app.include_router(ingestion_router)

origins = [origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health_check() -> dict[str, str]:
    """Verify the backend service is running."""
    return {"status": "ok", "llm_provider": settings.llm_provider}
