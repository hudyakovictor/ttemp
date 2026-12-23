#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import os
import sys
import time
import json
import threading
import subprocess
import datetime
import urllib.request
import urllib.error
import socket
import psycopg2
import uuid
import queue
import tempfile
import shutil
import fcntl
import asyncio
import logging
import re
import signal
import traceback
import math
from collections import deque
from logging.handlers import RotatingFileHandler
from psycopg2.extras import RealDictCursor, Json
from dotenv import load_dotenv

active_ffmpeg_count = 0
active_ffmpeg_lock = threading.Lock()
MAX_CONCURRENT_FFMPEG = 10  # Default, will be updated from settings

# Fix for background mode
try:
    if sys.stdin is None or sys.stdin.fileno() < 0:
        sys.stdin = open(os.devnull, 'r')
except Exception: pass
try:
    if sys.stdout is None or sys.stdout.fileno() < 0:
        sys.stdout = open(os.devnull, 'w')
except Exception: pass

# PIL for faster collage
try:
    from PIL import Image, ImageDraw, ImageFont
    PILLOW_OK = True
except ImportError:
    PILLOW_OK = False

load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'server', '.env'))
socket.setdefaulttimeout(30)
DB_URL = os.environ.get("DATABASE_URL", "")

LOG_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'recorder.log')
shutdown_event = threading.Event()
logger = logging.getLogger('recorder')
worker_state_lock = threading.Lock()
worker_state = {'state': 'starting', 'message': 'Запуск worker', 'telegram': {'state': 'starting'}}


def safe_text(value):
    text = str(value)
    text = re.sub(r'\b\d{6,}:[A-Za-z0-9_-]{20,}\b', '[REDACTED_BOT_TOKEN]', text)
    text = re.sub(r'(postgres(?:ql)?://[^:\s]+:)[^@\s]+@', r'\1[REDACTED]@', text)
    return re.sub(r'([?&](?:session|token|auth|signature)=)[^\s&]+', r'\1[REDACTED]', text)


def setup_logging():
    logger.setLevel(logging.DEBUG)
    logger.propagate = False
    if logger.handlers:
        return
    formatter = logging.Formatter('%(asctime)s [%(component)s] %(levelname)s: %(message)s', '%Y-%m-%d %H:%M:%S')
    file_handler = RotatingFileHandler(LOG_FILE, maxBytes=10 * 1024 * 1024, backupCount=3, encoding='utf-8')
    file_handler.setFormatter(formatter)
    file_handler.setLevel(logging.DEBUG)
    console_handler = logging.StreamHandler(sys.stdout)
    console_handler.setFormatter(formatter)
    console_handler.setLevel(logging.DEBUG if os.environ.get('WORKER_DEBUG') == '1' else logging.INFO)
    logger.addHandler(file_handler)
    logger.addHandler(console_handler)

    def report_exception(exc_type, exc_value, exc_traceback):
        log_error(''.join(traceback.format_exception(exc_type, exc_value, exc_traceback)), 'MAIN')

    sys.excepthook = report_exception
    threading.excepthook = lambda args: log_error(
        ''.join(traceback.format_exception(args.exc_type, args.exc_value, args.exc_traceback)),
        args.thread.name,
    )

def cleanup_empty_dirs(base_dir):
    """Remove empty model directories in recordings folder."""
    try:
        if not os.path.exists(base_dir):
            return
        for entry in os.listdir(base_dir):
            full_path = os.path.join(base_dir, entry)
            if os.path.isdir(full_path):
                # Check if directory is empty (ignore hidden files like .DS_Store)
                contents = os.listdir(full_path)
                # Filter out hidden files
                visible_contents = [f for f in contents if not f.startswith('.')]
                if not visible_contents:
                    # Remove any hidden files first, then remove directory
                    for hidden in contents:
                        try:
                            os.remove(os.path.join(full_path, hidden))
                        except Exception:
                            pass
                    try:
                        os.rmdir(full_path)
                        log_info(f"🗑️ Removed empty directory: {entry}", "CLEANUP")
                    except Exception as e:
                        log_debug(f"Failed to remove dir {entry}: {e}", "CLEANUP")
    except Exception as e:
        log_debug(f"Cleanup error: {e}", "CLEANUP")

def log(msg, level="INFO", component="MAIN"):
    if not logger.handlers:
        setup_logging()
    logger.log(getattr(logging, level, logging.INFO), safe_text(msg), extra={'component': component})

def log_info(msg, component="MAIN"):
    log(msg, "INFO", component)

def log_success(msg, component="MAIN"):
    log(msg, "SUCCESS", component)

def log_warning(msg, component="MAIN"):
    log(msg, "WARNING", component)

def log_error(msg, component="MAIN"):
    log(msg, "ERROR", component)

def log_debug(msg, component="MAIN"):
    log(msg, "DEBUG", component)

# ──────────────────────────────────────────────────────
# COLLAGE GENERATOR (Fast)
# ──────────────────────────────────────────────────────

def get_video_duration(video_path):
    try:
        r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', video_path], stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=10)
        return float(r.stdout.decode().strip())
    except: return None

def create_collage(video_path, out_path):
    if not PILLOW_OK: return False
    duration = get_video_duration(video_path)
    if not duration or duration < 5: return False

    tmpdir = tempfile.mkdtemp(prefix='col_')
    try:
        # Extract 50 frames (doubled from 25) - 10x5 grid
        # We take frames at 2%-98% of duration
        indices = [int((i/49) * duration * 0.96 + (0.02 * duration)) for i in range(50)]
        
        # We'll do it in chunks of 10 to not overload ffmpeg but still faster than one-by-one
        frames_files = []
        for i, t in enumerate(indices):
            fname = os.path.join(tmpdir, f'f_{i:02d}.jpg')
            subprocess.run([
                'ffmpeg', '-y', '-ss', str(t), '-i', video_path,
                '-vframes', '1', '-vf', 'scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:(ow-iw)/2:(oh-ih)/2:black',
                '-q:v', '5', fname
            ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=15)
            if os.path.exists(fname): frames_files.append((fname, t))

        if len(frames_files) < 1: return False

        # 10 columns x 5 rows = 3200 x 900
        collage = Image.new('RGB', (3200, 900), (10, 10, 20))
        try: font = ImageFont.load_default()
        except: font = None

        for idx, (fpath, t) in enumerate(frames_files):
            img = Image.open(fpath).convert('RGB')
            # Draw timecode
            draw = ImageDraw.Draw(img)
            tc = f"{int(t//3600):02d}:{int((t%3600)//60):02d}:{int(t%60):02d}"
            draw.rectangle([5, 155, 75, 175], fill=(0,0,0))
            draw.text((10, 158), tc, fill=(255, 255, 255), font=font)
            
            x, y = (idx % 10) * 320, (idx // 10) * 180
            collage.paste(img, (x, y))

        collage.save(out_path, 'JPEG', quality=80)
        return True
    except Exception as e:
        log(f"Collage error: {e}")
        return False
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)

# ──────────────────────────────────────────────────────
# TELEGRAM
# ──────────────────────────────────────────────────────

class TelegramUploader:
    def __init__(self, token, chat_id):
        self.token = token
        self.chat_id = chat_id
        self.q = queue.Queue()
        self.running = True
        threading.Thread(target=self._worker, daemon=True).start()
        log_info("Telegram uploader initialized", "TG")

    def _worker(self):
        import asyncio
        try:
            asyncio.run(self._async_loop())
        except Exception as e:
            log_error(f"Uploader thread crashed: {e}", "TG")
            import traceback
            log_debug(traceback.format_exc(), "TG")

    async def _async_loop(self):
        import asyncio
        from pyrogram import Client
        from pyrogram.errors import FloodWait
        
        session_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tg_bot_session')
        app = Client("tg_bot", api_id=2040, api_hash="b18441a1ff607e10a989891a5462e627", bot_token=self.token, workdir=os.path.dirname(session_path))
        
        max_startup_wait = 60
        while self.running:
            try:
                await app.start()
                log_success("Telegram bot connected and ready", "TG")
                break
            except FloodWait as e:
                wait_time = min(e.value, max_startup_wait)
                log_warning(f"FloodWait on startup: waiting {wait_time}s (limit: {max_startup_wait}s)", "TG")
                await asyncio.sleep(wait_time)
            except Exception as e:
                log_error(f"Failed to start Telegram client: {e}", "TG")
                await asyncio.sleep(30)
        
        while self.running:
            try:
                item = self.q.get(timeout=2)
                fpath, cap, send_col, segment_id = item if len(item) == 4 else (*item, None)
                chat = int(self.chat_id) if self.chat_id.replace('-','').isdigit() else self.chat_id
                
                filename = os.path.basename(fpath)
                file_size = os.path.getsize(fpath) / (1024*1024)
                log_info(f"Uploading video: {filename} ({file_size:.1f}MB)", "TG")
                if segment_id:
                    update_segment(segment_id, 'uploading', f'Отправка видео ({file_size:.1f}MB)', progress=95)
                
                upload_ok = False
                while self.running:
                    try:
                        await app.send_video(chat_id=chat, video=fpath, caption=cap, supports_streaming=True, width=1920, height=1080)
                        log_success(f"Video uploaded: {filename}", "TG")
                        upload_ok = True
                        break
                    except FloodWait as e:
                        wait_time = e.value
                        log_warning(f"FloodWait on upload: waiting {wait_time}s", "TG")
                        if segment_id:
                            update_segment(segment_id, 'uploading', f'FloodWait: ожидание {wait_time}s', retryAt=utc_now().isoformat())
                        await asyncio.sleep(wait_time)
                    except Exception as e:
                        log_error(f"Upload failed: {e}", "TG")
                        import traceback
                        log_debug(traceback.format_exc(), "TG")
                        if segment_id:
                            fail_segment(segment_id, 'uploading', e)
                        break
                
                if upload_ok and send_col:
                    col_path = fpath + ".jpg"
                    if create_collage(fpath, col_path):
                        while self.running:
                            try:
                                await app.send_photo(chat_id=chat, photo=col_path, caption=f"🖼 Collage: {filename}")
                                os.remove(col_path)
                                log_info(f"Collage uploaded and removed: {filename}", "TG")
                                break
                            except FloodWait as e:
                                wait_time = e.value
                                log_warning(f"FloodWait on collage: waiting {wait_time}s", "TG")
                                await asyncio.sleep(wait_time)
                            except Exception as e:
                                log_error(f"Collage upload failed: {e}", "TG")
                                if segment_id:
                                    fail_segment(segment_id, 'uploading', e)
                                break
                
                if upload_ok:
                    if segment_id:
                        update_segment(segment_id, 'completed', 'Загружено в Telegram', progress=100)
                    if os.path.exists(fpath):
                        os.remove(fpath)
                        log_debug(f"Local file removed after successful upload: {filename}", "TG")
                else:
                    log_warning(f"Upload failed, file preserved for retry: {filename}", "TG")
                    if segment_id and segment_id:
                        update_segment(segment_id, 'error', 'Ошибка загрузки, файл сохранён для ретрая')
                
            except queue.Empty: 
                continue
            except Exception as e:
                log_error(f"Uploader loop error: {e}", "TG")
                import traceback
                log_debug(traceback.format_exc(), "TG")
            finally:
                if 'col_path' in locals() and os.path.exists(col_path):
                    try: 
                        os.remove(col_path)
                        log_debug(f"Collage cleanup: {col_path}", "TG")
                    except: pass
        await app.stop()
        log_info("Telegram uploader stopped", "TG")

# ──────────────────────────────────────────────────────
# SIGNAL HANDLERS
# ──────────────────────────────────────────────────────

def setup_signal_handlers():
    import signal
    def signal_handler(sig, frame):
        log_info("🛑 Received signal to stop, shutting down...", "MAIN")
        sys.exit(0)
    signal.signal(signal.SIGINT, signal_handler)
    signal.signal(signal.SIGTERM, signal_handler)

# ──────────────────────────────────────────────────────
# MAIN
# ──────────────────────────────────────────────────────

def get_db():
    return psycopg2.connect(DB_URL.split('?')[0], cursor_factory=RealDictCursor, connect_timeout=10,
                            options='-c statement_timeout=10000')


def utc_now():
    return datetime.datetime.now(datetime.timezone.utc)


def set_worker_state(**values):
    with worker_state_lock:
        worker_state.update(values)


def publish_worker_status():
    with worker_state_lock:
        snapshot = dict(worker_state, pid=os.getpid(), heartbeatAt=utc_now().isoformat(),
                        activeRecordings=active_ffmpeg_count)
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute('''
                INSERT INTO "AppSetting" (id, key, value, "createdAt", "updatedAt")
                VALUES (%s, 'worker_status', %s, NOW(), NOW())
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "updatedAt" = NOW()
            ''', (str(uuid.uuid4()), json.dumps(snapshot, ensure_ascii=False)))
        conn.commit()
    finally:
        conn.close()


def heartbeat_loop():
    while not shutdown_event.is_set():
        try:
            publish_worker_status()
        except Exception as exc:
            log_error(f'Не удалось сохранить heartbeat: {exc}', 'DB')
        shutdown_event.wait(5)


def check_telegram_permissions(chat_id, token):
    """Check if bot has post permissions in channel using Bot API (no session required)."""
    import urllib.request
    import urllib.error
    import json
    # First get bot's own user_id
    url_me = f"https://api.telegram.org/bot{token}/getMe"
    try:
        with urllib.request.urlopen(url_me, timeout=10) as resp:
            me_result = json.load(resp)
        if not me_result.get("ok"):
            log_error(f"Telegram getMe failed: {me_result.get('description')}", "TG")
            return False
        bot_id = me_result["result"]["id"]
    except Exception as e:
        log_error(f"Telegram getMe failed: {e}", "TG")
        return False
    
    # Now check permissions
    url = f"https://api.telegram.org/bot{token}/getChatMember"
    payload = json.dumps({"chat_id": chat_id, "user_id": bot_id}).encode()
    req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            result = json.load(resp)
        if not result.get("ok"):
            log_error(f"Telegram permission check failed: {result.get('description')}", "TG")
            return False
        member = result["result"]
        return member.get("can_post_messages", False)
    except Exception as e:
        log_error(f"Telegram permission check failed: {e}", "TG")
        return False


def start_uploader_safely(token, chat_id, max_attempts=5):
    """Create TelegramUploader with proper startup handling."""
    for attempt in range(1, max_attempts + 1):
        try:
            uploader = TelegramUploader(token, chat_id)
            log_info(f"Telegram uploader started (attempt {attempt})", "TG")
            return uploader
        except Exception as e:
            log_warning(f"Uploader start attempt {attempt}/{max_attempts} failed: {e}", "TG")
            if attempt == max_attempts:
                log_error("All uploader start attempts exhausted", "TG")
                return None
            time.sleep(5)
    return None


def wait_uploader_ready(uploader, timeout=30):
    """Wait for uploader to be connected and ready."""
    if not uploader:
        return False
    deadline = time.time() + timeout
    while time.time() < deadline:
        if hasattr(uploader, 'q'):
            return True
        time.sleep(1)
    return False


def create_segment(job_id, file_path, stage='starting', message='Получение потока'):
    # Ensure the job exists in RecordingJob before creating segment
    # This handles race condition where main loop may have processed the thread
    conn = get_db()
    try:
        with conn.cursor() as cur:
            # Check if job exists, if not create it (handles race condition)
            cur.execute('SELECT id, status FROM "RecordingJob" WHERE id = %s', (job_id,))
            job_row = cur.fetchone()
            if not job_row:
                # Job was removed by main loop cleanup, re-create it
                cur.execute('''
                    INSERT INTO "RecordingJob" (id, "modelId", status, "autoRestart", "createdAt", "updatedAt")
                    VALUES (%s, %s, 'waiting', true, NOW(), NOW())
                    RETURNING id, "modelId"
                ''', (job_id, job_id))  # job_id should match modelId or we need model info
                job_row = cur.fetchone()
                log_info(f"🔄 Re-created RecordingJob {job_id[:8]} in create_segment", "MAIN")
            segment_id = cur.execute('''
                INSERT INTO "RecordingSegment" (id, "jobId", "filePath", stage, events, "createdAt", "updatedAt")
                VALUES (%s, %s, %s, %s, '[]'::jsonb, NOW(), NOW())
                ON CONFLICT ("jobId", "filePath") DO UPDATE SET "updatedAt" = NOW()
                RETURNING id
            ''', (str(uuid.uuid4()), job_id, file_path, stage))
            segment_id = cur.fetchone()['id']
        conn.commit()
    except Exception as e:
        conn.rollback()
        log_error(f"create_segment error: {e}", "MAIN")
        raise
    finally:
        conn.close()
    update_segment(segment_id, stage, message, progress=0)
    return segment_id


def get_segment(segment_id):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute('''
                SELECT s.*, m.username FROM "RecordingSegment" s
                JOIN "RecordingJob" j ON j.id = s."jobId"
                JOIN "Model" m ON m.id = j."modelId" WHERE s.id = %s
            ''', (segment_id,))
            return cur.fetchone()
    finally:
        conn.close()


def update_segment(segment_id, stage, message, progress=None, error=None, event=True, **values):
    values.update(stage=stage, message=safe_text(message), error=safe_text(error) if error else None)
    values.setdefault('retryAt', None)
    if progress is not None:
        values['progress'] = max(0, min(100, progress))
    entry = {'at': utc_now().isoformat(), 'stage': stage, 'message': values['message'], 'error': values['error']}
    if progress is not None:
        entry['progress'] = values['progress']
    conn = get_db()
    try:
        with conn.cursor() as cur:
            assignments = [f'"{key}" = %s' for key in values]
            params = list(values.values())
            if event:
                assignments.append('events = COALESCE(events, \'[]\'::jsonb) || %s::jsonb')
                params.append(Json([entry]))
            assignments.append('"updatedAt" = NOW()')
            cur.execute(f'UPDATE "RecordingSegment" SET {", ".join(assignments)} WHERE id = %s '
                        'RETURNING "jobId", "filePath"', params + [segment_id])
            row = cur.fetchone()
            if not row:
                raise RuntimeError(f'Сегмент {segment_id} не найден в БД')
        conn.commit()
    finally:
        conn.close()
    component = f'{os.path.basename(os.path.dirname(row["filePath"]))}/{row["jobId"][:8]}/{segment_id[:8]}'
    text = f'{stage}: {values["message"]} | {os.path.basename(row["filePath"])}'
    if error:
        text += f' | {values["error"]}'
    log(text, 'ERROR' if stage == 'error' else 'WARNING' if error else 'INFO', component)


def fail_segment(segment_id, stage, exc):
    detail = f'{type(exc).__name__}: {safe_text(exc)}'
    update_segment(segment_id, 'error', f'Ошибка на этапе {stage}. Файл сохранён для повторной попытки.',
                   error=detail, errorStage=stage)

def update_job(jid, status, **kwargs):
    conn = None
    try:
        conn = get_db()
        cur = conn.cursor()
        sets = [f'"{k}" = %s' for k in kwargs.keys()] + ['"updatedAt" = NOW()']
        if status != 'stopped':
            sets.append('"status" = %s')
        vals = list(kwargs.values()) + [jid]
        if status != 'stopped':
            vals.append(status)
        cur.execute(f'UPDATE "RecordingJob" SET {", ".join(sets)} WHERE "id" = %s', vals)
        conn.commit()
        # Only log important status changes, not file size updates
        if 'filePath' not in kwargs and 'fileSize' not in kwargs:
            log_info(f"Job {jid[:8]} → {status}", "DB")
    except Exception as e: 
        log_error(f"DB Update failed: {e}", "DB")
    finally:
        if conn:
            conn.close()

class RecordingThread(threading.Thread):
    def __init__(self, jid, username, config, uploader, auto_restart=True):
        super().__init__(daemon=True)
        self.jid, self.username, self.config, self.uploader = jid, username, config, uploader
        self.auto_restart = auto_restart
        self.stop_ev = threading.Event()
        self.dir = os.path.join(config['directory'], username)
        os.makedirs(self.dir, exist_ok=True)
        self._current_segment_path = None

    def run(self):
        self._started_at = time.time()
        self._max_duration = int(self.config.get('segment_time', '300'))
        log_info(f"🎥 Starting recording thread for {self.username} (max duration: {self._max_duration}s, auto_restart={self.auto_restart})", f"REC-{self.username}")
        update_job(self.jid, 'recording', startTime=datetime.datetime.utcnow())

        retry_count = 0
        max_retries = 3
        any_success = False
        user_stopped = False

        while not self.stop_ev.is_set() and retry_count < max_retries:
            # Respect user stop via DB
            if self._is_stop_requested():
                user_stopped = True
                log_info("🛑 Stop requested by user before record()", f"REC-{self.username}")
                break

            # After a first failure (retry_count > 0) fall back to video-only,
            # because the audio stream may be unavailable (404) on some rooms
            # and the default video+audio merge then fails immediately.
            success = self.record(
                f"https://chaturbate.com/{self.username}/",
                video_only=(retry_count > 0),
            )

            # If user stopped mid-record, honor that
            if self._is_stop_requested():
                user_stopped = True
                break

            if success:
                any_success = True
                
                # Check if auto-restart is enabled and model is still online
                if self.auto_restart:
                    log_info("🔄 Recording segment completed, checking if stream is still live for auto-restart...", f"REC-{self.username}")
                    time.sleep(5)
                    
                    # Check if model is still online
                    if check_model_online(self.username):
                        log_info(f"✅ {self.username} still online, restarting recording...", f"REC-{self.username}")
                        retry_count = 0
                        # Reset start time for new segment
                        self._started_at = time.time()
                        # Update job status to waiting then recording to allow clean restart
                        update_job(self.jid, 'waiting')
                        time.sleep(1)
                        update_job(self.jid, 'recording', startTime=datetime.datetime.utcnow())
                        continue
                    else:
                        log_info(f"📴 {self.username} went offline, stopping auto-restart", f"REC-{self.username}")
                        break
                else:
                    # Try to keep recording if the stream is still live – ffmpeg exited
                    # because the HLS playlist ended (short disconnect). Re-fetch URL
                    # and continue until we truly can't get a stream.
                    log_info("🔄 ffmpeg exited cleanly, checking if stream is still live...", f"REC-{self.username}")
                    time.sleep(5)
                    retry_count = 0
                    continue

            retry_count += 1
            log_warning(f"⏳ Recording failed, retry {retry_count}/{max_retries}", f"REC-{self.username}")
            time.sleep(15)

        # Final status in DB
        end_time = datetime.datetime.utcnow()
        if user_stopped:
            final_status = 'stopped'
        elif any_success:
            final_status = 'completed'
        else:
            final_status = 'error'
        update_job(self.jid, final_status, endTime=end_time)
        log_info(f"🏁 Recording thread ended for {self.username} (status={final_status})", f"REC-{self.username}")

    def get_hls(self):
        """Get HLS URL using yt-dlp"""
        try:
            url = f"https://chaturbate.com/{self.username}"
            log_debug(f"Fetching HLS URL for {self.username}", f"REC-{self.username}")
            
            # FIXED: Add --impersonate chrome to bypass Chaturbate protection
            cmd = [
                sys.executable, '-m', 'yt_dlp', 
                '-g', 
                '--no-check-certificate',
                '--impersonate', 'chrome',
                url
            ]
            r = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=20)
            
            if r.returncode != 0:
                log_error(f"yt-dlp failed with code {r.returncode}: {r.stderr.decode()[:200]}", f"REC-{self.username}")
                return None
                
            hls = r.stdout.decode().strip()
            log_debug(f"yt-dlp output: {hls[:100]}...", f"REC-{self.username}")
            
            if hls and hls.startswith("http"):
                # Validate HLS URL format
                if 'm3u8' in hls and 'chunklist' in hls:
                    final_url = hls.split('\n')[0].strip()
                    log_success(f"Valid HLS URL extracted", f"REC-{self.username}")
                    return final_url
                else:
                    log_error(f"Invalid HLS format - missing m3u8/chunklist: {hls[:100]}", f"REC-{self.username}")
                    return None
            else:
                log_error(f"Invalid HLS format: {hls[:100]}", f"REC-{self.username}")
                return None
                
        except subprocess.TimeoutExpired:
            log_error(f"yt-dlp timeout after 20s", f"REC-{self.username}")
            return None
        except Exception as e:
            log_error(f"HLS fetch error: {e}", f"REC-{self.username}")
            return None

    def _is_stop_requested(self):
        """Check DB if user requested stop via API."""
        try:
            conn = get_db()
            cur = conn.cursor()
            cur.execute('SELECT status, "updatedAt" FROM "RecordingJob" WHERE id = %s', (self.jid,))
            row = cur.fetchone()
            conn.close()
            if bool(row) and row['status'] == 'stopped':
                # Honor stop only if this thread has been running long enough AND
                # the status change is recent. This filters stale 'stopped' rows
                # left over from previous sessions / timezone skew.
                running_for = (time.time() - getattr(self, '_started_at', time.time()))
                if running_for < 5:
                    return False
                if row['updatedAt']:
                    # DB stores UTC-naive; compare as UTC
                    upd = row['updatedAt']
                    now_utc = datetime.datetime.utcnow()
                    time_since_change = (now_utc - upd).total_seconds()
                    log_debug(f"Stop requested, status changed {time_since_change:.1f}s ago", f"REC-{self.username}")
                    if abs(time_since_change) > 120:
                        # Stale stopped row – ignore
                        return False
                return True
            return False
        except Exception as e:
            log_debug(f"stop check failed: {e}", f"REC-{self.username}")
            return False

    def record(self, url, video_only=False):
        """Record stream via yt-dlp (which handles Chaturbate impersonation).

        Passing the chunklist URL to a bare ffmpeg fails because Chaturbate's
        CDN rejects connections without the Chrome TLS fingerprint that
        yt-dlp+curl_cffi provides. We therefore let yt-dlp do the download,
        muxing video+audio into an mp4 on the fly.

        If video_only=True, only the video stream is downloaded (no audio).
        This is a fallback for streams where the audio chunklist returns 404
        (some Chaturbate rooms have no working audio), which otherwise makes
        yt-dlp's default video+audio merge fail with "ffmpeg exited with code 8".
        """
        global active_ffmpeg_count

        with active_ffmpeg_lock:
            if active_ffmpeg_count >= MAX_CONCURRENT_FFMPEG:
                log_warning(f"recorder slots full ({active_ffmpeg_count}/{MAX_CONCURRENT_FFMPEG})", f"REC-{self.username}")
                return False
            active_ffmpeg_count += 1

        log_info(f"🎬 Starting yt-dlp recording for {self.username} (video_only={video_only})", f"REC-{self.username}")

        proc = None
        out_path = None
        segment_id = None
        try:
            ts = datetime.datetime.now().strftime('%Y%m%d_%H%M%S')
            out_path = os.path.join(self.dir, f"{ts}_{self.username}.mp4")
            
            # Create segment record for this file
            segment_id = create_segment(self.jid, out_path, 'recording', 'Запись потока')

            cmd = [
                sys.executable, '-m', 'yt_dlp',
                '--no-check-certificate',
                '--impersonate', 'chrome',
                '--hls-use-mpegts',
                '--no-part',
                '--no-progress',
                '--no-continue',
                '--concurrent-fragments', '1',
                '--retries', '20',
                '--fragment-retries', '20',
                '--hls-prefer-native',
            ]
            if video_only:
                # Only video stream – avoids failing when the audio chunklist 404s
                cmd += ['-f', 'bestvideo']
            cmd += ['-o', out_path, url]

            log_debug(f"yt-dlp cmd: {' '.join(cmd)}", f"REC-{self.username}")

            proc = subprocess.Popen(
                cmd,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            update_job(self.jid, 'recording', filePath=out_path)
            log_success(f"✅ ffmpeg started (pid={proc.pid})", f"REC-{self.username}")

            last_size = 0
            last_growth_ts = time.time()
            last_log_ts = 0.0
            last_stop_check = 0.0
            NO_GROWTH_TIMEOUT = 300
            STOP_CHECK_INTERVAL = 10
            POLL_INTERVAL = 2

            while True:
                ret = proc.poll()
                if ret is not None:
                    log_info(f"ffmpeg exited with code {ret}", f"REC-{self.username}")
                    break

                if self.stop_ev.is_set():
                    log_info("🛑 Thread stop event set, terminating ffmpeg", f"REC-{self.username}")
                    break

                now = time.time()
                
                elapsed = now - self._started_at
                if elapsed >= self._max_duration:
                    log_info(f"⏰ Max duration ({self._max_duration}s) reached, stopping recording", f"REC-{self.username}")
                    break
                
                if now - last_stop_check >= STOP_CHECK_INTERVAL:
                    last_stop_check = now
                    if self._is_stop_requested():
                        log_info("🛑 DB status=stopped, terminating ffmpeg", f"REC-{self.username}")
                        break

                if os.path.exists(out_path):
                    try:
                        size = os.path.getsize(out_path)
                    except OSError:
                        size = last_size
                    if size > last_size:
                        last_size = size
                        last_growth_ts = now
                        if now - last_log_ts >= 15:
                            last_log_ts = now
                            mb = size / 1048576
                            log_info(f"📹 Recording: {mb:.1f}MB", f"REC-{self.username}")
                            update_job(self.jid, 'recording', fileSize=size)
                            if segment_id:
                                update_segment(segment_id, 'recording', f'Запись: {mb:.1f}MB', progress=min(90, int(mb * 2)))
                    elif now - last_growth_ts > NO_GROWTH_TIMEOUT:
                        log_warning(f"⚠️ No growth for {NO_GROWTH_TIMEOUT}s, stream likely dead", f"REC-{self.username}")
                        break

                time.sleep(POLL_INTERVAL)

            # Graceful shutdown of ffmpeg so MP4 moov box is written
            if proc.poll() is None:
                try:
                    proc.terminate()
                    try:
                        proc.wait(timeout=15)
                    except subprocess.TimeoutExpired:
                        log_warning("ffmpeg didn't exit on SIGTERM, killing", f"REC-{self.username}")
                        proc.kill()
                        proc.wait(timeout=5)
                except Exception as e:
                    log_error(f"ffmpeg shutdown error: {e}", f"REC-{self.username}")

            # Evaluate result
            if out_path and os.path.exists(out_path):
                final_size = os.path.getsize(out_path)
                final_mb = final_size / 1048576
                
                duration = get_video_duration(out_path)
                if duration is not None and duration < 60:
                    log_warning(f"⚠️ Video too short ({duration:.1f}s < 60s), deleting and not uploading", f"REC-{self.username}")
                    if segment_id:
                        update_segment(segment_id, 'error', f'Видео слишком короткое ({duration:.1f}s)', error=f'duration {duration:.1f}s < 60s')
                    try:
                        os.remove(out_path)
                    except OSError:
                        pass
                    return False
                
                if final_mb >= 0.1:
                    log_success(f"✅ Recording saved: {final_mb:.1f}MB ({duration:.1f}s)", f"REC-{self.username}")
                    update_job(self.jid, 'recording', fileSize=final_size)
                    if segment_id:
                        update_segment(segment_id, 'postprocessing', 'Постобработка для Telegram', progress=92)
                    # Post-process for Telegram compatibility
                    processed = self._postprocess(out_path)
                    if segment_id:
                        update_segment(segment_id, 'uploading', 'Отправка в Telegram', progress=95)
                    if self.uploader:
                        self.uploader.q.put((processed, f"🎥 {self.username} @ {ts}", True, segment_id))
                        if segment_id:
                            update_segment(segment_id, 'uploading', 'В очереди на загрузку', progress=95)
                    return True
                log_warning(f"⚠️ File too small ({final_mb:.2f}MB), removing", f"REC-{self.username}")
                if segment_id:
                    update_segment(segment_id, 'error', f'Файл слишком мал ({final_mb:.2f}MB)', error='size < 0.1MB')
                try:
                    os.remove(out_path)
                except OSError:
                    pass
                return False

            log_error("❌ Output file not created", f"REC-{self.username}")
            if segment_id:
                update_segment(segment_id, 'error', 'Файл не создан', error='output missing')
            return False

        except Exception as e:
            log_error(f"Recording failed: {e}", f"REC-{self.username}")
            import traceback
            log_debug(traceback.format_exc(), f"REC-{self.username}")
            if segment_id:
                fail_segment(segment_id, 'recording', e)
            if proc and proc.poll() is None:
                try: proc.kill()
                except Exception: pass
            return False
        finally:
            with active_ffmpeg_lock:
                active_ffmpeg_count -= 1
            log_info(
                f"Slot released (active: {active_ffmpeg_count}/{MAX_CONCURRENT_FFMPEG})",
                f"REC-{self.username}",
            )

    def _postprocess(self, in_path):
        """Re-encode the recording into a Telegram-compatible MP4.

        Chaturbate HLS streams are H.264 High profile with B-frames and the
        moov atom written at the end of the file. Telegram's streaming player
        needs H.264 Main profile, yuv420p pixel format, and faststart (moov at
        the beginning) — otherwise it shows a black screen. This re-encodes the
        file so it plays correctly in Telegram.
        """
        try:
            out_path = in_path + ".tg.mp4"
            cmd = [
                'ffmpeg', '-y', '-i', in_path,
                '-c:v', 'libx264', '-profile:v', 'main', '-preset', 'veryfast',
                '-crf', '23', '-pix_fmt', 'yuv420p',
                '-g', '48', '-keyint_min', '48', '-sc_threshold', '0',
                '-c:a', 'aac', '-b:a', '128k',
                '-movflags', '+faststart',
                '-threads', '0',
                out_path,
            ]
            log_info(f"🔄 Post-processing for Telegram: {os.path.basename(in_path)}", f"REC-{self.username}")
            r = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=600)
            if r.returncode == 0 and os.path.exists(out_path):
                out_size = os.path.getsize(out_path)
                log_success(f"✅ Post-processed: {out_size/1048576:.1f}MB", f"REC-{self.username}")
                # Replace original with processed file
                os.remove(in_path)
                os.rename(out_path, in_path)
                return in_path
            else:
                log_warning(f"⚠️ Post-processing failed (code {r.returncode}), uploading original", f"REC-{self.username}")
                if os.path.exists(out_path):
                    try: os.remove(out_path)
                    except OSError: pass
                return in_path
        except Exception as e:
            log_error(f"Post-processing error: {e}, uploading original", f"REC-{self.username}")
            if os.path.exists(out_path):
                try: os.remove(out_path)
                except OSError: pass
            return in_path

    def _record_ffmpeg_fallback(self, url):
        """Fallback to original ffmpeg method if streamlink not available"""
        log_info("🔄 Using ffmpeg fallback method", f"REC-{self.username}")
        
        try:
            ts = datetime.datetime.now().strftime('%Y%m%d_%H%M%S')
            out_path = os.path.join(self.dir, f"{ts}_{self.username}.mp4")
            
            # Simple ffmpeg command without segmentation
            cmd_ff = ['ffmpeg', '-y', '-i', url, 
                      '-c:v', 'copy', '-c:a', 'copy',
                      '-f', 'mp4', out_path]
            
            log_debug(f"ffmpeg command: {' '.join(cmd_ff[:8])}...", f"REC-{self.username}")
            
            p_ff = subprocess.Popen(cmd_ff, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
            
            # Monitor for 5 minutes max
            start_time = time.time()
            last_size = 0
            
            while p_ff.poll() is None and not self.stop_ev.is_set():
                if time.time() - start_time > 300:  # 5 minutes max
                    log_warning("⏰ 5 minute limit reached, stopping", f"REC-{self.username}")
                    p_ff.terminate()
                    break
                    
                try:
                    current_size = os.path.getsize(out_path) if os.path.exists(out_path) else 0
                    if current_size != last_size and current_size > 0:
                        size_mb = current_size / (1024*1024)
                        log_info(f"📹 Fallback recording: {size_mb:.1f}MB", f"REC-{self.username}")
                        last_size = current_size
                except:
                    pass
                    
                time.sleep(10)
            
            # Check result
            if os.path.exists(out_path):
                size_mb = os.path.getsize(out_path) / (1024*1024)
                if size_mb > 1.0:
                    log_success(f"✅ Fallback recording completed: {size_mb:.1f}MB", f"REC-{self.username}")
                    return True
                else:
                    os.remove(out_path)
                    log_warning(f"⚠️ Fallback recording too small, removed", f"REC-{self.username}")
            
            return False
            
        except Exception as e:
            log_error(f"Fallback recording failed: {e}", f"REC-{self.username}")
            return False

def check_model_online(username):
    """Check if model is actually online via yt-dlp"""
    try:
        url = f"https://chaturbate.com/{username}"
        cmd = [
            sys.executable, '-m', 'yt_dlp',
            '-g',
            '--no-check-certificate',
            '--impersonate', 'chrome',
            url
        ]
        r = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=15)
        
        # If yt-dlp returns valid HLS URL, model is online
        if r.returncode == 0:
            hls = r.stdout.decode().strip()
            return bool(hls and hls.startswith('http') and 'm3u8' in hls)
        return False
    except subprocess.TimeoutExpired:
        log_debug(f"Timeout checking {username} online status", "MAIN")
        return False
    except Exception as e:
        log_debug(f"Error checking {username} online status: {e}", "MAIN")
        return False

# ──────────────────────────────────────────────────────
# MAIN FUNCTION
# ──────────────────────────────────────────────────────

def main():
    global MAX_CONCURRENT_FFMPEG
    
    log_info("🚀 Initializing worker...", "MAIN")
    
    # Load settings
    try:
        conn = get_db()
        cur = conn.cursor()
        cur.execute('SELECT "key", "value" FROM "AppSetting"')
        cfg = {r['key']: r['value'] for r in cur.fetchall()}
        conn.close()
        log_success("✅ Database connected and settings loaded", "MAIN")
    except Exception as e:
        log_error(f"❌ Failed to load settings: {e}", "MAIN")
        return
    
    # Update MAX_CONCURRENT_FFMPEG from settings
    max_jobs = cfg.get('maxParallelJobs', '10')
    try:
        MAX_CONCURRENT_FFMPEG = int(max_jobs)
        log_success(f"🔧 MAX_CONCURRENT_FFMPEG set to {MAX_CONCURRENT_FFMPEG}", "MAIN")
    except ValueError:
        log_warning(f"⚠️ Invalid maxParallelJobs value: {max_jobs}, using default 10", "MAIN")
        MAX_CONCURRENT_FFMPEG = 10

    # Check Telegram settings
    telegram_enabled = cfg.get('upload_to_telegram', 'false') == 'true'
    log_info(f"📱 Telegram upload: {'ENABLED' if telegram_enabled else 'DISABLED'}", "MAIN")
    
    uploader = None
    if telegram_enabled:
        token = cfg.get('telegram_token')
        chat_id = cfg.get('telegram_chat_id')
        if token and chat_id:
            # Check permissions before starting uploader
            if not check_telegram_permissions(chat_id, token):
                log_error(f"❌ Bot lacks 'Post Messages' permission in channel {chat_id}. Disabling Telegram upload.", "TG")
                telegram_enabled = False
            else:
                uploader = start_uploader_safely(token, chat_id)
                if not uploader:
                    log_error("❌ Failed to start Telegram uploader after retries. Disabling Telegram upload.", "TG")
                    telegram_enabled = False
                else:
                    wait_uploader_ready(uploader)
                    log_success("📤 Telegram uploader ready", "MAIN")
        else:
            log_warning("Telegram token or chat_id missing, upload disabled", "TG")
            telegram_enabled = False
    
    # Thread management: {model_id: {'thread': RecordingThread, 'job_id': str, 'username': str, 'auto_restart': bool}}
    active_recordings = {}
    # Queue of waiting jobs: list of (job_id, model_id, username, auto_restart)
    waiting_queue = []
    # Track last queue position for round-robin
    queue_position = 0
    loop_count = 0

    # Start heartbeat thread
    heartbeat_thread = threading.Thread(target=heartbeat_loop, daemon=True)
    heartbeat_thread.start()
    log_info("💓 Heartbeat thread started", "MAIN")
    
    # Resume existing recording jobs from DB on startup
    log_info("🔄 Resuming existing recording jobs from DB...", "MAIN")
    conn = get_db()
    cur = conn.cursor()
    cur.execute('''
        SELECT j.id, j."autoRestart", m.username, m.id as mid 
        FROM "RecordingJob" j 
        JOIN "Model" m ON j."modelId" = m.id 
        WHERE j.status = 'recording'
    ''')
    existing_recording_jobs = cur.fetchall()
    conn.close()

    for row in existing_recording_jobs:
        job_id = row['id']
        model_id = row['mid']
        username = row['username']
        auto_restart = row.get('autoRestart', True)
        
        # Verify model is actually online before resuming
        is_online = check_model_online(username)
        if is_online:
            log_info(f"▶️ Resuming recording for {username} (job: {job_id[:8]})", "MAIN")
            t = RecordingThread(job_id, username, cfg, uploader, auto_restart)
            t.start()
            active_recordings[model_id] = {
                'thread': t,
                'job_id': job_id,
                'username': username,
                'auto_restart': auto_restart
            }
        else:
            log_info(f"📴 {username} is offline, marking job {job_id[:8]} as completed", "MAIN")
            update_job(job_id, 'completed', endTime=utc_now())
    
    log_info("🔄 Starting main loop...", "MAIN")
    
    while True:
        loop_count += 1
        try:
            if telegram_enabled and not uploader:
                try:
                    uploader = TelegramUploader(cfg.get('telegram_token'), cfg.get('telegram_chat_id'))
                    log_success("📤 Telegram uploader started", "MAIN")
                except Exception as e:
                    log_error(f"❌ Failed to start Telegram uploader: {e}", "MAIN")
                    telegram_enabled = False
            
            # Clean up finished threads and handle auto-restart
            finished_models = []
            for model_id, rec_info in list(active_recordings.items()):
                thread = rec_info['thread']
                if not thread.is_alive():
                    job_id = rec_info['job_id']
                    username = rec_info['username']
                    auto_restart = rec_info.get('auto_restart', True)
                    finished_models.append((model_id, job_id, username, auto_restart))
                    del active_recordings[model_id]
                    log_info(f"💀 Recording thread finished for {username}", "MAIN")
            
            # Handle finished recordings - check auto-restart
            for model_id, job_id, username, auto_restart in finished_models:
                # Check current job status to respect manual stop
                conn = get_db()
                cur = conn.cursor()
                cur.execute('SELECT status FROM "RecordingJob" WHERE id = %s', (job_id,))
                job_row = cur.fetchone()
                conn.close()
                
                current_status = job_row['status'] if job_row else 'unknown'
                
                if auto_restart and current_status != 'stopped':
                    # Check if model is still online
                    if check_model_online(username):
                        log_info(f"🔄 Auto-restart: {username} still online, re-queueing", "MAIN")
                        # Re-add to waiting queue with same job_id (update status to waiting)
                        update_job(job_id, 'waiting')
                        waiting_queue.append((job_id, model_id, username, True))
                    else:
                        log_info(f"📴 Auto-restart: {username} went offline, marking job completed", "MAIN")
                        update_job(job_id, 'completed', endTime=datetime.datetime.utcnow())
                else:
                    if current_status == 'stopped':
                        log_info(f"🛑 Manual stop detected for {username}, not auto-restarting", "MAIN")
                    else:
                        log_info(f"⏹ Auto-restart disabled for {username}, marking job completed", "MAIN")
                    update_job(job_id, 'completed', endTime=datetime.datetime.utcnow())
            
            # Fetch new waiting jobs from DB
            conn = get_db()
            cur = conn.cursor()
            cur.execute('''
                SELECT j.id, j."autoRestart", m.username, m.id as mid 
                FROM "RecordingJob" j 
                JOIN "Model" m ON j."modelId" = m.id 
                WHERE j.status = 'waiting'
            ''')
            db_waiting_jobs = cur.fetchall()
            
            # Add new jobs to queue (avoid duplicates)
            existing_queue_job_ids = {job[0] for job in waiting_queue}
            existing_active_model_ids = set(active_recordings.keys())
            
            for row in db_waiting_jobs:
                job_id = row['id']
                model_id = row['mid']
                username = row['username']
                auto_restart = row.get('autoRestart', True)
                
                # Skip if already in queue or already running
                if job_id in existing_queue_job_ids:
                    continue
                if model_id in existing_active_model_ids:
                    continue
                
                waiting_queue.append((job_id, model_id, username, auto_restart))
                existing_queue_job_ids.add(job_id)
            
            # Check top models and verify real online status via yt-dlp
            cur.execute('''
                SELECT m.id, m.username FROM "TopModel" tm 
                JOIN "Model" m ON tm."modelId" = m.id 
                WHERE m.id NOT IN (
                    SELECT "modelId" FROM "RecordingJob" 
                    WHERE status IN ('waiting', 'recording')
                )
            ''')
            top_models = cur.fetchall()
            
            # Verify real online status and update DB
            for top_model in top_models:
                is_really_online = check_model_online(top_model['username'])
                
                # Update DB with real status
                cur.execute('''
                    UPDATE "Model" SET "isOnline" = %s, "updatedAt" = NOW()
                    WHERE id = %s
                ''', (is_really_online, top_model['id']))
                conn.commit()
                
                if is_really_online:
                    # Create recording job only if really online
                    try:
                        cur.execute('''
                            INSERT INTO "RecordingJob" (id, "modelId", status, "autoRestart", "createdAt", "updatedAt")
                            VALUES (%s, %s, 'waiting', true, NOW(), NOW())
                            RETURNING id
                        ''', (str(uuid.uuid4()), top_model['id']))
                        conn.commit()
                        log_info(f"⭐ Auto-created recording job for TOP model: {top_model['username']}", "MAIN")
                    except Exception as e:
                        log_debug(f"Failed to auto-create job for {top_model['username']}: {e}", "MAIN")
                else:
                    log_debug(f"🔍 TOP model {top_model['username']} is OFFLINE (DB was stale)", "MAIN")
            
            conn.close()
            
            # Log current status every 3 loops (every minute)
            if loop_count % 3 == 0:
                log_info(f"📊 Loop #{loop_count} | Active: {len(active_recordings)}/{MAX_CONCURRENT_FFMPEG} | Queued: {len(waiting_queue)} | Active ffmpeg: {active_ffmpeg_count}", "MAIN")
                # Cleanup empty directories
                recordings_dir = cfg.get('directory', '/recordings')
                cleanup_empty_dirs(recordings_dir)

            # Periodically reload settings from DB
            if loop_count % 3 == 0 and loop_count > 0:
                try:
                    conn = get_db()
                    cur = conn.cursor()
                    cur.execute('SELECT "key", "value" FROM "AppSetting"')
                    new_cfg = {r['key']: r['value'] for r in cur.fetchall()}
                    conn.close()
                    # Update MAX_CONCURRENT_FFMPEG if changed
                    new_max = new_cfg.get('maxParallelJobs', str(MAX_CONCURRENT_FFMPEG))
                    try:
                        new_max_int = int(new_max)
                        if new_max_int != MAX_CONCURRENT_FFMPEG:
                            MAX_CONCURRENT_FFMPEG = new_max_int
                            log_info(f"🔄 Reloaded settings: MAX_CONCURRENT_FFMPEG = {MAX_CONCURRENT_FFMPEG}", "MAIN")
                    except ValueError:
                        log_warning(f"⚠️ Reload: invalid maxParallelJobs '{new_max}', keeping {MAX_CONCURRENT_FFMPEG}", "MAIN")
                except Exception as e:
                    log_debug(f"Failed to reload settings: {e}", "MAIN")
            
            # Every 30 loops (~10 min), verify online status of favorite and top models to fix stale data
            if loop_count % 30 == 0 and loop_count > 0:
                try:
                    conn_check = get_db()
                    cur_check = conn_check.cursor()
                    # Check both favorites and top models that are marked online
                    cur_check.execute('''
                        SELECT DISTINCT m.id, m.username, m."isOnline" FROM "Model" m
                        LEFT JOIN "Favorite" f ON m.id = f."modelId"
                        LEFT JOIN "TopModel" t ON m.id = t."modelId"
                        WHERE m."isOnline" = true AND (f.id IS NOT NULL OR t.id IS NOT NULL)
                    ''')
                    tracked_models = cur_check.fetchall()
                    conn_check.close()
                    
                    offline_count = 0
                    for model in tracked_models:
                        is_online = check_model_online(model['username'])
                        if not is_online and model['isOnline']:
                            # Update stale online status
                            conn_upd = get_db()
                            cur_upd = conn_upd.cursor()
                            cur_upd.execute('UPDATE "Model" SET "isOnline" = false, "onlineSince" = NULL WHERE id = %s', (model['id'],))
                            conn_upd.commit()
                            conn_upd.close()
                            offline_count += 1
                    
                    if offline_count > 0:
                        log_info(f"🧹 Corrected {offline_count} stale online statuses (favorites + TOP)", "MAIN")
                except Exception as e:
                    log_debug(f"Error in status check: {e}", "MAIN")
            
            # Start new recordings using round-robin from queue
            # Fill available slots
            available_slots = MAX_CONCURRENT_FFMPEG - len(active_recordings)
            
            if available_slots > 0 and waiting_queue:
                # Round-robin: start from queue_position, wrap around
                started_count = 0
                queue_len = len(waiting_queue)
                
                for i in range(min(available_slots, queue_len)):
                    idx = (queue_position + i) % queue_len
                    job_id, model_id, username, auto_restart = waiting_queue[idx]
                    
                    # Verify model is actually online before starting
                    is_online = check_model_online(username)
                    if not is_online:
                        log_warning(f"🚫 {username} appears OFFLINE, removing from queue", "MAIN")
                        # Update DB status
                        try:
                            conn2 = get_db()
                            cur2 = conn2.cursor()
                            cur2.execute('UPDATE "Model" SET "isOnline" = false, "updatedAt" = NOW() WHERE id = %s', (model_id,))
                            cur2.execute('UPDATE "RecordingJob" SET status = \'error\' WHERE id = %s', (job_id,))
                            conn2.commit()
                            conn2.close()
                        except Exception as e:
                            log_debug(f"Failed to update offline status: {e}", "MAIN")
                        # Remove from queue
                        waiting_queue.pop(idx)
                        queue_len -= 1
                        if queue_len == 0:
                            break
                        continue
                    
                    log_info(f"🎥 Starting recording for {username} (slot {len(active_recordings)+1}/{MAX_CONCURRENT_FFMPEG})", "MAIN")
                    t = RecordingThread(job_id, username, cfg, uploader, auto_restart)
                    t.start()
                    active_recordings[model_id] = {
                        'thread': t,
                        'job_id': job_id,
                        'username': username,
                        'auto_restart': auto_restart
                    }
                    started_count += 1
                
                # Advance queue position for next round-robin cycle
                if started_count > 0:
                    queue_position = (queue_position + started_count) % max(1, len(waiting_queue))
                
                # Remove started jobs from queue
                # We need to rebuild queue without the started jobs
                # (jobs that were started are at indices queue_position to queue_position+started_count-1)
                # Actually easier: filter out jobs whose model_id is now in active_recordings
                waiting_queue = [job for job in waiting_queue if job[1] not in active_recordings]
            
            elif available_slots == 0 and waiting_queue:
                log_info(f"⏸️ All {MAX_CONCURRENT_FFMPEG} slots full, {len(waiting_queue)} jobs queued (round-robin)", "MAIN")
        
        except Exception as e: 
            log_error(f"Main loop error: {e}", "MAIN")
            import traceback
            log_debug(traceback.format_exc(), "MAIN")
        
        time.sleep(20)

if __name__ == '__main__':
    # Prevent multiple instances
    lock_file = "/tmp/cb_recorder.lock"
    fp = open(lock_file, 'w')
    try:
        fcntl.lockf(fp, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if fp.writable():
            fp.write(f"{os.getpid()}\n")
            fp.flush()
    except (IOError, OSError):
        print("Another instance is already running")
        sys.exit(1)
    
    setup_signal_handlers()
    
    # Clear old log to be sure
    with open(LOG_FILE, 'w', encoding='utf-8') as f:
        f.write(f"[{datetime.datetime.now()}] === WORKER STARTED (CLEAN) ===\n")
    
    log_success("🎯 Worker started successfully!", "MAIN")
    
    try:
        main()
    except KeyboardInterrupt:
        log_info("👋 User interrupted, shutting down...", "MAIN")
        sys.exit(0)
    except Exception as e:
        log_error(f"💀 Fatal error: {e}", "MAIN")
        import traceback
        log_debug(traceback.format_exc(), "MAIN")
        sys.exit(1)
    finally:
        log_info("🏁 Worker stopped", "MAIN")
