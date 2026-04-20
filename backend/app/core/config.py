from pydantic_settings import BaseSettings
import os
from pathlib import Path

class Settings(BaseSettings):
    PROJECT_NAME: str = "VideoVibe"
    API_V1_STR: str = "/api/v1"
    
    # Base path for project
    BASE_DIR: Path = Path(__file__).resolve().parent.parent.parent
    
    # Storage paths
    STORAGE_DIR: Path = BASE_DIR / "storage"
    UPLOAD_DIR: Path = STORAGE_DIR / "uploads"
    AUDIO_DIR: Path = STORAGE_DIR / "audio"
    SUBTITLE_DIR: Path = STORAGE_DIR / "subtitles"
    TEMP_DIR: Path = STORAGE_DIR / "temp"
    EXPORT_DIR: Path = STORAGE_DIR / "exports"
    
    # Database
    DATABASE_URL: str = os.getenv("DATABASE_URL", f"sqlite+aiosqlite:///{BASE_DIR}/videovibe.db")
    
    # Redis for Celery
    REDIS_URL: str = os.getenv("REDIS_URL", "redis://localhost:6379/0")

    class Config:
        case_sensitive = True

settings = Settings()

# Ensure directories exist
for directory in [
    settings.UPLOAD_DIR,
    settings.AUDIO_DIR,
    settings.SUBTITLE_DIR,
    settings.TEMP_DIR,
    settings.EXPORT_DIR
]:
    directory.mkdir(parents=True, exist_ok=True)
