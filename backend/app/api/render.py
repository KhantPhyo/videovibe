from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
import uuid
from ..core.db import get_db
from ..models.render import RenderJob, RenderStatus
from ..schemas.render import RenderJob as RenderJobSchema, RenderJobCreate
from ..worker.tasks import render_video

router = APIRouter(prefix="/render", tags=["render"])

@router.post("/", response_model=RenderJobSchema)
async def create_render_job(
    payload: RenderJobCreate,
    db: AsyncSession = Depends(get_db)
):
    job_id = str(uuid.uuid4())
    db_job = RenderJob(
        id=job_id,
        project_id=payload.project_id,
        timeline_json=payload.timeline_json,
        status=RenderStatus.PENDING
    )
    db.add(db_job)
    await db.commit()
    await db.refresh(db_job)
    
    # Trigger Celery task
    render_video.delay(job_id, payload.timeline_json)
    
    return db_job

@router.get("/{job_id}", response_model=RenderJobSchema)
async def get_render_status(job_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(RenderJob).where(RenderJob.id == job_id))
    job = result.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job

@router.get("/download/{job_id}")
async def download_rendered_video(job_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(RenderJob).where(RenderJob.id == job_id))
    job = result.scalars().first()
    if not job or job.status != RenderStatus.COMPLETED or not job.output_path:
        raise HTTPException(status_code=404, detail="File not ready or job failed")
    
    if not os.path.exists(job.output_path):
        raise HTTPException(status_code=404, detail="File missing on server")
        
    return FileResponse(job.output_path, filename=f"videovibe_export_{job_id[:8]}.mp4")

import os
