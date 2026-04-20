from pydantic import BaseModel, ConfigDict
from datetime import datetime
from typing import Optional, Dict, Any

class SubtitleTrackBase(BaseModel):
    asset_id: str
    language: str
    is_generated: bool = True
    style_json: Optional[Dict[str, Any]] = None

class SubtitleTrack(SubtitleTrackBase):
    id: str
    file_path: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
