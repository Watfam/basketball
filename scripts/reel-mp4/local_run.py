#!/usr/bin/env python3
"""Cuts waiting highlight reels on this Mac instead of GitHub, where YouTube does not block the download.

  python3 scripts/reel-mp4/local_run.py setup      # once: stores the Supabase secret key in the macOS Keychain
  python3 scripts/reel-mp4/local_run.py setup-ai   # once, for shot tagging: stores an Anthropic API key in the Keychain
  python3 scripts/reel-mp4/local_run.py            # makes every reel that is queued or failed, reads the scoreboard for every game film waiting to be synced, and tags the shots of every game film that asked

Needs ffmpeg (brew install ffmpeg). It keeps its own current yt-dlp in ~/.hardwood-reel.
"""
import getpass
import json
import os
import datetime
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request

HOME = os.path.expanduser("~/.hardwood-reel")
VENV = os.path.join(HOME, "venv")
SERVICE = "hardwood-reel-supabase"
AI_SERVICE = "hardwood-lab-anthropic"
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def keychain_get(service=SERVICE):
    p = subprocess.run(["security", "find-generic-password", "-s", service, "-w"], capture_output=True, text=True)
    return p.stdout.strip() if p.returncode == 0 else None


def setup_ai():
    key = getpass.getpass("Paste the Anthropic API key (nothing shows as you paste), then press Return: ").strip()
    if not key.startswith("sk-ant-"):
        sys.exit("That does not look like an Anthropic key (it should start with sk-ant-).")
    subprocess.run(["security", "add-generic-password", "-a", os.environ.get("USER", "me"), "-s", AI_SERVICE, "-w", key, "-U"], check=True)
    print("Saved to your Keychain. Now run this script again without 'setup-ai'.")


def setup():
    key = getpass.getpass("Paste the Supabase secret key (nothing shows as you paste), then press Return: ").strip()
    if not key.startswith(("sb_secret_", "eyJ")):
        sys.exit("That does not look like a secret key (it should start with sb_secret_).")
    subprocess.run(["security", "add-generic-password", "-a", os.environ.get("USER", "me"), "-s", SERVICE, "-w", key, "-U"], check=True)
    print("Saved to your Keychain. Now run this script again without 'setup'.")


def supabase_url():
    for line in open(os.path.join(ROOT, ".env.local")):
        m = re.match(r"NEXT_PUBLIC_SUPABASE_URL=(.*)", line.strip())
        if m:
            return m.group(1).strip().strip("\"'").rstrip("/")
    sys.exit("NEXT_PUBLIC_SUPABASE_URL not found in .env.local")


def ensure_ytdlp():
    exe = os.path.join(VENV, "bin", "yt-dlp")
    if not os.path.exists(exe):
        os.makedirs(HOME, exist_ok=True)
        subprocess.run([sys.executable, "-m", "venv", VENV], check=True)
    subprocess.run([os.path.join(VENV, "bin", "pip"), "install", "-q", "-U", "yt-dlp[default]", "numpy", "pillow"], check=True)


def rest(url, key, path, body=None, method=None):
    h = {"apikey": key, "Accept-Profile": "hoops", "Content-Profile": "hoops"}
    if not key.startswith("sb_"):
        h["Authorization"] = f"Bearer {key}"
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        h["Content-Type"] = "application/json"
        h["Prefer"] = "return=minimal"
    req = urllib.request.Request(f"{url}/rest/v1/{path}", data=data, headers=h, method=method or ("PATCH" if data else "GET"))
    with urllib.request.urlopen(req, timeout=120) as r:
        text = r.read().decode()
    return json.loads(text) if text.strip() else None


def waiting(url, key):
    return rest(url, key, "film_reels?select=id,title,mp4_status&mp4_status=in.(queued,failed)&order=created_at.asc")


def sync_waiting(url, key):
    try:
        return rest(url, key, "game_film?select=id,video_id&sync_status=eq.queued&order=sync_requested_at.asc")
    except Exception:
        return []  # migration 0047 not run yet


def download(video_id, video):
    """Downloads the game video at 720p or less to the path given. Raises with the reason when YouTube will not give it."""
    err = ""
    for client in (None, "android_vr", "web_safari", "mweb"):
        extra = ["--extractor-args", f"youtube:player_client={client}"] if client else []
        p = subprocess.run(
            [os.path.join(VENV, "bin", "yt-dlp"), "-q", "--no-warnings", *extra, "-f", "bv*[height<=720][ext=mp4]/bv*[height<=720]/b[height<=720]", "--merge-output-format", "mp4",
             "-o", video, f"https://www.youtube.com/watch?v={video_id}"],
            capture_output=True, text=True,
        )
        err = (p.stderr or "").strip().splitlines()[-1:] or ["?"]
        if os.path.exists(video):
            return
    raise RuntimeError(f"Could not download the video: {err[0][:300]}")


def sync_one(url, key, job, env):
    """Downloads the game video small, reads the scoreboard clock, and stores the readings."""
    where = f"game_film?id=eq.{job['id']}"
    rest(url, key, where, {"sync_status": "working", "sync_error": None})
    tmp = tempfile.mkdtemp(prefix="hardwood-sync-")
    try:
        video = os.path.join(tmp, "game.mp4")
        download(job["video_id"], video)
        out = os.path.join(tmp, "readings.json")
        done = subprocess.run([os.path.join(VENV, "bin", "python"), os.path.join(ROOT, "scripts/film-sync/read_clock.py"), video, out], env=env, capture_output=True, text=True)
        if done.returncode != 0 or not os.path.exists(out):
            raise RuntimeError("Could not read the video: " + (done.stderr or done.stdout)[-300:])
        readings = json.load(open(out))["readings"]
        if len(readings) < 10:
            raise RuntimeError("The scoreboard clock could not be read in this video (is the scoreboard in the picture?).")
        rest(url, key, where, {"sync_status": "done", "sync_samples": readings, "sync_finished_at": datetime.datetime.now(datetime.timezone.utc).isoformat()})
        print(f"  read the clock {len(readings)} times")
    except Exception as e:  # noqa: BLE001
        rest(url, key, where, {"sync_status": "failed", "sync_error": str(e)[:400], "sync_finished_at": datetime.datetime.now(datetime.timezone.utc).isoformat()})
        print("  failed:", e)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def tag_waiting(url, key):
    try:
        return rest(url, key, "game_film?select=id,video_id,tag_request&tag_status=eq.queued&order=tag_requested_at.asc")
    except Exception:
        return []  # migration 0048 not run yet


def tag_one(url, key, job, ai_key):
    """Downloads the game video, has the model look at the few seconds around each requested shot, and stores its guesses."""
    where = f"game_film?id=eq.{job['id']}"
    now = lambda: datetime.datetime.now(datetime.timezone.utc).isoformat()  # noqa: E731
    if not ai_key:
        rest(url, key, where, {"tag_status": "failed", "tag_error": "The film worker has no AI key yet. On the Mac, run: python3 scripts/reel-mp4/local_run.py setup-ai", "tag_finished_at": now()})
        return print("  no AI key; marked failed with instructions")
    rest(url, key, where, {"tag_status": "working", "tag_error": None})
    tmp = tempfile.mkdtemp(prefix="hardwood-tags-")
    try:
        video = os.path.join(tmp, "game.mp4")
        download(job["video_id"], video)
        sys.path.insert(0, os.path.join(ROOT, "scripts/film-tags"))
        import tag_shots  # noqa: E402
        results, failures = tag_shots.run(video, job["tag_request"] or [], ai_key, log=lambda m: print(" ", m, flush=True))
        if not results:
            raise RuntimeError("The model gave no usable answers. " + "; ".join(failures[:2]))
        rest(url, key, where, {"tag_status": "done", "tag_results": results, "tag_error": None, "tag_finished_at": now()})
        print(f"  tagged {len(results)} shots" + (f", {len(failures)} could not be read" if failures else ""))
    except Exception as e:  # noqa: BLE001
        rest(url, key, where, {"tag_status": "failed", "tag_error": str(e)[:400], "tag_finished_at": now()})
        print("  failed:", e)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "setup":
        return setup()
    if len(sys.argv) > 1 and sys.argv[1] == "setup-ai":
        return setup_ai()
    key = keychain_get()
    if not key:
        sys.exit("No key saved yet. Run:  python3 scripts/reel-mp4/local_run.py setup")
    if subprocess.run(["which", "ffmpeg"], capture_output=True).returncode != 0:
        sys.exit("ffmpeg is not installed. Run:  brew install ffmpeg")
    url = supabase_url()
    ensure_ytdlp()
    reels = waiting(url, key)
    jobs = sync_waiting(url, key)
    tags = tag_waiting(url, key)
    if not reels and not jobs and not tags:
        return print("Nothing waiting.")
    env = {**os.environ, "SUPABASE_URL": url, "SUPABASE_SERVICE_ROLE_KEY": key, "PATH": os.path.join(VENV, "bin") + os.pathsep + os.environ["PATH"]}
    for j in jobs:
        print(f"Reading the scoreboard for film {j['id']} ...", flush=True)
        sync_one(url, key, j, env)
    ai_key = keychain_get(AI_SERVICE)
    for j in tags:
        print(f"Tagging the shots for film {j['id']} ...", flush=True)
        tag_one(url, key, j, ai_key)
    for r in reels:
        print(f"Making {r['title']} ({r['id']}) ...", flush=True)
        done = subprocess.run([sys.executable, os.path.join(ROOT, "scripts/reel-mp4/make_reel.py")], env={**env, "REEL_ID": r["id"]})
        print("  done" if done.returncode == 0 else "  failed (the app shows why)")


main()
