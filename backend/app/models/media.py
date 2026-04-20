from sqlalchemy import Column, String, JSON, Boolean, DateTime, Enum, Float, UUID
from sqlalchemy.sql import func
import uuid
import enum
from ..core.db import Base

class AssetType(str, enum.Enum):
    VIDEO = "video"
    AUDIO = "audio"
    IMAGE = "image"

class MediaAsset(Base):
    __tablename__ = "media_assets"
    
    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    project_id = Column(String, index=True) # For future multi-project support
    name = Column(String, nullable=False)
    type = Column(String, nullable=False) # AssetType
    
    original_path = Column(String, nullable=False)
    extracted_audio_path = Column(String, nullable=True) # Path to extracted MP3
    
    duration = Column(Float, nullable=True)
    metadata_json = Column(JSON, default={})
    
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())
