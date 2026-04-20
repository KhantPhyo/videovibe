from sqlalchemy import Column, String, JSON, Boolean, DateTime, ForeignKey
from sqlalchemy.sql import func
import uuid
from ..core.db import Base

class SubtitleTrack(Base):
    __tablename__ = "subtitle_tracks"
    
    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    project_id = Column(String, index=True)
    asset_id = Column(String, ForeignKey("media_assets.id"), nullable=False)
    
    language = Column(String, default="en") # "en", "my", etc.
    file_path = Column(String, nullable=False) # Path to .srt file
    
    is_generated = Column(Boolean, default=True)
    
    # Styling for burn-in
    style_json = Column(JSON, default={
        "font_size": 24,
        "color": "#FFFFFF",
        "blur_bg": {
            "enabled": True,
            "opacity": 0.5,
            "height": 100
        }
    })
    
    created_at = Column(DateTime(timezone=True), server_default=func.now())
