"""The default motion a beat gets when its direction declares none.

One table, in one place, mirrored by the renderer's animation layer
(`apps/renderer/src/motion/timeline.ts`): the direction owns every number a film moves by, and this
is the floor under a direction that says nothing. Without it, "the direction forgot to animate" would
mean a film whose objects appear in single frames, and the failure would be invisible in the direction
and obvious on the screen.

The numbers are the shortest arrival that still reads as drawing rather than as appearing, chosen per
kind of object rather than per film, so every film in the tranche moves by the same rule until its
direction says otherwise.
"""

from __future__ import annotations

from typing import Any

# kind -> the animation a beat of that kind gets for the object it draws, and for its caption.
DEFAULT_MOTION: dict[str, dict[str, Any]] = {
    "draw-path": {"kind": "draw-path", "frames": 24, "easing": "ease-out", "offset": 0, "stagger": 0},
    "write-lines": {"kind": "write-lines", "frames": 18, "easing": "ease-out", "offset": 0, "stagger": 6},
    "rise-ink": {"kind": "rise-ink", "frames": 12, "easing": "ease-out", "offset": 0, "stagger": 8},
    "grow-x": {"kind": "grow-x", "frames": 18, "easing": "ease-out", "offset": 0, "stagger": 8},
    "wipe": {"kind": "wipe", "frames": 18, "easing": "ease-out", "offset": 0, "stagger": 0},
}

# beat kind -> (the kind its drawing arrives as, the kind its caption arrives as)
DEFAULT_KIND: dict[str, tuple[str, str]] = {
    "sentence": ("write-lines", "wipe"),
    "curve": ("draw-path", "wipe"),
    "share_pair": ("rise-ink", "wipe"),
    "quantity": ("write-lines", "wipe"),
    "range": ("grow-x", "wipe"),
}


def kind_of(beat: dict[str, Any]) -> str:
    """What a beat draws: its own kind, the graphic's kind, or a sentence when it draws none.

    A direction names a graphic beat by the graphic it draws, not by the shape of the drawing, so the
    kind is read from `graphic_data.kind` and only a beat with no graphic at all is a sentence.
    """
    declared = beat.get("kind")
    if isinstance(declared, str) and declared in DEFAULT_KIND:
        return declared
    data = beat.get("graphic_data")
    if isinstance(data, dict) and isinstance(data.get("kind"), str) and data["kind"] in DEFAULT_KIND:
        return data["kind"]
    return "sentence"


def default_animations(beat_kind: str, drawn_ids: list[str]) -> list[dict[str, Any]]:
    """The animations a beat of this kind gets for the objects it draws, in `drawn_ids` order."""
    drawing, caption = DEFAULT_KIND.get(beat_kind, DEFAULT_KIND["sentence"])
    out: list[dict[str, Any]] = []
    for index, drawn_id in enumerate(drawn_ids[:2]):
        spec = DEFAULT_MOTION[drawing if index == 0 else caption]
        out.append({"drawn_id": drawn_id, **spec})
    return out


def fill_default_animations(beat: dict[str, Any]) -> dict[str, Any]:
    """Give a beat an animation for every object it draws and does not animate itself.

    A direction that declares motion keeps every number it wrote: this fills only the gaps, so a
    partial declaration is completed rather than replaced.
    """
    drawn_ids = list(beat.get("drawn_ids") or [])
    if not drawn_ids:
        return beat
    declared = list(beat.get("animations") or [])
    declared_ids = {animation.get("drawn_id") for animation in declared}
    missing = [drawn_id for drawn_id in drawn_ids if drawn_id not in declared_ids]
    if not missing:
        return beat
    defaults = {animation["drawn_id"]: animation for animation in default_animations(kind_of(beat), missing)}
    filled = dict(beat)
    filled["animations"] = declared + [defaults[drawn_id] for drawn_id in missing if drawn_id in defaults]
    return filled
