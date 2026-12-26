"""Reads the game clock from a frame of the BallerCam stream.

Pure numpy + Pillow. read_clock(rgb) returns seconds left in the period on an orange board, or None
when no clock can be read confidently; red_candidates(rgb) gives the best few guesses for a red board."""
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


# Red board (a small, soft picture where each lit segment is a blurred pink bar). The clock is found as a
# block of lit pixels, then every possible reading is drawn as blurred 7-segment digits (geometry measured
# from a real game, scaled to the block's height) and the one that matches the picture best wins. Drawing
# the neighbours too is what keeps one digit's glow from being read as another digit's segment.
RED_H = 20.0
RED = dict(w=10.96, p=12.27, q=13.92, t=3.06, cx=2.68, cs=2.96, h=19.78, blur=1.28, tail=0.95)
RED_DIGITS = {
    "0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc",
    "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcdfg",
}
RED_WH = 1.9
RED_SS = 4
_RED_CACHE = {}


def red_lit(rgb):
    """How strongly each pixel looks like a lit red segment (0-1): bright red, pinkish, and not yellow-orange."""
    a = rgb.astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return np.clip((r - 110) / 120, 0, 1) * np.clip((r - g - 35) / 30, 0, 1) * ((b - g) > -12)


def _blur(img, sigma):
    n = max(1, int(round(3 * sigma)))
    xs = np.arange(-n, n + 1)
    g = np.exp(-(xs**2) / (2 * sigma * sigma))
    g /= g.sum()
    img = np.apply_along_axis(lambda v: np.convolve(v, g, "same"), 0, img)
    return np.apply_along_axis(lambda v: np.convolve(v, g, "same"), 1, img)


def red_templates(h):
    """Blurred pictures of each digit in each of the three cells, and of the colon, for a clock h pixels tall."""
    if h in _RED_CACHE:
        return _RED_CACHE[h]
    k = h / RED_H
    w, p, q, t, cs, ch = (RED[n] * k for n in ("w", "p", "q", "t", "cs", "h"))
    umin, umax, vmin, vmax = -int(np.ceil(p + q + w)) - 4, 5, -4, int(np.ceil(ch)) + 4
    cw, chh = umax - umin, vmax - vmin
    canvas = lambda: np.zeros((chh * RED_SS, cw * RED_SS), np.float32)  # noqa: E731

    def box(img, x0, x1, y0, y1):
        a, b, c, d = (int(round(v * RED_SS)) for v in ((x0 - umin), (x1 - umin), (y0 - vmin), (y1 - vmin)))
        img[max(c, 0) : max(d, 0), max(a, 0) : max(b, 0)] = 1

    def fin(img):
        img = img.reshape(chh, RED_SS, cw, RED_SS).mean(axis=(1, 3))
        return _blur(img, RED["blur"] * k).ravel()

    def digit(xr, d):
        img, xl = canvas(), xr - w + 1
        for seg in RED_DIGITS[d]:
            if seg == "a":
                box(img, xl + t / 2, xl + w - t / 2, 0, t)
            elif seg == "g":
                box(img, xl + t / 2, xl + w - t / 2, ch / 2 - t / 2, ch / 2 + t / 2)
            elif seg == "d":
                box(img, xl + t / 2, xl + w - t / 2, ch - t, ch)
            else:
                x = xl if seg in "fe" else xl + w - t
                y0, y1 = (t / 2, ch / 2) if seg in "fb" else (ch / 2, ch - t / 2)
                box(img, x, x + t, y0, y1)
        return fin(img)

    offs = (p + q, p, 0.0)
    cells = [np.stack([digit(-off, d) for d in "0123456789"]) for off in offs]
    img = canvas()
    cx = -p - q + RED["cx"] * k
    for f in (0.3, 0.7):
        box(img, cx - cs / 2, cx + cs / 2, f * ch - cs / 2, f * ch + cs / 2)
    colon = fin(img)
    gram = lambda x, y: x @ y.T  # noqa: E731
    out = dict(
        umin=umin, umax=umax, vmin=vmin, vmax=vmax, cells=cells, colon=colon,
        self=[np.einsum("ij,ij->i", c, c) for c in cells], cc=float(colon @ colon),
        ab=gram(cells[0], cells[1]), bc=gram(cells[1], cells[2]), ac=gram(cells[0], cells[2]),
        col=[c @ colon for c in cells],
    )
    _RED_CACHE[h] = out
    return out


def red_fit(win, tpl):
    """(score, minutes, tens, ones, runner-up score): cosine match of the window against every reading."""
    l = win.ravel()
    ln = float(np.sqrt(l @ l)) + 1e-9
    dm, dt, do = (c @ l for c in tpl["cells"])
    dt, tt = dt[:6], tpl["cells"][1][:6]
    dot = dm[:, None, None] + dt[None, :, None] + do[None, None, :] + float(tpl["colon"] @ l)
    sm, st, so = tpl["self"]
    cm, ct, co = tpl["col"]
    n2 = (
        sm[:, None, None] + st[None, :6, None] + so[None, None, :] + tpl["cc"]
        + 2 * (tpl["ab"][:, :6, None] + tpl["bc"][None, :6, :] + tpl["ac"][:, None, :] + cm[:, None, None] + ct[None, :6, None] + co[None, None, :])
    )
    score = dot / (np.sqrt(np.maximum(n2, 1e-9)) * ln)
    flat = score.ravel()
    order = np.argsort(flat)[::-1]
    m, t, o = np.unravel_index(order[0], score.shape)
    return float(flat[order[0]]), int(m), int(t), int(o), float(flat[order[1]]), flat


def red_candidates(rgb, top=8):
    """The best few readings [(score, seconds left)] of a red M:SS clock, best first; empty when no clock is found."""
    L = red_lit(rgb)
    m = L > 0.3
    block = None
    for ya, yb in runs(m.sum(axis=1) >= 3, 1):
        if not 12 <= yb - ya + 1 <= 34:
            continue
        band = m[ya : yb + 1]
        for xa, xb in runs(band.sum(axis=0) >= 1, 14):
            if 24 <= xb - xa + 1 <= 72:
                mass = int(band[:, xa : xb + 1].sum())
                if block is None or mass > block[0]:
                    block = (mass, ya, yb, xa, xb)
    if block is None:
        return []
    _, ya, yb, xa, xb = block
    yc = (ya + yb) / 2
    pad = np.pad(L, ((24, 24), (80, 80)))
    best = None
    # Glow can stretch the block taller than the digits, so the width gives a second guess at the scale.
    for h in sorted({yb - ya + 1, int(round((xb - xa + 1) / RED_WH))}):
        if not 12 <= h <= 34:
            continue
        tpl = red_templates(h)
        xe0 = int(round(xb - RED["tail"] * h / RED_H))
        yt = int(round(yc - h / 2))
        for dx in range(-2, 3):
            for dy in (-1, 0, 1):
                xe, y0 = xe0 + dx, yt + dy
                win = pad[y0 + tpl["vmin"] + 24 : y0 + tpl["vmax"] + 24, xe + tpl["umin"] + 80 : xe + tpl["umax"] + 80]
                if win.shape != (tpl["vmax"] - tpl["vmin"], tpl["umax"] - tpl["umin"]):
                    continue
                r = red_fit(win, tpl)
                if best is None or r[0] > best[0]:
                    best = r
    if best is None:
        return []
    flat = best[5]
    idx = np.argsort(flat)[::-1][:top]
    return [(float(flat[i]), int((i // 60) * 60 + ((i // 10) % 6) * 10 + i % 10)) for i in idx]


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
    if clock is None:
        return None, None
    period = read_period(info["mask"], info["y1"], info["h"], info["x0"], info["x1"]) if info else None
    return clock, (int(period) if period else None)
