#!/usr/bin/env python3
"""Cuts a shared highlight reel (hoops.film_reels) into one captioned MP4 and uploads it.

Run by .github/workflows/reel-mp4.yml. Needs ffmpeg, yt-dlp and the environment
variables SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, REEL_ID (optional: YT_COOKIES,
the text of a cookies.txt, if YouTube refuses downloads from the server).
Uses only the standard library.
"""
import datetime
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request

URL = os.environ["SUPABASE_URL"].rstrip("/")
KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
REEL = os.environ["REEL_ID"]
FONT = next((f for f in ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf"] if os.path.exists(f)), None)
PAD = 2
LIMIT_BYTES = 25_000_000  # kept small so the free storage and download allowance last; the bucket allows 50 MB


class Failed(Exception):
    pass


def api(path, body=None, method=None, headers=None, raw=None):
    h = {"apikey": KEY, "Accept-Profile": "hoops", "Content-Profile": "hoops"}
    if not KEY.startswith("sb_"):
        h["Authorization"] = f"Bearer {KEY}"  # a legacy service_role key is a JWT; the new sb_secret_ keys go in apikey only
    h.update(headers or {})
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    if body is not None:
        h["Content-Type"] = "application/json"
    req = urllib.request.Request(f"{URL}{path}", data=data, headers=h, method=method or ("POST" if data is not None else "GET"))
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            text = r.read().decode() or "null"
            return json.loads(text) if text.strip()[:1] in "[{n" else text
    except urllib.error.HTTPError as e:
        raise Failed(f"Supabase answered {e.code}: {e.read().decode()[:200]}")


def set_status(status, error=None, path=None, size=None):
    body = {"mp4_status": status, "mp4_error": error}
    if path:
        body["mp4_path"] = path
    if size:
        body["mp4_bytes"] = size
        body["mp4_finished_at"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    api(f"/rest/v1/film_reels?id=eq.{REEL}", body, method="PATCH", headers={"Prefer": "return=minimal"})


def segments(clips, default_video):
    """Clips as stretches, one video at a time in the order each video first appears; touching clips of one video join up."""
    order = []
    for c in clips:
        v = c.get("v") or default_video
        if v not in order:
            order.append(v)
    out = []
    for v in order:
        mine = []
        for c in sorted((c for c in clips if (c.get("v") or default_video) == v), key=lambda c: c["start"]):
            if mine and c["start"] <= mine[-1]["end"] + 1:
                mine[-1]["end"] = max(mine[-1]["end"], c["end"])
            else:
                mine.append({"start": c["start"], "end": c["end"], "v": v})
        out += mine
    return out


def run(cmd, what):
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode != 0:
        tail = (p.stderr or p.stdout)[-400:]
        raise Failed(f"{what} failed: {tail}")
    return p


def main():
    rows = api("/rest/v1/rpc/get_film_reel", {"reel_id": REEL})
    if not rows:
        raise Failed("That reel no longer exists.")
    reel = rows[0]
    clips = reel["clips"]
    if not clips or not re.fullmatch(r"[\w-]{11}", reel["video_id"]):
        raise Failed("The reel has no clips to cut.")
    set_status("working")
    work = tempfile.mkdtemp()
    os.chdir(work)
    segs = segments(clips, reel["video_id"])

    cookies = []
    if os.environ.get("YT_COOKIES"):
        open("cookies.txt", "w").write(os.environ["YT_COOKIES"])
        cookies = ["--cookies", "cookies.txt"]

    total = 2.5 + sum(s["end"] - s["start"] for s in segs)
    abr = 128_000
    vbr = max(500_000, min(3_000_000, int(LIMIT_BYTES * 8 / total * 0.92) - abr))

    clients = [None, "android_vr", "web_safari", "mweb"]
    parts = []
    for i, s in enumerate(segs, 1):
        pad = min(PAD, s["start"])
        dl = ["yt-dlp", "-q", "--no-warnings", *cookies, "-f", "bv*[height<=720]+ba/b[height<=720]", "--download-sections", f"*{s['start'] - pad}-{s['end'] + 1}",
              "--force-keyframes-at-cuts", "--merge-output-format", "mp4", "-o", f"raw{i}.%(ext)s", f"https://www.youtube.com/watch?v={s['v']}"]
        p = None
        errors = []
        for client in [c for c in clients for _ in range(2)]:
            extra = ["--extractor-args", f"youtube:player_client={client}"] if client else []
            p = subprocess.run([dl[0], *extra, *dl[1:]], capture_output=True, text=True)
            errors.append(f"{client or 'default'}: {(p.stderr or '').strip().splitlines()[-1:] or ['?']}")
            if os.path.exists(f"raw{i}.mp4"):
                clients = [client]  # keep using the one that worked for the remaining segments
                break
        if not os.path.exists(f"raw{i}.mp4"):
            err = " | ".join(errors)[-700:]
            if re.search(r"not a bot|Sign in|confirm|cookies|authentication", err, re.I):
                raise Failed("YouTube refused the download from the server (bot check). Add YouTube cookies to the job, or use the upload option. Tried: " + err)
            raise Failed(f"Could not download the video: {err}")
        inside = [c for c in clips if (c.get("v") or reel["video_id"]) == s["v"] and s["start"] <= c["start"] <= s["end"]]
        inside.sort(key=lambda c: c["start"])
        dur = s["end"] - s["start"]
        vf = ["scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2", "fps=30"]
        if FONT:
            for k, c in enumerate(inside):
                a = c["start"] - s["start"]
                b = inside[k + 1]["start"] - s["start"] if k + 1 < len(inside) else dur
                cap = f"cap{i}_{k}.txt"
                open(cap, "w").write(f"{(c.get('g') or '') + ' ' if c.get('g') else ''}{(c.get('when') or '').split(' ')[0]}  {c['label']}".strip())
                vf.append(f"drawtext=fontfile={FONT}:textfile={cap}:fontcolor=white:fontsize=40:box=1:boxcolor=black@0.55:boxborderw=14:x=40:y=h-th-50:enable='between(t,{a},{b})'")
        fd = 0.3
        vf += [f"fade=t=in:st=0:d={fd}", f"fade=t=out:st={max(dur - fd, 0)}:d={fd}"]
        af = f"afade=t=in:st=0:d={fd},afade=t=out:st={max(dur - fd, 0)}:d={fd}"
        run(["ffmpeg", "-y", "-ss", str(pad), "-t", str(dur), "-i", f"raw{i}.mp4", "-vf", ",".join(vf), "-af", af, "-c:v", "libx264", "-preset", "medium", "-b:v", str(vbr), "-maxrate", str(int(vbr * 1.3)), "-bufsize", str(vbr * 2),
             "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", str(abr), "-ar", "48000", "-ac", "2", f"seg{i}.mp4"], "Cutting a clip")
        parts.append(f"seg{i}.mp4")
        os.remove(f"raw{i}.mp4")

    open("t1.txt", "w").write(reel["title"])
    open("t2.txt", "w").write(reel.get("subtitle") or "")
    open("t3.txt", "w").write("Highlights")
    title_vf = "null"
    if FONT:
        title_vf = ",".join([
            f"drawtext=fontfile={FONT}:textfile=t3.txt:fontcolor=0xf5a524:fontsize=36:x=(w-tw)/2:y=205",
            f"drawtext=fontfile={FONT}:textfile=t1.txt:fontcolor=white:fontsize=84:x=(w-tw)/2:y=250",
            f"drawtext=fontfile={FONT}:textfile=t2.txt:fontcolor=0xd9d2c8:fontsize=32:x=(w-tw)/2:y=380",
        ])
    run(["ffmpeg", "-y", "-f", "lavfi", "-i", "color=c=0x14110f:s=1280x720:r=30:d=2.5", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", "2.5", "-vf", title_vf,
         "-c:v", "libx264", "-b:v", str(vbr), "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", str(abr), "title.mp4"], "Making the title card")
    open("list.txt", "w").write("".join(f"file '{p}'\n" for p in ["title.mp4"] + parts))
    # Joined with a fresh encode (not a stream copy) so the file is one clean H.264/AAC stream with no edit lists, which iPhones play reliably.
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", "list.txt", "-r", "30", "-c:v", "libx264", "-preset", "medium", "-profile:v", "high", "-level", "4.0",
         "-b:v", str(vbr), "-maxrate", str(int(vbr * 1.3)), "-bufsize", str(vbr * 2), "-g", "60", "-pix_fmt", "yuv420p", "-tag:v", "avc1",
         "-c:a", "aac", "-b:a", str(abr), "-ar", "48000", "-ac", "2", "-use_editlist", "0", "-movflags", "+faststart", "reel.mp4"], "Joining the clips")

    size = os.path.getsize("reel.mp4")
    if size > 50_000_000:
        raise Failed(f"The finished video is {size // 1_000_000} MB, over the 50 MB storage limit. Pick fewer clips.")
    slug = re.sub(r"[^a-z0-9]+", "-", reel["title"].lower()).strip("-") or "highlights"
    path = f"{REEL}/{slug}-highlights.mp4"
    with open("reel.mp4", "rb") as f:
        api(f"/storage/v1/object/reels/{path}", method="POST", raw=f.read(), headers={"Content-Type": "video/mp4", "x-upsert": "true"})
    set_status("done", None, path, size)
    print(f"done: {size} bytes at {path}")


if __name__ == "__main__":
    try:
        main()
    except Failed as e:
        print(f"FAILED: {e}", file=sys.stderr)
        try:
            set_status("failed", str(e)[:300])
        except Exception as e2:  # noqa: BLE001
            print(f"could not record the failure: {e2}", file=sys.stderr)
        sys.exit(1)
    except Exception as e:  # noqa: BLE001
        print(f"FAILED: {e!r}", file=sys.stderr)
        try:
            set_status("failed", "Something unexpected went wrong while making the video.")
        except Exception:  # noqa: BLE001
            pass
        sys.exit(1)
