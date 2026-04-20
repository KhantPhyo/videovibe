# VideoVibe

**Web-based video editor with a local AI subtitle workflow.**
Upload a video, get word-aligned subtitles from WhisperX, translate them to Myanmar (or any language) with a local or cloud LLM, style them with blur-frame backgrounds, layer overlays, and export — all from your browser, all running on your own machine.

![preview](preview.png)

---

## ✨ Features

- **Multi-track timeline** — V1 (base), V2 (overlay w/ chroma-key), A1 (audio), Subtitles
- **Drag-and-drop media import** with automatic MP3 extraction
- **Interactive editing** — Split, Trim, Delete, Move clips
- **AI Subtitles** (local) — WhisperX `large-v3` with word-level alignment + optional speaker diarization
- **AI Translation** — English → Myanmar (or any pair) via **LM Studio**, **Google Gemini**, or **OpenAI**
- **Myanmar-safe shaping** — Pillow + libraqm (HarfBuzz) PNG overlay pipeline, not libass, so clusters like `အဖေက` stay intact
- **60+ effects** — video filters, transitions, text animations, audio filters (see [`CORE_SPECIFICATION.md`](CORE_SPECIFICATION.md))
- **Profiles** — save aspect/resolution/effects/subtitle style/overlay/language as a named profile; apply in one click
- **Batch folder automation** — point at a folder, it processes every video through your selected profile
- **SRT caching** — transcription result is saved next to the source, re-runs are instant
- **FFmpeg export** — single transparent MOV for subtitles → 1 overlay filter (fast even with 100+ cues)

---

## 🧰 Project layout

```
videovibe/
├── backend/          FastAPI + Celery + WhisperX + FFmpeg
│   ├── app/          routers, services, Celery tasks, models
│   ├── storage/      uploads / audio / subtitles / temp / exports  (git-ignored)
│   ├── main.py       uvicorn entry
│   ├── .env.example  copy to .env, fill in HF_TOKEN
│   └── requirements.txt
├── frontend/         React 19 + Vite + Tailwind v4 + Zustand
│   └── src/          components, stores, api
├── start.sh          one-command launcher (Redis + backend + Celery + Vite)
└── CORE_SPECIFICATION.md
```

---

## ✅ Prerequisites (all OSes)

| Tool | Minimum | Why |
|------|---------|-----|
| Python | 3.11 | WhisperX + pydantic v2 |
| Node.js | 20 LTS | Vite 8 / React 19 |
| Redis | 7.x | Celery broker |
| FFmpeg | 6.x with libraqm/HarfBuzz | Rendering + Myanmar text shaping |
| Git | any | cloning |

> **Myanmar text:** the Pillow wheel on PyPI is built **with libraqm** on most platforms, so no extra step is needed. If your exported subtitles look broken (letters reordered), reinstall Pillow from source after installing libraqm via your system package manager.

---

## 💻 Installation guide

### macOS (Apple Silicon & Intel)

```bash
# 1. System deps via Homebrew
brew install python@3.11 node redis ffmpeg git
brew services start redis          # keep Redis running in the background

# 2. Clone
git clone https://github.com/KhantPhyo/videovibe.git
cd videovibe

# 3. Backend
cd backend
python3.11 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
cp .env.example .env                # then edit .env — see "Tokens" below
cd ..

# 4. Frontend
cd frontend
npm install
cd ..

# 5. Run everything
chmod +x start.sh
./start.sh
```

Open **http://localhost:5173**.

---

### Linux (Ubuntu / Debian)

```bash
# 1. System deps
sudo apt update
sudo apt install -y python3.11 python3.11-venv python3-pip \
                    nodejs npm redis-server ffmpeg git \
                    libraqm-dev libharfbuzz-dev libfribidi-dev

sudo systemctl enable --now redis-server

# 2. Clone
git clone https://github.com/KhantPhyo/videovibe.git
cd videovibe

# 3. Backend
cd backend
python3.11 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
cp .env.example .env                # then edit .env
cd ..

# 4. Frontend
cd frontend
npm install
cd ..

# 5. Run
chmod +x start.sh
./start.sh
```

> **GPU (optional):** If you have an NVIDIA GPU, install CUDA 12 drivers + cuDNN, then reinstall PyTorch from <https://pytorch.org/get-started/locally/>. WhisperX auto-detects CUDA.

---

### Windows 10 / 11

**Recommended: WSL 2 (Ubuntu)** — follow the Linux guide inside WSL. It's the smoothest path because WhisperX + pyannote ship Linux wheels first.

If you prefer **native Windows**:

```powershell
# 1. Install system deps (PowerShell, admin)
winget install Python.Python.3.11
winget install OpenJS.NodeJS.LTS
winget install Git.Git
winget install Gyan.FFmpeg                # adds ffmpeg to PATH
winget install Redis.Redis                # or use Memurai: https://www.memurai.com

# 2. Clone
git clone https://github.com/KhantPhyo/videovibe.git
cd videovibe

# 3. Backend
cd backend
py -3.11 -m venv venv
venv\Scripts\activate
python -m pip install --upgrade pip
pip install -r requirements.txt
copy .env.example .env                   # then edit .env
cd ..

# 4. Frontend
cd frontend
npm install
cd ..
```

**Run on Windows** (4 separate PowerShell tabs — `start.sh` is bash-only):

```powershell
# Tab 1 — Redis (skip if already running as a service)
redis-server

# Tab 2 — Backend
cd backend
venv\Scripts\activate
python main.py

# Tab 3 — Celery worker
cd backend
venv\Scripts\activate
celery -A app.worker.celery_app worker --loglevel=info --pool=solo

# Tab 4 — Frontend
cd frontend
npm run dev
```

> `--pool=solo` is required on native Windows because Celery's default `prefork` pool doesn't work there.

Open **http://localhost:5173**.

---

## 🔑 Tokens & API keys — where they go

VideoVibe uses two kinds of credentials. **Neither is stored in source code.** The placeholders you see (`xxxx…`, `sk-…`, `AIza…`) are stand-ins you must replace with your own.

### 1. `HF_TOKEN` (HuggingFace) — only for Speaker Diarization

File: **`backend/.env`** (copied from `backend/.env.example`)

```
HF_TOKEN=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

**How to get one and put it in:**
1. Sign up at <https://huggingface.co>
2. <https://huggingface.co/settings/tokens> → **New token → Read access** → copy the `hf_…` string
3. **Accept the licenses** (one-click, while logged in) on both model pages:
   - <https://huggingface.co/pyannote/speaker-diarization-3.1>
   - <https://huggingface.co/pyannote/segmentation-3.0>
4. Open `backend/.env` and replace `xxxxxxxx…` with your real token:
   ```
   HF_TOKEN=hf_YourRealTokenHere
   ```
5. Restart the backend + Celery worker (re-run `./start.sh`, or kill the two tabs and start them again).

Don't need speaker labels? Leave the `HF_TOKEN` line as the placeholder or delete it — WhisperX still transcribes.

### 2. LLM API key (Translation) — entered in the UI, not a file

The translator calls one of three providers. You set this **inside the app** — nothing to edit on disk.

1. Open <http://localhost:5173>
2. Select a video → open **Subtitle Settings** (right panel) → **Translate**
3. Pick a provider:

   | Provider | What to paste | Where to get it |
   |----------|---------------|-----------------|
   | **LM Studio** (local, free) | Base URL, usually `http://localhost:1234/v1` | Install <https://lmstudio.ai>, load a Qwen/Gemma model, click **Start Server** |
   | **Google Gemini** | `AIza…` API key | <https://aistudio.google.com/app/apikey> |
   | **OpenAI** | `sk-…` API key | <https://platform.openai.com/api-keys> |

4. Click **Save**. The key is stored in your browser's **localStorage**, tied to the active profile — never uploaded to any server of ours.
5. To change or remove later: same panel → clear the field → **Save**, or delete the profile from **Media Library → Profiles**.

---

## 🚀 Daily use (macOS / Linux / WSL)

After first-time install:

```bash
./start.sh
```

This script:
1. Ensures Redis is running (starts it via `brew services` if available, else `redis-server` in background)
2. Launches FastAPI on `:8000` (logs → `.run-logs/backend.log`)
3. Launches Celery worker (logs → `.run-logs/celery.log`)
4. Launches Vite dev server on `:5173` (logs → `.run-logs/frontend.log`)
5. Tails all three logs so you can see everything in one terminal
6. **Ctrl+C** stops all three cleanly

---

## 🧪 Health check

- Backend root: <http://localhost:8000>
- Backend health: <http://localhost:8000/api/v1/health>
- OpenAPI docs: <http://localhost:8000/docs>
- Frontend: <http://localhost:5173>
- Redis: `redis-cli ping` → `PONG`

---

## 🐞 Troubleshooting

| Symptom | Fix |
|---------|-----|
| `ModuleNotFoundError: No module named 'srt'` | You forgot `source venv/bin/activate` before running the backend / Celery command |
| Celery worker hangs on Windows | Use `--pool=solo` |
| WhisperX fails loading weights on PyTorch ≥ 2.6 | Already handled in `backend/main.py` via `torch.load` monkey-patch — don't remove it |
| Myanmar letters reordered in export | Reinstall Pillow from source with libraqm: `pip uninstall pillow && pip install --no-binary :all: pillow` |
| `redis-cli ping` → connection refused | `brew services start redis` / `sudo systemctl start redis-server` / start `redis-server.exe` |
| Port 8000 or 5173 already in use | Stop other servers, or change port in `backend/main.py` / `frontend/vite.config.ts` |
| Diarization step errors with `401` | Your `HF_TOKEN` is missing, or you didn't accept the pyannote license pages |
| Translation returns 401/403 | Wrong or missing API key in UI — re-enter under Subtitle → Translate → Save |

Logs live under `.run-logs/` — `tail -f .run-logs/celery.log` is your friend.

---

## 📐 Architecture (quick)

```
Browser  ──  Vite (5173)  ──────────┐
                                    ▼
                           FastAPI (8000)
                           ├── /media        upload, extract audio
                           ├── /subtitles    enqueue WhisperX / translate
                           ├── /render       enqueue export
                           └── /batch        folder automation
                                    │
                                    ▼
                              Redis (6379)  ◄── Celery worker
                                                ├── WhisperX (large-v3)
                                                ├── LLM translate
                                                └── FFmpeg render
                                                     └── Pillow+libraqm PNG subs
```

---

## 🔤 Myanmar font (bundled)

Padauk Regular/Bold fonts are bundled in `backend/storage/fonts/` under the SIL Open Font License (see `OFL.txt`). The FFmpeg/Pillow render pipeline references them directly — no extra step.

---

## 📜 Version

**v1.0** — first public release.

See [`CORE_SPECIFICATION.md`](CORE_SPECIFICATION.md) for the full effects catalogue and parameter ranges.

---

## ⚖️ License

MIT for the application code. Bundled Padauk font is under the SIL Open Font License 1.1 (see `backend/storage/fonts/OFL.txt`).
