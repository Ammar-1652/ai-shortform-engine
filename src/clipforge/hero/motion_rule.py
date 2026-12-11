"""The motion rule: one shape, one place, both the board path and the visual-language path.

WHAT WAS WRONG WITH THE OLD RULE. It was a share of frame pairs that must differ - 40 percent - and a
share cannot tell two different films apart. The first GPS blueprint drew its whole sheet by frame 171
and then held it for 730 consecutive frames; a share of pairs catches that. The re-timed spacing film
draws five times across its 551 frames and pauses between them so the words can be read; the same share
fails it at 32.5 percent, with its longest still stretch about sixty frames. One of those films is dead
and the other is paced, and the number that was supposed to judge them both reported them the same way.

THE RULE. Three conditions, and the moving share is reported beside them rather than gating anything:
  1. every frame pair inside a declared draw differs - a draw that stalls is not a draw;
  2. every declared hold is byte-identical throughout - a hold that drifts is not a hold;
  3. no run of identical frames anywhere in the film exceeds MAX_STATIC_RUN - three seconds, which is
     longer than any pause a reader needs between two statements and shorter than the stretch that made
     the first blueprint a still image with captions on it.
"""
from __future__ import annotations

# Three seconds at 30 fps. A film that does not change for longer than this is holding for no reason
# the reading rule can name.
MAX_STATIC_RUN = 90

# The gate is MAX_STATIC_RUN and does not move. This is the design target the directions aim at: six
# frames of headroom, so a caption that gains a word or a lane that moves does not turn a film that was
# passing into one that is one frame over. A beat at 84 has room; a beat at 90 is passing and fragile.
SETTLE_TARGET = 84


def static_run(hashes: dict[int, str]) -> tuple[int, int]:
    """The longest run of identical consecutive frames, and the frame it ends on."""
    ordered = sorted(hashes)
    run = 0
    longest = 0
    end = ordered[0] if ordered else 0
    for frame in ordered[1:]:
        if hashes[frame] == hashes[frame - 1]:
            run += 1
            if run > longest:
                longest = run
                end = frame
        else:
            run = 0
    return longest, end


def judge(
    hashes: dict[int, str],
    draws: list[tuple[int, int]],
    holds: list[tuple[int, int]],
    max_static_run: int = MAX_STATIC_RUN,
) -> dict:
    """Judge one film's frames against the three conditions, and report the share beside them."""
    violations: list[str] = []
    ordered = sorted(hashes)

    def inside(frame: int, windows: list[tuple[int, int]]) -> bool:
        return any(start <= frame < end for start, end in windows)

    for frame in ordered[1:]:
        if not (inside(frame, draws) and inside(frame - 1, draws)):
            continue
        if hashes[frame] == hashes[frame - 1]:
            violations.append(
                f"frame {frame}: the frame is byte-identical to frame {frame - 1} inside a declared draw; "
                "a draw that stalls is not a draw"
            )

    for start, end in holds:
        held = {hashes[frame] for frame in range(start, end) if frame in hashes}
        if len(held) > 1:
            violations.append(
                f"hold {start}..{end - 1}: {len(held)} distinct frames inside a declared hold; "
                "a hold that drifts is not a hold"
            )

    longest, at = static_run(hashes)
    if longest > max_static_run:
        violations.append(
            f"frames {at - longest}..{at}: the film does not change for {longest} consecutive frames, and the "
            f"limit is {max_static_run} (three seconds at 30 fps); nothing the reading rule can name needs that pause"
        )

    pairs = len(ordered) - 1
    identical = sum(1 for frame in ordered[1:] if hashes[frame] == hashes[frame - 1])
    share = (pairs - identical) / pairs if pairs else 0.0
    return {
        "violations": violations,
        "frames": len(ordered),
        "frame_pairs": pairs,
        "identical_pairs": identical,
        "moving_share": round(share, 4),
        "longest_static_run": longest,
        "longest_static_run_ends": at,
        "max_static_run": max_static_run,
    }
