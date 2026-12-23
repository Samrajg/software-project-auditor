from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    app_name: str = "Software Project Auditor API"
    llm_provider: str = "gemini"
    google_api_key: str = ""
    openai_api_key: str = ""
    cors_origins: str = "http://localhost:3000"
    max_upload_size_mb: int = 50
    temp_dir: str = "./tmp"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")


settings = Settings()
