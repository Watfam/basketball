"""Samples a game video every few seconds and reads the scoreboard clock in each frame.

    python3 read_clock.py game.mp4 readings.json [--every 5] [--crop 0.30,0.24]

Writes [{"t": video second, "c": seconds left on the game clock}, ...] for the frames
where the clock could be read. Needs ffmpeg, numpy and Pillow."""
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
from scoreboard import read_clock  # noqa: E402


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
    try:
        return read_clock(np.array(Image.open(path).convert("RGB")))
    except Exception:  # noqa: BLE001
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("out")
    ap.add_argument("--every", type=float, default=5)
    ap.add_argument("--crop", default="0.30,0.24")
    a = ap.parse_args()
    crop = tuple(float(x) for x in a.crop.split(","))
    readings, seen = [], 0
    with tempfile.TemporaryDirectory() as tmp:
        times = sample(a.video, a.every, crop, Path(tmp))
        paths = [Path(tmp) / f"{i:05d}.png" for i in range(1, len(times) + 1)]
        with Pool() as pool:
            values = pool.map(read_one, [str(p) for p in paths], chunksize=8)
        for t, p, c in zip(times, paths, values):
            if not p.exists():
                continue
            seen += 1
            if c is not None:
                readings.append({"t": round(t, 2), "c": c})
    Path(a.out).write_text(json.dumps({"frames": seen, "readings": readings}))
    print(f"read the clock in {len(readings)} of {seen} frames")


if __name__ == "__main__":
    main()
