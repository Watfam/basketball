"""Samples a game video every few seconds and reads the scoreboard clock in each frame.

    python3 read_clock.py game.mp4 readings.json [--every 5] [--crop 0.30,0.24]

Writes [{"t": video second, "c": seconds left on the game clock}, ...] for the frames
where the clock could be read. Needs ffmpeg, numpy and Pillow. The orange board is read
frame by frame; the red board's guesses are settled together, since a clock only runs down."""
import argparse
import json
import re
import subprocess
import sys
import tempfile
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from chain import best_chain  # noqa: E402
from scoreboard import read_clock, red_candidates  # noqa: E402

# A video with this many orange-board readings is an orange board; the red reader is not consulted for it.
MIN_ORANGE = 10


def sample(video, every, crop, out_dir):
    cw, ch = crop
    vf = f"select='isnan(prev_selected_t)+gte(t-prev_selected_t\\,{every})',showinfo,crop=iw*{cw}:ih*{ch}:0:0"
    p = subprocess.run(
        ["ffmpeg", "-v", "info", "-i", str(video), "-vf", vf, "-fps_mode", "passthrough", str(out_dir / "%05d.png")],
        capture_output=True, text=True,
    )
    if p.returncode != 0:
        raise SystemExit("ffmpeg failed: " + p.stderr[-400:])
    return [float(m) for m in re.findall(r"pts_time:([0-9.]+)", p.stderr)]


def read_one(path):
    """(orange-board reading or None, red-board guesses). Red guesses are only worked out when the orange reader finds nothing."""
    try:
        rgb = np.array(Image.open(path).convert("RGB"))
        c = read_clock(rgb)
        return (c, None) if c is not None else (None, red_candidates(rgb, 12))
    except Exception:  # noqa: BLE001
        return None, None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("out")
    ap.add_argument("--every", type=float, default=5)
    ap.add_argument("--crop", default="0.30,0.24")
    a = ap.parse_args()
    crop = tuple(float(x) for x in a.crop.split(","))
    with tempfile.TemporaryDirectory() as tmp:
        times = sample(a.video, a.every, crop, Path(tmp))
        paths = [Path(tmp) / f"{i:05d}.png" for i in range(1, len(times) + 1)]
        with Pool() as pool:
            values = pool.map(read_one, [str(p) for p in paths], chunksize=8)
        frames = [(t, v) for t, p, v in zip(times, paths, values) if p.exists()]
    seen = len(frames)
    orange = [(t, v[0]) for t, v in frames if v[0] is not None]
    if len(orange) >= MIN_ORANGE:
        kept = orange
    else:
        kept = best_chain([t for t, _ in frames], [v[1] or [] for _, v in frames])
    readings = [{"t": round(t, 2), "c": c} for t, c in kept]
    Path(a.out).write_text(json.dumps({"frames": seen, "readings": readings}))
    print(f"read the clock in {len(readings)} of {seen} frames")


if __name__ == "__main__":
    main()
