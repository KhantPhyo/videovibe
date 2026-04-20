from fastapi import APIRouter, UploadFile, File, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
import uuid
import shutil
import os
import subprocess
import json
import asyncio
from ..core.db import get_db
from ..core.config import settings
from ..models.media import MediaAsset, AssetType
from ..schemas.media import MediaAsset as MediaAssetSchema
from typing import List

router = APIRouter(prefix="/media", tags=["media"])

async def get_video_metadata(file_path: str):
    try:
        cmd = [
            'ffprobe', 
            '-v', 'quiet', 
            '-print_format', 'json', 
            '-show_format', 
            '-show_streams', 
            file_path
        ]
        # Run ffprobe in a thread to not block the event loop
        loop = asyncio.get_event_loop()
        result = await loop.run_in_executor(
            None, 
            lambda: subprocess.run(cmd, capture_output=True, text=True)
        )
        if result.returncode != 0:
            return None
        return json.loads(result.stdout)
    except Exception:
        return None

def save_upload_file(upload_file: UploadFile, destination: str):
    with open(destination, "wb") as buffer:
        shutil.copyfileobj(upload_file.file, buffer)

@router.post("/upload", response_model=MediaAssetSchema)
async def upload_media(
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db)
):
    file_id = str(uuid.uuid4())
    file_ext = os.path.splitext(file.filename)[1]
    file_name = f"{file_id}{file_ext}"
    file_path = str(settings.UPLOAD_DIR / file_name)
    
    # Use a thread for file writing too
    loop = asyncio.get_event_loop()
    await loop.run_in_executor(None, save_upload_file, file, file_path)
    
    metadata = await get_video_metadata(file_path)
    duration = None
    if metadata and 'format' in metadata:
        duration = float(metadata['format'].get('duration', 0))
    
    asset_type = AssetType.VIDEO 
    if file.content_type.startswith("audio/"):
        asset_type = AssetType.AUDIO

    db_asset = MediaAsset(
        id=file_id,
        name=file.filename,
        type=asset_type,
        original_path=file_path,
        duration=duration,
        metadata_json=metadata or {}
    )
    
    db.add(db_asset)
    await db.commit()
    await db.refresh(db_asset)
    
    # Trigger audio extraction in the background if it's a video
    if asset_type == AssetType.VIDEO:
        from ..worker.tasks import extract_audio
        extract_audio.delay(db_asset.id, file_path)
    
    return db_asset

@router.get("/", response_model=List[MediaAssetSchema])
async def list_media(db: AsyncSession = Depends(get_db)):
    print("Fetching media assets...")
    try:
        result = await db.execute(select(MediaAsset).order_by(MediaAsset.created_at.desc()))
        assets = result.scalars().all()
        print(f"Found {len(assets)} assets")
        return assets
    except Exception as e:
        print(f"Error fetching media: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

from fastapi.responses import FileResponse

@router.get("/file/{asset_id}")
async def get_file(asset_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(MediaAsset).where(MediaAsset.id == asset_id))
    asset = result.scalars().first()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")
    return FileResponse(asset.original_path)

@router.get("/audio/{asset_id}")
async def get_audio_file(asset_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(MediaAsset).where(MediaAsset.id == asset_id))
    asset = result.scalars().first()
    if not asset or not asset.extracted_audio_path:
        raise HTTPException(status_code=404, detail="Audio not found")
    return FileResponse(asset.extracted_audio_path)
