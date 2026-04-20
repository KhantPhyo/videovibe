from sqlalchemy import Column, String, JSON, Float, DateTime, Enum, ForeignKey
from sqlalchemy.sql import func
import uuid
import enum
from ..core.db import Base

class RenderStatus(str, enum.Enum):
    PENDING = "pending"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"

class RenderJob(Base):
    __tablename__ = "render_jobs"
    
    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    project_id = Column(String, index=True)
    
    status = Column(String, default=RenderStatus.PENDING)
    progress = Column(Float, default=0.0)
    
    output_path = Column(String, nullable=True)
    error_message = Column(String, nullable=True)
    
    # Store the timeline state at the moment of export
    timeline_json = Column(JSON, nullable=False)
    
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())
