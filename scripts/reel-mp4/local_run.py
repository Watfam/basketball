#!/usr/bin/env python3
"""Cuts waiting highlight reels on this Mac instead of GitHub, where YouTube does not block the download.

  python3 scripts/reel-mp4/local_run.py setup   # once: stores the Supabase secret key in the macOS Keychain
  python3 scripts/reel-mp4/local_run.py         # makes every reel that is queued or failed

Needs ffmpeg (brew install ffmpeg). It keeps its own current yt-dlp in ~/.hardwood-reel.
"""
import getpass
import json
import os
import re
import subprocess
import sys
import urllib.request

HOME = os.path.expanduser("~/.hardwood-reel")
VENV = os.path.join(HOME, "venv")
SERVICE = "hardwood-reel-supabase"
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def keychain_get():
    p = subprocess.run(["security", "find-generic-password", "-s", SERVICE, "-w"], capture_output=True, text=True)
    return p.stdout.strip() if p.returncode == 0 else None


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
    subprocess.run([os.path.join(VENV, "bin", "pip"), "install", "-q", "-U", "yt-dlp[default]"], check=True)


def waiting(url, key):
    h = {"apikey": key, "Accept-Profile": "hoops"}
    if not key.startswith("sb_"):
        h["Authorization"] = f"Bearer {key}"
    req = urllib.request.Request(f"{url}/rest/v1/film_reels?select=id,title,mp4_status&mp4_status=in.(queued,failed)&order=created_at.asc", headers=h)
    return json.load(urllib.request.urlopen(req, timeout=60))


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "setup":
        return setup()
    key = keychain_get()
    if not key:
        sys.exit("No key saved yet. Run:  python3 scripts/reel-mp4/local_run.py setup")
    if subprocess.run(["which", "ffmpeg"], capture_output=True).returncode != 0:
        sys.exit("ffmpeg is not installed. Run:  brew install ffmpeg")
    url = supabase_url()
    ensure_ytdlp()
    reels = waiting(url, key)
    if not reels:
        return print("No reels waiting.")
    env = {**os.environ, "SUPABASE_URL": url, "SUPABASE_SERVICE_ROLE_KEY": key, "PATH": os.path.join(VENV, "bin") + os.pathsep + os.environ["PATH"]}
    for r in reels:
        print(f"Making {r['title']} ({r['id']}) ...", flush=True)
        done = subprocess.run([sys.executable, os.path.join(ROOT, "scripts/reel-mp4/make_reel.py")], env={**env, "REEL_ID": r["id"]})
        print("  done" if done.returncode == 0 else "  failed (the app shows why)")


main()
