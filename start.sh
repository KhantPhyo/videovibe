#!/usr/bin/env bash
# VideoVibe — one-shot launcher
# Starts: Redis (if not running) → FastAPI backend → Celery worker → Vite frontend
# Ctrl+C stops every background process cleanly.

set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"
LOG_DIR="$ROOT/.run-logs"
mkdir -p "$LOG_DIR"

BACKEND_LOG="$LOG_DIR/backend.log"
CELERY_LOG="$LOG_DIR/celery.log"
FRONTEND_LOG="$LOG_DIR/frontend.log"

# --- colors --------------------------------------------------------------
if [ -t 1 ]; then
  C_G="\033[1;32m"; C_Y="\033[1;33m"; C_R="\033[1;31m"; C_B="\033[1;34m"; C_0="\033[0m"
else
  C_G=""; C_Y=""; C_R=""; C_B=""; C_0=""
fi
say()  { printf "${C_B}[videovibe]${C_0} %s\n" "$*"; }
ok()   { printf "${C_G}[ok]${C_0} %s\n" "$*"; }
warn() { printf "${C_Y}[warn]${C_0} %s\n" "$*"; }
die()  { printf "${C_R}[err]${C_0} %s\n" "$*" >&2; exit 1; }

# --- pre-flight ----------------------------------------------------------
[ -f "$BACKEND/venv/bin/activate" ] || die "backend/venv not found. Run: cd backend && python3 -m venv venv && source venv/bin/activate && pip install -r requirements.txt"
[ -f "$BACKEND/main.py" ]            || die "backend/main.py missing"
[ -f "$FRONTEND/package.json" ]      || die "frontend/package.json missing"
command -v redis-cli    >/dev/null 2>&1 || die "redis not installed. Run: brew install redis"
command -v redis-server >/dev/null 2>&1 || die "redis-server not on PATH"
command -v npm          >/dev/null 2>&1 || die "npm not installed"

# --- redis ---------------------------------------------------------------
if redis-cli ping >/dev/null 2>&1; then
  ok "redis already running"
else
  say "starting redis via brew services..."
  if command -v brew >/dev/null 2>&1 && brew services start redis >/dev/null 2>&1; then
    sleep 1
    redis-cli ping >/dev/null 2>&1 && ok "redis started" || die "redis failed to start"
  else
    warn "brew services unavailable; launching redis-server in background"
    nohup redis-server >"$LOG_DIR/redis.log" 2>&1 &
    sleep 1
    redis-cli ping >/dev/null 2>&1 || die "redis-server failed; see $LOG_DIR/redis.log"
    ok "redis started (pid $!)"
  fi
fi

# --- frontend deps -------------------------------------------------------
if [ ! -d "$FRONTEND/node_modules" ]; then
  say "installing frontend deps (first run)..."
  (cd "$FRONTEND" && npm install) || die "npm install failed"
fi

# --- process tracking + cleanup -----------------------------------------
PIDS=()
cleanup() {
  echo
  say "shutting down..."
  for pid in "${PIDS[@]}"; do
    if kill -0 "$pid" 2>/dev/null; then
      # kill the whole process group so uvicorn workers / vite children die too
      kill -TERM "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
    fi
  done
  # give them a moment, then force
  sleep 1
  for pid in "${PIDS[@]}"; do
    kill -0 "$pid" 2>/dev/null && { kill -KILL "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true; }
  done
  ok "stopped. logs kept in $LOG_DIR"
  exit 0
}
trap cleanup INT TERM

# --- backend (FastAPI) ---------------------------------------------------
say "starting FastAPI backend ... (log: $BACKEND_LOG)"
( cd "$BACKEND" && source venv/bin/activate && exec python main.py ) >"$BACKEND_LOG" 2>&1 &
BACKEND_PID=$!
PIDS+=("$BACKEND_PID")
ok "backend pid=$BACKEND_PID"

# --- celery worker -------------------------------------------------------
say "starting Celery worker ... (log: $CELERY_LOG)"
( cd "$BACKEND" && source venv/bin/activate && exec celery -A app.worker.celery_app worker --loglevel=info ) >"$CELERY_LOG" 2>&1 &
CELERY_PID=$!
PIDS+=("$CELERY_PID")
ok "celery pid=$CELERY_PID"

# --- frontend (Vite) -----------------------------------------------------
say "starting Vite frontend ... (log: $FRONTEND_LOG)"
( cd "$FRONTEND" && exec npm run dev ) >"$FRONTEND_LOG" 2>&1 &
FRONTEND_PID=$!
PIDS+=("$FRONTEND_PID")
ok "frontend pid=$FRONTEND_PID"

sleep 2
echo
say "----------------------------------------"
say " backend  : http://localhost:8000"
say " frontend : http://localhost:5173"
say " logs     : tail -f $LOG_DIR/*.log"
say " stop     : Ctrl+C (kills all three)"
say "----------------------------------------"
echo

# --- live log follow -----------------------------------------------------
# Stream all three logs until user hits Ctrl+C or one process exits.
tail -n 0 -F "$BACKEND_LOG" "$CELERY_LOG" "$FRONTEND_LOG" &
TAIL_PID=$!
PIDS+=("$TAIL_PID")

# Wait on the three main services; exit if any of them dies.
while true; do
  for pid in "$BACKEND_PID" "$CELERY_PID" "$FRONTEND_PID"; do
    if ! kill -0 "$pid" 2>/dev/null; then
      warn "process $pid exited — shutting down the rest"
      cleanup
    fi
  done
  sleep 2
done
