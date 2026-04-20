import os
# --- ULTIMATE PyTorch 2.6+ FIX ---
os.environ["TORCH_FORCE_WEIGHTS_ONLY_LOAD"] = "0"

import torch
# Monkeypatch torch.load globally
_original_load = torch.load
def _patched_load(*args, **kwargs):
    kwargs['weights_only'] = False
    return _original_load(*args, **kwargs)
torch.load = _patched_load

from celery import Celery
from ..core.config import settings

celery_app = Celery(
    "videovibe_tasks",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
    include=["app.worker.tasks"]
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    worker_pool='solo',
)
