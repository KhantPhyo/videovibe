from pydantic import BaseModel, ConfigDict
from datetime import datetime
from typing import Optional, Dict, Any
from enum import Enum

class AssetType(str, Enum):
    VIDEO = "video"
    AUDIO = "audio"
    IMAGE = "image"

class MediaAssetBase(BaseModel):
    name: str
    type: AssetType
    project_id: Optional[str] = None

class MediaAssetCreate(MediaAssetBase):
    original_path: str
    duration: Optional[float] = None
    metadata_json: Optional[Dict[str, Any]] = {}

class MediaAsset(MediaAssetBase):
    id: str
    original_path: str
    extracted_audio_path: Optional[str] = None
    duration: Optional[float] = None
    metadata_json: Dict[str, Any]
    created_at: datetime
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)
