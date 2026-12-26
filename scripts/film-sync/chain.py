"""Picks one clock reading per frame out of several guesses, using the fact that a game clock only runs down.

The red board is blurry enough that a frame on its own often cannot tell a 5 from a 3 or a 2; the right answer is
usually among the top few guesses, and the minute digit stays the same for a minute of video, so the guesses that
agree with their neighbours are the ones to trust."""

FLOOR = 0.80  # a guess scoring below this is worth less than skipping the frame
WEIGHT = 40.0
LOOKBACK = 120.0  # seconds of video a reading may follow after skipped frames
SLACK = 3  # seconds a clock may seem to drop faster than the video plays
MIN_BREAK = 30  # shortest gap in the video between one period and the next
RESET_COST = 4.0
JUMP_COST = 1.0  # a drop that is neither a running clock nor a stopped one


def best_chain(times, guesses):
    """times: video second of each frame. guesses: per frame, [(score 0-1, seconds left)], best first.
    Returns [(t, seconds left)] for the frames kept, in video order."""
    n = len(times)
    value = [[0.0] * len(g) for g in guesses]
    came = [[None] * len(g) for g in guesses]
    for i in range(n):
        for j, (score, c) in enumerate(guesses[i]):
            gain = WEIGHT * (score - FLOOR)
            top, prev = gain, None
            k = i - 1
            while k >= 0 and times[i] - times[k] <= LOOKBACK:
                gap = times[i] - times[k]
                for jj, (_, c2) in enumerate(guesses[k]):
                    drop = c2 - c
                    if 0 <= drop <= gap + SLACK:
                        cost = 0.0 if drop == 0 or abs(drop - gap) <= 2 else JUMP_COST
                    elif drop < 0 and gap >= MIN_BREAK:
                        cost = RESET_COST
                    else:
                        continue
                    v = value[k][jj] + gain - cost
                    if v > top:
                        top, prev = v, (k, jj)
                k -= 1
            value[i][j] = top
            came[i][j] = prev
    end, best = None, 0.0
    for i in range(n):
        for j, v in enumerate(value[i]):
            if v > best:
                best, end = v, (i, j)
    out = []
    while end:
        i, j = end
        out.append((times[i], guesses[i][j][1]))
        end = came[i][j]
    return out[::-1]
