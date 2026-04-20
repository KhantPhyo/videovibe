from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from ..core.db import get_db
from ..models.subtitles import SubtitleTrack
from ..models.media import MediaAsset
from ..schemas.subtitles import SubtitleTrack as SubtitleTrackSchema
from ..worker.tasks import generate_subtitles, translate_subtitles
from typing import List, Optional
from pydantic import BaseModel

router = APIRouter(prefix="/subtitles", tags=["subtitles"])

class LLMSettingsPayload(BaseModel):
    provider: str
    baseUrl: str
    apiKey: Optional[str] = None
    model: str

@router.post("/test-connection")
async def test_llm_connection(payload: LLMSettingsPayload):
    import httpx
    
    base_url = payload.baseUrl
    api_key = payload.apiKey or ""
    
    # Provider specific endpoint adjustments
    test_url = f"{base_url}/models"
    if payload.provider == 'gemini':
        test_url = "https://generativelanguage.googleapis.com/v1beta/models?key=" + api_key
    elif payload.provider == 'openrouter':
        test_url = "https://openrouter.ai/api/v1/models"
    
    headers = {}
    if payload.provider != 'gemini' and api_key:
        headers["Authorization"] = f"Bearer {api_key}"
        
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            if payload.provider == 'gemini':
                response = await client.get(test_url)
            else:
                response = await client.get(test_url, headers=headers)
                
            if response.status_code == 200:
                return {"status": "ok"}
            else:
                raise HTTPException(status_code=response.status_code, detail=f"LLM responded with {response.status_code}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/generate/{asset_id}")
async def trigger_generation(asset_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(MediaAsset).where(MediaAsset.id == asset_id))
    asset = result.scalars().first()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")

    audio_path = asset.extracted_audio_path or asset.original_path
    generate_subtitles.delay(asset_id, audio_path, "en", asset.original_path)
    return {"message": "Transcription started"}

@router.post("/translate/{asset_id}")
async def trigger_translation(asset_id: str, payload: LLMSettingsPayload, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(SubtitleTrack)
        .where(SubtitleTrack.asset_id == asset_id)
        .where(SubtitleTrack.language == "en")
    )
    en_track = result.scalars().first()
    if not en_track:
        raise HTTPException(status_code=404, detail="English subtitles not found")
    
    translate_subtitles.delay(asset_id, en_track.file_path, payload.model_dump())
    return {"message": "Translation started"}

@router.get("/{asset_id}", response_model=List[SubtitleTrackSchema])
async def list_subtitles(asset_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(SubtitleTrack).where(SubtitleTrack.asset_id == asset_id))
    return result.scalars().all()

@router.get("/content/{track_id}")
async def get_subtitle_content(track_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(SubtitleTrack).where(SubtitleTrack.id == track_id))
    track = result.scalars().first()
    if not track:
        raise HTTPException(status_code=404, detail="Track not found")
    
    with open(track.file_path, "r", encoding="utf-8") as f:
        return {"content": f.read()}

class SubtitleUpdate(BaseModel):
    content: str

@router.put("/content/{track_id}")
async def update_subtitle_content(track_id: str, payload: SubtitleUpdate, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(SubtitleTrack).where(SubtitleTrack.id == track_id))
    track = result.scalars().first()
    if not track:
        raise HTTPException(status_code=404, detail="Track not found")
    
    with open(track.file_path, "w", encoding="utf-8") as f:
        f.write(payload.content)
    
    return {"message": "Updated successfully"}
