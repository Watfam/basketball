"""Reads the orange 7-segment game clock from a frame of the BallerCam stream.

Pure numpy + Pillow. read_clock(rgb) returns seconds left in the period, or None
when no clock can be read confidently."""
import numpy as np

SEGMENTS = {
    # top, upper-left, upper-right, middle, lower-left, lower-right, bottom
    (1, 1, 1, 0, 1, 1, 1): "0",
    (0, 0, 1, 0, 0, 1, 0): "1",
    (1, 0, 1, 1, 1, 0, 1): "2",
    (1, 0, 1, 1, 0, 1, 1): "3",
    (0, 1, 1, 1, 0, 1, 0): "4",
    (1, 1, 0, 1, 0, 1, 1): "5",
    (1, 1, 0, 1, 1, 1, 1): "6",
    (1, 0, 1, 0, 0, 1, 0): "7",
    (1, 1, 1, 1, 1, 1, 1): "8",
    (1, 1, 1, 1, 0, 1, 1): "9",
}
# A 6 or 9 with a missing top/bottom bar can still be matched by nearest pattern.
PATTERNS = [(np.array(k), v) for k, v in SEGMENTS.items()]


PITCHES = (0.66, 0.70, 0.74, 0.78, 0.82)
WIDTHS = (0.50, 0.54, 0.58, 0.62)
COLONS = (0.08, 0.13, 0.18)
COLON_INK = 0.04


def orange_mask(rgb):
    r = rgb[..., 0].astype(np.int16)
    g = rgb[..., 1].astype(np.int16)
    b = rgb[..., 2].astype(np.int16)
    return (r > 215) & (g > 150) & (b < 130) & (g * 100 < r * 90)


def dilate(m):
    out = m.copy()
    out[1:] |= m[:-1]
    out[:-1] |= m[1:]
    out[:, 1:] |= m[:, :-1]
    out[:, :-1] |= m[:, 1:]
    return out


def runs(profile, min_gap=1):
    out, start, gap = [], None, 0
    for i, v in enumerate(profile):
        if v:
            if start is None:
                start = i
            gap = 0
            last = i
        elif start is not None:
            gap += 1
            if gap > min_gap:
                out.append((start, last))
                start = None
    if start is not None:
        out.append((start, last))
    return out


def classify(mask, y0, y1, x0, x1):
    """Best-matching digit for a cell, scored softly so italic spill and glow cannot
    flip a segment on its own. Returns None when two digits are nearly tied."""
    h, w = y1 - y0 + 1, x1 - x0 + 1
    def frac(ya, yb, xa, xb):
        reg = mask[y0 + int(ya * h) : y0 + max(int(yb * h), int(ya * h) + 1), x0 + int(xa * w) : x0 + max(int(xb * w), int(xa * w) + 1)]
        return float(reg.mean()) if reg.size else 0.0
    ink = np.array([
        frac(0.00, 0.14, 0.25, 0.75),
        frac(0.14, 0.45, 0.00, 0.32),
        frac(0.14, 0.45, 0.68, 1.00),
        frac(0.43, 0.57, 0.25, 0.75),
        frac(0.55, 0.86, 0.00, 0.32),
        frac(0.55, 0.86, 0.68, 1.00),
        frac(0.86, 1.00, 0.25, 0.75),
    ])
    costs = sorted((float(np.abs(ink - p).sum()), v) for p, v in PATTERNS)
    return costs[0][0], costs[0][1], costs[1][0] - costs[0][0]


def ink(mask, ya, yb, xa, xb):
    reg = mask[ya:yb, max(xa, 0):xb]
    return float(reg.mean()) if reg.size else 0.0


def read_clock(rgb, _info=None):
    """Seconds left on the M:SS clock, or None. The digit cells sit on a fixed pitch,
    so they are located from the right edge instead of by splitting glyphs (italic
    digits touch the colon in the projection)."""
    mask = orange_mask(rgb)
    rows = runs(mask.sum(axis=1) >= 3, 0)
    rows = [r for r in rows if r[1] - r[0] >= 11]
    if not rows:
        return None
    rows.sort(key=lambda r: -(mask[r[0] : r[1] + 1].sum()))
    y0, y1 = rows[0]
    band = mask[y0 : y1 + 1]
    h = y1 - y0 + 1
    if h > 60:
        return None
    prof = band.sum(axis=0)
    xs = np.where(prof >= 2)[0]
    if len(xs) < 10:
        return None
    xr = int(xs.max())
    if _info is not None:
        _info.update(mask=mask, y1=y1, h=h, x0=int(xs.min()), x1=xr)
    d = dilate(band)
    best = None
    for xe in range(xr - 9, xr + 3):
        for pf in PITCHES:
            for wf in WIDTHS:
              for cf in COLONS:
                pitch, width, colon = pf * h, wf * h, cf * h
                cells, x = [], xe
                for k in range(3):
                    cells.append((int(round(x - width + 1)), x))
                    x = int(round(x - pitch)) if k == 0 else int(round(x - pitch - colon))
                cells = cells[::-1]
                if cells[0][0] < 0:
                    continue
                res = [classify(d, 0, h - 1, ca, cb) for ca, cb in cells]
                total = sum(r[0] for r in res)
                if best is None or total < best[0]:
                    best = (total, res, cells)
    if best is None:
        return None
    total, res, cells = best
    if any(r[0] > 1.5 or r[2] < 0.4 for r in res):
        return None
    cs = cells[1][0]
    gx0, gx1 = cs - int(0.34 * h), cs - 1
    up, low = ink(band, int(0.12 * h), int(0.4 * h), gx0, gx1), ink(band, int(0.6 * h), int(0.9 * h), gx0, gx1)
    if _info is not None:
        _info.update(up=up, low=low, cost=total)
    if up < COLON_INK or low < COLON_INK:
        return None
    mins, tens, ones = (r[1] for r in res)
    if int(tens) > 5:
        return None
    return int(mins) * 60 + int(tens) * 10 + int(ones)


def read_period(mask, y1, h, x0, x1):
    """The single period digit under the clock (1-4, or more in overtime), or None."""
    rows = runs(mask[y1 + 3 : y1 + 3 + int(2.4 * h)].sum(axis=1) >= 2, 0)
    rows = [(a + y1 + 3, b + y1 + 3) for a, b in rows if b - a >= 0.4 * h]
    if not rows:
        return None
    ya, yb = max(rows, key=lambda r: mask[r[0] : r[1] + 1, x0 - 5 : x1 + 5].sum())
    band = mask[ya : yb + 1, x0 - 5 : x1 + 5]
    cols = np.where(band.sum(axis=0) >= 1)[0]
    if not len(cols):
        return None
    gh = yb - ya + 1
    ca, cb = int(cols.min()), int(cols.max())
    if cb - ca + 1 < 0.3 * gh:
        return "1"
    d = dilate(band)
    cost, v, margin = classify(d, 0, gh - 1, ca, cb)
    return v if cost <= 1.5 and margin >= 0.4 else None


def read_frame(rgb):
    """(seconds left, period) from one frame; either may be None."""
    info = {}
    clock = read_clock(rgb, info)
    period = read_period(info["mask"], info["y1"], info["h"], info["x0"], info["x1"]) if info else None
    return clock, (int(period) if period else None)
