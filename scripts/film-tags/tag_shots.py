"""Watches a few frames around each shot in a game video and guesses the offensive action and the defense.

  python3 tag_shots.py game.mp4 request.json results.json [--dry-run]

request.json is [{"n": 41, "start": 812, "end": 824, "hint": "#12, a made three-pointer in Q2"}] (the app writes it).
results.json gets [{"n": 41, "action": "Ball screen", "defense": "3-2 zone"}] for every shot the model answered.
Needs ffmpeg and the Anthropic key in the macOS Keychain (local_run.py setup-ai). --dry-run only cuts the frames and prints the prompt."""
import argparse
import base64
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request

MODEL = "claude-sonnet-5"

# Keep these two lists the same as ACTIONS and DEFENSES in src/lib/film/tags.ts (test_tag_shots.py checks they match).
ACTIONS = [
    "Ball screen", "Back screen", "Off-ball screen", "Dribble handoff", "Isolation", "Post up",
    "Drive and kick", "Cut or backdoor", "Transition", "Putback", "Out of bounds",
]
DEFENSES = [
    "Man to man", "2-3 zone", "3-2 zone", "1-3-1 zone", "1-2-2 zone", "2-1-2 zone",
    "Box-and-1", "Half-court trap", "Full-court press", "None (fast break)",
]

FRAME_EVERY = 1.5
MAX_FRAMES = 9


def build_prompt(hint):
    lines = [
        "These frames, in order, are a few seconds of a high school basketball game filmed from the stands. The last frames show the shot.",
        "Tell me two things about the possession that ended in the shot, from the point of view of the team that took it.",
        "action: the main thing the offense ran to get the shot. One of: " + "; ".join(ACTIONS) + ".",
        "defense: what the defending team was doing. One of: " + "; ".join(DEFENSES) + ".",
        "A zone is named by how the defenders line up from the top of the key down, for example 3-2 means three on top and two low. A fast break with no set defense is None (fast break).",
    ]
    if hint:
        lines.append("About the shooter: " + hint + ".")
    lines.append('If you cannot tell, use null for that field rather than guessing. Reply with only JSON: {"action": ..., "defense": ...}')
    return "\n".join(lines)


def parse_reply(text):
    """The model's reply as (action, defense), each None when missing or not on our lists. None when there is no JSON at all."""
    m = re.search(r"\{.*?\}", text or "", re.S)
    if not m:
        return None
    try:
        o = json.loads(m.group(0))
    except ValueError:
        return None
    if not isinstance(o, dict):
        return None
    action = o.get("action") if o.get("action") in ACTIONS else None
    defense = o.get("defense") if o.get("defense") in DEFENSES else None
    return action, defense


def frames(video, start, end, out_dir):
    """Cuts the window into small JPEGs and returns their paths."""
    span = max(1.0, end - start)
    step = max(FRAME_EVERY, span / MAX_FRAMES)
    pattern = os.path.join(out_dir, "f%02d.jpg")
    p = subprocess.run(
        ["ffmpeg", "-v", "error", "-ss", str(start), "-t", str(span), "-i", video, "-vf", "fps=1/%s,scale=768:-2" % step, "-q:v", "4", pattern],
        capture_output=True, text=True,
    )
    if p.returncode != 0:
        raise RuntimeError("ffmpeg failed: " + p.stderr[-200:])
    return sorted(os.path.join(out_dir, f) for f in os.listdir(out_dir) if f.endswith(".jpg"))


def ask_model(key, paths, hint):
    content = []
    for path in paths:
        with open(path, "rb") as f:
            content.append({"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": base64.b64encode(f.read()).decode()}})
    content.append({"type": "text", "text": build_prompt(hint)})
    body = json.dumps({"model": MODEL, "max_tokens": 120, "messages": [{"role": "user", "content": content}]}).encode()
    req = urllib.request.Request(
        "https://api.anthropic.com/v1/messages", data=body,
        headers={"x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            reply = json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        raise RuntimeError("the model answered %s: %s" % (e.code, e.read().decode()[:200]))
    return "".join(b.get("text", "") for b in reply.get("content", []))


def run(video, requests, key, dry_run=False, log=print):
    """Returns (results, failures). A shot the model cannot be asked about counts as a failure and is skipped."""
    results = []
    failures = []
    for i, w in enumerate(requests):
        with tempfile.TemporaryDirectory() as tmp:
            try:
                paths = frames(video, w["start"], w["end"], tmp)
                if not paths:
                    raise RuntimeError("no frames at %ss" % w["start"])
                if dry_run:
                    log("shot %s: %d frames\n%s" % (w["n"], len(paths), build_prompt(w.get("hint"))))
                    continue
                parsed = parse_reply(ask_model(key, paths, w.get("hint")))
                if parsed is None:
                    raise RuntimeError("no usable answer")
                if parsed[0] or parsed[1]:
                    results.append({"n": w["n"], "action": parsed[0], "defense": parsed[1]})
            except Exception as e:  # noqa: BLE001
                failures.append("shot %s: %s" % (w["n"], e))
        if (i + 1) % 10 == 0:
            log("  %d of %d shots" % (i + 1, len(requests)))
    return results, failures


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("request")
    ap.add_argument("out")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    key = os.environ.get("ANTHROPIC_API_KEY", "")
    if not key and not a.dry_run:
        sys.exit("ANTHROPIC_API_KEY is not set.")
    with open(a.request) as f:
        requests = json.load(f)
    results, failures = run(a.video, requests, key, a.dry_run)
    with open(a.out, "w") as f:
        json.dump({"results": results, "failures": failures}, f)
    print("tagged %d of %d shots" % (len(results), len(requests)))


if __name__ == "__main__":
    main()
