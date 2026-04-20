from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from pydantic import BaseModel
from typing import List, Optional
import os
import uuid

from ..core.db import get_db
from ..core.config import settings

router = APIRouter(prefix="/batch", tags=["batch"])

VIDEO_EXTENSIONS = {'.mp4', '.mov', '.avi', '.mkv', '.webm', '.flv', '.wmv', '.m4v'}


class FolderScanRequest(BaseModel):
    folder_path: str


class VideoFileInfo(BaseModel):
    path: str
    name: str
    size: int
    has_srt: bool
    srt_path: Optional[str] = None


class BatchJobRequest(BaseModel):
    folder_path: str
    profile: dict  # EditorProfile serialized from frontend
    videos: List[str]  # list of video file paths to process


class BatchJobStatus(BaseModel):
    job_id: str
    total: int
    completed: int
    failed: int
    status: str  # 'pending' | 'processing' | 'completed' | 'failed'
    results: List[dict]


# In-memory batch job tracker (simple approach; could be DB-backed for persistence)
_batch_jobs: dict = {}


@router.post("/scan-folder", response_model=List[VideoFileInfo])
async def scan_folder(req: FolderScanRequest):
    """Scan a folder for video files and check if SRT files exist alongside them."""
    folder = req.folder_path
    if not os.path.isdir(folder):
        raise HTTPException(status_code=400, detail=f"Folder not found: {folder}")

    videos = []
    for entry in sorted(os.listdir(folder)):
        ext = os.path.splitext(entry)[1].lower()
        if ext not in VIDEO_EXTENSIONS:
            continue
        full_path = os.path.join(folder, entry)
        if not os.path.isfile(full_path):
            continue

        base = os.path.splitext(full_path)[0]
        srt_path = None
        has_srt = False
        for srt_candidate in [f"{base}.srt", f"{base}_en.srt"]:
            if os.path.exists(srt_candidate):
                srt_path = srt_candidate
                has_srt = True
                break

        videos.append(VideoFileInfo(
            path=full_path,
            name=entry,
            size=os.path.getsize(full_path),
            has_srt=has_srt,
            srt_path=srt_path,
        ))

    return videos


@router.post("/start")
async def start_batch(req: BatchJobRequest):
    """Start batch processing: apply profile to each video and export."""
    if not req.videos:
        raise HTTPException(status_code=400, detail="No videos selected")

    job_id = str(uuid.uuid4())
    _batch_jobs[job_id] = {
        "job_id": job_id,
        "total": len(req.videos),
        "completed": 0,
        "failed": 0,
        "status": "processing",
        "results": [],
    }

    from ..worker.tasks import batch_process_video
    for video_path in req.videos:
        batch_process_video.delay(job_id, video_path, req.profile)

    return {"job_id": job_id, "total": len(req.videos)}


@router.get("/status/{job_id}")
async def batch_status(job_id: str):
    """Get batch job status."""
    job = _batch_jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Batch job not found")
    return job


@router.post("/report-progress/{job_id}")
async def report_progress(job_id: str, result: dict):
    """Internal endpoint for Celery tasks to report per-video progress."""
    job = _batch_jobs.get(job_id)
    if not job:
        return {"status": "unknown_job"}

    job["results"].append(result)
    if result.get("status") == "success":
        job["completed"] += 1
    else:
        job["failed"] += 1

    if job["completed"] + job["failed"] >= job["total"]:
        job["status"] = "completed" if job["failed"] == 0 else "completed_with_errors"

    return {"status": "ok"}
