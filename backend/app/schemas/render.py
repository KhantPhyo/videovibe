from pydantic import BaseModel, ConfigDict
from datetime import datetime
from typing import Optional, Dict, Any

class RenderJobCreate(BaseModel):
    project_id: str
    timeline_json: Dict[str, Any]

class RenderJob(BaseModel):
    id: str
    project_id: str
    status: str
    progress: float
    output_path: Optional[str] = None
    error_message: Optional[str] = None
    created_at: datetime
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)
