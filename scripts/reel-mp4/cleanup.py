#!/usr/bin/env python3
"""Deletes MP4 files older than RETAIN_DAYS (default 30) from the reels bucket.

Run daily by .github/workflows/reel-cleanup.yml. A reel marked Keep is skipped. The reel row and its
share link stay; only the downloadable file goes, and the row goes back to "no MP4".
Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Standard library only.
"""
import datetime
import json
import os
import urllib.error
import urllib.parse
import urllib.request

URL = os.environ["SUPABASE_URL"].rstrip("/")
KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
DAYS = int(os.environ.get("RETAIN_DAYS", "30"))


def api(path, body=None, method=None, profile=True):
    h = {"apikey": KEY}
    if not KEY.startswith("sb_"):
        h["Authorization"] = f"Bearer {KEY}"
    if profile:
        h["Accept-Profile"] = "hoops"
        h["Content-Profile"] = "hoops"
    data = json.dumps(body).encode() if body is not None else None
    if data:
        h["Content-Type"] = "application/json"
        h["Prefer"] = "return=minimal"
    req = urllib.request.Request(f"{URL}{path}", data=data, headers=h, method=method or ("POST" if data else "GET"))
    with urllib.request.urlopen(req, timeout=60) as r:
        text = r.read().decode()
        return json.loads(text) if text.strip()[:1] in "[{" else None


def main():
    cutoff = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=DAYS)).isoformat()
    q = urllib.parse.urlencode({
        "select": "id,mp4_path",
        "mp4_status": "eq.done",
        "mp4_keep": "eq.false",
        "or": f"(mp4_finished_at.lt.{cutoff},and(mp4_finished_at.is.null,mp4_requested_at.lt.{cutoff}))",
    })
    rows = api(f"/rest/v1/film_reels?{q}") or []
    freed = 0
    for r in rows:
        path = r.get("mp4_path")
        if path:
            try:
                api(f"/storage/v1/object/reels/{urllib.parse.quote(path)}", method="DELETE", profile=False)
            except urllib.error.HTTPError as e:
                if e.code != 404:
                    print(f"skip {r['id']}: storage answered {e.code}")
                    continue
        api(f"/rest/v1/film_reels?id=eq.{r['id']}", {"mp4_status": "none", "mp4_path": None, "mp4_bytes": None, "mp4_finished_at": None, "mp4_error": None}, method="PATCH")
        freed += 1
    print(f"removed {freed} MP4 file(s) older than {DAYS} days")


if __name__ == "__main__":
    main()
