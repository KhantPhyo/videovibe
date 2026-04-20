import ffmpeg
import os
import asyncio
import torch
import gc
from celery import Celery
from .celery_app import celery_app
from ..core.config import settings
from ..core.db import SessionLocal
from ..models.media import MediaAsset
from ..models.subtitles import SubtitleTrack
from ..models.render import RenderJob, RenderStatus
from ..services.subtitle_service import subtitle_service
from ..services.render_service import render_service
from sqlalchemy import select

def sync_update_db(func, *args, **kwargs):
    """Sync wrapper for async database update"""
    try:
        # Try running with asyncio.run() which handles loop lifecycle
        asyncio.run(func(*args, **kwargs))
    except RuntimeError:
        # Fallback if a loop is already running or other loop issues
        try:
            loop = asyncio.get_event_loop()
            if loop.is_closed():
                loop = asyncio.new_event_loop()
                asyncio.set_event_loop(loop)
            
            if loop.is_running():
                # If running, we might be in a thread with a loop (less likely in Celery)
                # We'll use a new loop in a separate thread to stay synchronous
                import threading
                result = []
                def run_in_new_loop():
                    new_loop = asyncio.new_event_loop()
                    try:
                        res = new_loop.run_until_complete(func(*args, **kwargs))
                        result.append(res)
                    finally:
                        new_loop.close()
                thread = threading.Thread(target=run_in_new_loop)
                thread.start()
                thread.join()
            else:
                loop.run_until_complete(func(*args, **kwargs))
        except Exception as e:
            print(f"Fallback sync_update_db failed: {e}")
            # Final attempt with a completely fresh loop
            new_loop = asyncio.new_event_loop()
            try:
                new_loop.run_until_complete(func(*args, **kwargs))
            finally:
                new_loop.close()

async def async_update_media_audio(asset_id: str, audio_path: str):
    async with SessionLocal() as session:
        result = await session.execute(select(MediaAsset).where(MediaAsset.id == asset_id))
        asset = result.scalars().first()
        if asset:
            asset.extracted_audio_path = audio_path
            await session.commit()

async def async_create_subtitle_track(asset_id: str, srt_path: str, language: str):
    async with SessionLocal() as session:
        # Check if track exists to update or create
        result = await session.execute(
            select(SubtitleTrack)
            .where(SubtitleTrack.asset_id == asset_id)
            .where(SubtitleTrack.language == language)
        )
        track = result.scalars().first()
        if track:
            track.file_path = srt_path
        else:
            track = SubtitleTrack(
                asset_id=asset_id,
                file_path=srt_path,
                language=language
            )
            session.add(track)
        await session.commit()

async def async_update_render_status(job_id: str, status: RenderStatus, progress: float = 0.0, output_path: str = None, error: str = None):
    async with SessionLocal() as session:
        result = await session.execute(select(RenderJob).where(RenderJob.id == job_id))
        job = result.scalars().first()
        if job:
            job.status = status
            job.progress = progress
            if output_path: job.output_path = output_path
            if error: job.error_message = error
            await session.commit()

@celery_app.task(name="app.worker.tasks.extract_audio")
def extract_audio(asset_id: str, video_path: str):
    audio_file_name = f"{asset_id}.mp3"
    audio_path = str(settings.AUDIO_DIR / audio_file_name)
    try:
        (
            ffmpeg
            .input(video_path)
            .output(audio_path, vn=None, acodec='libmp3lame')
            .overwrite_output()
            .run(quiet=True)
        )
        sync_update_db(async_update_media_audio, asset_id, audio_path)
        return {"status": "success", "audio_path": audio_path}
    except Exception as e:
        return {"status": "error", "message": str(e)}

@celery_app.task(bind=True, name="app.worker.tasks.generate_subtitles")
def generate_subtitles(self, asset_id: str, audio_path: str, language: str = "en", original_video_path: str = None):
    """
    Generate English subtitles using WhisperX.
    Uses 'bind=True' to allow self.update_state for progress tracking.

    SRT Caching: Before running WhisperX, checks if an .srt file already
    exists alongside the original video file. If found, uses it directly.
    """
    self.update_state(state='PROGRESS', meta={'progress': 0.1, 'message': 'Checking for cached SRT...'})

    try:
        # SRT caching: check if .srt exists next to the original video
        video_path = original_video_path or audio_path
        if video_path:
            base_no_ext = os.path.splitext(video_path)[0]
            for srt_candidate in [
                f"{base_no_ext}.srt",
                f"{base_no_ext}_{language}.srt",
            ]:
                if os.path.exists(srt_candidate) and os.path.getsize(srt_candidate) > 10:
                    print(f"Found cached SRT: {srt_candidate}")
                    # Copy to subtitle dir
                    import shutil
                    dest_srt = str(settings.SUBTITLE_DIR / f"{asset_id}_{language}.srt")
                    shutil.copy2(srt_candidate, dest_srt)
                    sync_update_db(async_create_subtitle_track, asset_id, dest_srt, language)
                    return {"status": "success", "srt_path": dest_srt, "cached": True}

        # Important: Clear CUDA cache before starting
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
            gc.collect()

        self.update_state(state='PROGRESS', meta={'progress': 0.3, 'message': 'Transcribing audio...'})
        srt_path = subtitle_service.transcribe(audio_path, asset_id, language)

        self.update_state(state='PROGRESS', meta={'progress': 0.9, 'message': 'Saving SRT...'})
        sync_update_db(async_create_subtitle_track, asset_id, srt_path, language)

        return {"status": "success", "srt_path": srt_path}
    except Exception as e:
        # Log error specifically for SIGSEGV debugging
        print(f"CRITICAL ERROR in generate_subtitles: {str(e)}")
        return {"status": "error", "message": str(e)}
    finally:
        # Ensure cleanup
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        gc.collect()

@celery_app.task(bind=True, name="app.worker.tasks.translate_subtitles")
def translate_subtitles(self, asset_id: str, source_srt_path: str, llm_settings: dict = None):
    self.update_state(state='PROGRESS', meta={'progress': 0.2, 'message': 'Starting translation...'})
    try:
        srt_path = subtitle_service.translate_to_myanmar(source_srt_path, asset_id, llm_settings)
        sync_update_db(async_create_subtitle_track, asset_id, srt_path, "my")
        return {"status": "success", "srt_path": srt_path}
    except Exception as e:
        return {"status": "error", "message": str(e)}

@celery_app.task(name="app.worker.tasks.batch_process_video")
def batch_process_video(batch_job_id: str, video_path: str, profile: dict):
    """
    Process a single video as part of a batch job:
    1. Check for existing SRT (cache)
    2. Generate SRT if needed (WhisperX)
    3. Translate if configured
    4. Build timeline JSON from profile settings
    5. Render via ffmpeg
    """
    import shutil
    import uuid
    import httpx

    video_name = os.path.basename(video_path)
    base_no_ext = os.path.splitext(video_path)[0]
    asset_id = str(uuid.uuid4())[:8]
    export_name = f"{os.path.splitext(video_name)[0]}_exported.mp4"
    export_folder = os.path.dirname(video_path)
    export_path = os.path.join(export_folder, export_name)

    try:
        print(f"[BATCH] Processing: {video_name}")

        # 1. Get video duration via ffprobe
        import subprocess, json as jsonlib
        probe_cmd = ['ffprobe', '-v', 'quiet', '-print_format', 'json', '-show_format', video_path]
        probe_result = subprocess.run(probe_cmd, capture_output=True, text=True)
        duration = 10.0
        if probe_result.returncode == 0:
            probe_data = jsonlib.loads(probe_result.stdout)
            duration = float(probe_data.get('format', {}).get('duration', 10))

        # 2. Extract audio
        audio_path = str(settings.TEMP_DIR / f"{asset_id}.mp3")
        try:
            ffmpeg.input(video_path).output(audio_path, vn=None, acodec='libmp3lame').overwrite_output().run(quiet=True)
        except Exception as e:
            print(f"[BATCH] Audio extraction failed: {e}")
            audio_path = None

        # 3. Handle SRT - check cache first
        srt_path = None
        for srt_candidate in [f"{base_no_ext}.srt", f"{base_no_ext}_en.srt"]:
            if os.path.exists(srt_candidate) and os.path.getsize(srt_candidate) > 10:
                srt_path = srt_candidate
                print(f"[BATCH] Using cached SRT: {srt_path}")
                break

        if not srt_path and audio_path:
            print(f"[BATCH] Generating SRT with WhisperX...")
            try:
                if torch.cuda.is_available():
                    torch.cuda.empty_cache()
                    gc.collect()
                srt_path = subtitle_service.transcribe(audio_path, asset_id, "en")
            except Exception as e:
                print(f"[BATCH] Transcription failed: {e}")

        # 4. Translate if LLM settings provided
        my_srt_path = None
        llm = profile.get('llmSettings')
        if srt_path and llm and llm.get('apiKey'):
            try:
                print(f"[BATCH] Translating to Myanmar...")
                my_srt_path = subtitle_service.translate_to_myanmar(srt_path, asset_id, llm)
            except Exception as e:
                print(f"[BATCH] Translation failed: {e}")

        # 5. Build timeline JSON from profile
        sub_style = profile.get('subtitleStyle', {})
        # Use Myanmar SRT if available, else English
        active_srt = my_srt_path or srt_path

        # Store SRT in subtitle dir and create a fake track ID for rendering
        sub_track_id = None
        if active_srt:
            dest_srt = str(settings.SUBTITLE_DIR / f"{asset_id}_batch.srt")
            shutil.copy2(active_srt, dest_srt)
            sub_track_id = f"batch_{asset_id}"
            # Create DB record so render service can find it
            sync_update_db(async_create_subtitle_track, asset_id, dest_srt, "batch")

            # Read back the track ID from DB
            async def get_track_id():
                async with SessionLocal() as session:
                    from sqlalchemy import select as sel
                    res = await session.execute(
                        sel(SubtitleTrack).where(SubtitleTrack.asset_id == asset_id).where(SubtitleTrack.language == "batch")
                    )
                    t = res.scalars().first()
                    return t.id if t else None
            sub_track_id = asyncio.run(get_track_id())

        sub_style['activeSubtitleTrackId'] = sub_track_id
        sub_style['version'] = 1

        # Build overlay track
        overlay_clips = []
        ov = profile.get('overlay', {})
        ov_asset_id = ov.get('assetId')
        if ov_asset_id:
            overlay_clips.append({
                'id': f'ov_{asset_id}',
                'assetId': ov_asset_id,
                'type': 'video',
                'startTime': 0,
                'duration': duration,
                'sourceStart': 0,
                'trackId': 'v2',
                'effects': [],
                'properties': {
                    'x': ov.get('x', 0),
                    'y': ov.get('y', 0),
                    'scale': ov.get('scale', 0.4),
                    'opacity': ov.get('opacity', 1),
                    'volume': 0,
                    'rotation': 0,
                    'chromaKey': ov.get('chromaKey', {}),
                },
            })

        # Store as a temp media asset for render service to find the file
        async def create_temp_asset():
            async with SessionLocal() as session:
                asset = MediaAsset(
                    id=asset_id,
                    name=video_name,
                    type='video',
                    original_path=video_path,
                    duration=duration,
                    metadata_json={},
                )
                session.add(asset)
                await session.commit()
        sync_update_db(create_temp_asset)

        timeline_json = {
            'aspectRatio': profile.get('aspectRatio', '9:16'),
            'resolution': profile.get('resolution', '1080p'),
            'tracks': [
                {'id': 'v2', 'type': 'video', 'name': 'Overlay', 'clips': overlay_clips},
                {
                    'id': 'v1', 'type': 'video', 'name': 'Video 1',
                    'clips': [{
                        'id': f'main_{asset_id}',
                        'assetId': asset_id,
                        'type': 'video',
                        'startTime': 0,
                        'duration': duration,
                        'sourceStart': 0,
                        'trackId': 'v1',
                        'effects': profile.get('defaultEffects', []),
                        'properties': {'x': 0, 'y': 0, 'scale': 1, 'opacity': 1, 'volume': 1, 'rotation': 0},
                    }],
                },
                {'id': 'a1', 'type': 'audio', 'name': 'Audio 1', 'clips': []},
                {
                    'id': 'sub1', 'type': 'subtitle', 'name': 'Subtitles',
                    'clips': [],
                    'subtitleStyle': sub_style,
                },
            ],
        }

        # 6. Render
        render_job_id = f"batch_{asset_id}"
        output = asyncio.run(render_service.render_timeline(render_job_id, timeline_json))

        # Move export to source folder
        if os.path.exists(output):
            shutil.move(output, export_path)

        print(f"[BATCH] Done: {export_path}")

        # Report success back
        try:
            import requests
            requests.post(
                f"http://localhost:8000/api/v1/batch/report-progress/{batch_job_id}",
                json={"status": "success", "video": video_name, "output": export_path},
                timeout=5,
            )
        except Exception:
            pass

        return {"status": "success", "output": export_path}

    except Exception as e:
        import traceback
        traceback.print_exc()
        print(f"[BATCH] FAILED: {video_name} — {e}")

        try:
            import requests
            requests.post(
                f"http://localhost:8000/api/v1/batch/report-progress/{batch_job_id}",
                json={"status": "error", "video": video_name, "error": str(e)},
                timeout=5,
            )
        except Exception:
            pass

        return {"status": "error", "message": str(e)}
    finally:
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        gc.collect()


@celery_app.task(name="app.worker.tasks.render_video")
def render_video(job_id: str, timeline_json: dict):
    sync_update_db(async_update_render_status, job_id, RenderStatus.PROCESSING, progress=0.1)
    
    try:
        # Use asyncio.run for robust loop management
        output_path = asyncio.run(render_service.render_timeline(job_id, timeline_json))
        
        sync_update_db(async_update_render_status, job_id, RenderStatus.COMPLETED, progress=1.0, output_path=output_path)
        return {"status": "success", "output_path": output_path}
    except Exception as e:
        sync_update_db(async_update_render_status, job_id, RenderStatus.FAILED, error=str(e))
        return {"status": "error", "message": str(e)}
