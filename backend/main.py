import os
# --- ULTIMATE PyTorch 2.6+ FIX ---
os.environ["TORCH_FORCE_WEIGHTS_ONLY_LOAD"] = "0"

import torch
# Monkeypatch torch.load globally
_original_load = torch.load
def _patched_load(*args, **kwargs):
    kwargs['weights_only'] = False
    return _original_load(*args, **kwargs)
torch.load = _patched_load

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from app.api.media import router as media_router
from app.api.subtitles import router as subtitle_router
from app.api.render import router as render_router
from app.api.batch import router as batch_router
from app.core.db import engine, Base
from app.core.config import settings
from app.models.media import MediaAsset
from app.models.subtitles import SubtitleTrack
from app.models.render import RenderJob

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Create database tables if they don't exist
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    # Shutdown: Clean up resources if needed
    await engine.dispose()

app = FastAPI(
    title="VideoVibe API", 
    version="0.1.0",
    lifespan=lifespan
)

# Enable CORS for frontend development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Adjust in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(media_router, prefix=settings.API_V1_STR)
app.include_router(subtitle_router, prefix=settings.API_V1_STR)
app.include_router(render_router, prefix=settings.API_V1_STR)
app.include_router(batch_router, prefix=settings.API_V1_STR)

@app.get("/")
async def root():
    return {"message": "Welcome to VideoVibe API", "status": "online"}

@app.get("/api/v1/health")
async def health_check():
    return {"status": "ok", "version": "0.1.0"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
