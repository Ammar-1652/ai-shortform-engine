"""The three artifacts a board film travels with: an authorization, a receipt, and a sensitivity test.

A board film is built from a direction by `scripts/build_board_props.py` and drawn by `BoardBeats.tsx`.
Until this module existed the path had no pre-render authorization and no post-render receipt: the
round's own report could say a film was 622 frames long and nothing could check that number against a
file, because no record bound the film to the direction it was built from.

The authorization binds what the render depends on, recomputed from the files at the moment it is
issued: the direction's bytes, the content set's bytes, the props fingerprint and the frame count the
direction's own windows ask for. The receipt keeps the seven statuses separate and refuses to claim one
without evidence. The sensitivity test is the four numbers the creative decision map defined before it
measured anything: frames differing before the governed beat's window start (must be 0), frames
differing from that window to the end, pixels differing outside the beat's lane (must be 0), pixels
differing inside it.

Nothing here renders. A test with no frames is not measured, and says so.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path

from clipforge.hero.content_binding import ContentBindingError, require_current_binding, sha256_file
from clipforge.hero.statuses import STATUS_NAMES


class BoardFilmError(RuntimeError):
    """An artifact that cannot be issued as asked."""


class SensitivityError(RuntimeError):
    """A sensitivity test that cannot be measured as asked."""


def canonical_digest(payload: dict) -> str:
    import hashlib

    encoded = json.dumps(payload, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def expected_frames(direction: dict) -> int:
    """The frame count the direction's own beat windows add up to."""
    beats = direction.get("beats") or []
    if not beats:
        raise BoardFilmError(f"{direction.get('direction_id', '<no direction_id>')} declares no beats")
    windows = []
    for beat in beats:
        value = beat.get("min_frames")
        if not isinstance(value, int) or value <= 0:
            raise BoardFilmError(
                f"{direction.get('direction_id', '<no direction_id>')} beat {beat.get('beat_id')} declares "
                f"min_frames {value!r}; a window that is not a positive integer cannot be authorized"
            )
        windows.append(value)
    return sum(windows)


@dataclass
class BoardFilmAuthorization:
    document_kind: str = "board_film_authorization"
    # The authorization's own name. Before this the receipt's `authorization_id` was the props
    # fingerprint, which is a fact about the props and not an identity for the document that bound them.
    authorization_id: str = ""
    direction_id: str = ""
    direction_sha256: str = ""
    content_set_id: str = ""
    content_set_sha256: str = ""
    props_fingerprint: str = ""
    expected_frames: int = 0
    renderer: str = "BoardBeats"
    commit_sha: str = ""
    tree_sha: str = ""
    issued_at: str = ""
    notes: list[str] = field(default_factory=list)

    def as_dict(self) -> dict:
        return {
            "document_kind": self.document_kind,
            "authorization_id": self.authorization_id,
            "direction_id": self.direction_id,
            "direction_sha256": self.direction_sha256,
            "content_set_id": self.content_set_id,
            "content_set_sha256": self.content_set_sha256,
            "props_fingerprint": self.props_fingerprint,
            "expected_frames": self.expected_frames,
            "renderer": self.renderer,
            "commit_sha": self.commit_sha,
            "tree_sha": self.tree_sha,
            "issued_at": self.issued_at,
            "notes": self.notes,
        }

    @classmethod
    def from_dict(cls, payload: dict) -> "BoardFilmAuthorization":
        known = {key: payload[key] for key in cls.__dataclass_fields__ if key in payload}
        return cls(**known)


def authorize_board_film(
    *,
    direction_path: Path,
    content_path: Path,
    props: dict,
    commit_sha: str,
    tree_sha: str,
    issued_at: str,
    notes: list[str] | None = None,
) -> BoardFilmAuthorization:
    """Recompute every binding from the files and issue the authorization, or refuse."""
    direction = json.loads(Path(direction_path).read_text(encoding="utf-8"))
    content_digest = require_current_binding(direction, content_path)
    frames = expected_frames(direction)
    props_frames = props.get("durationInFrames") or props.get("duration_in_frames")
    if isinstance(props_frames, int) and props_frames != frames:
        raise BoardFilmError(
            f"props declare {props_frames} frames but {direction.get('direction_id')} asks for {frames}"
        )
    authorization = BoardFilmAuthorization(
        direction_id=direction.get("direction_id", ""),
        direction_sha256=sha256_file(direction_path),
        content_set_id=direction.get("content_set_id", ""),
        content_set_sha256=content_digest,
        props_fingerprint=canonical_digest(props),
        expected_frames=frames,
        commit_sha=commit_sha,
        tree_sha=tree_sha,
        issued_at=issued_at,
        notes=list(notes or []),
    )
    # The id is the document's own bindings, so two authorizations that bind the same direction, content
    # set, props and frame count are the same document and any other pair is not.
    authorization.authorization_id = canonical_digest({
        "direction_sha256": authorization.direction_sha256,
        "content_set_sha256": authorization.content_set_sha256,
        "props_fingerprint": authorization.props_fingerprint,
        "expected_frames": authorization.expected_frames,
    })
    if not authorization.direction_id or not authorization.direction_sha256:
        raise BoardFilmError("a direction without an id or bytes cannot be authorized")
    return authorization


@dataclass
class BoardFilmReceipt:
    document_kind: str = "board_film_receipt"
    receipt_id: str = ""
    authorization_id: str = ""
    film_name: str = ""
    film_sha256: str | None = None
    film_absent_reason: str | None = None
    frames: int | None = None
    direction_id: str = ""
    # The digests the receipt's own evidence sentence quotes, as fields a check can compare.
    direction_sha256: str = ""
    content_set_sha256: str = ""
    props_fingerprint: str = ""
    commit_sha: str = ""
    tree_sha: str = ""
    statuses: dict[str, dict] = field(default_factory=dict)

    def as_dict(self) -> dict:
        return {
            "document_kind": self.document_kind,
            "receipt_id": self.receipt_id,
            "authorization_id": self.authorization_id,
            "film_name": self.film_name,
            "film_sha256": self.film_sha256,
            "film_absent_reason": self.film_absent_reason,
            "frames": self.frames,
            "direction_id": self.direction_id,
            "direction_sha256": self.direction_sha256,
            "content_set_sha256": self.content_set_sha256,
            "props_fingerprint": self.props_fingerprint,
            "commit_sha": self.commit_sha,
            "tree_sha": self.tree_sha,
            "statuses": self.statuses,
        }


def frames_from_verification(report: dict) -> int | None:
    """The frame count a verifier's report carries, read from the report's own wording.

    verify_board_film.py writes the film's path first and the frame count after it
    ("/path/film.mp4 622 frames at 396x704"), so a parser that takes the detail's first token reads the
    path and dies on it. This reads the number the sentence states, and returns None rather than a
    guess when the sentence carries none.
    """
    import re

    for item in report.get("checks") or []:
        if item.get("check") != "film present":
            continue
        match = re.search(r"(\d+) frames", str(item.get("detail", "")))
        if match:
            return int(match.group(1))
    return None


def build_receipt(
    *,
    receipt_id: str,
    authorization: BoardFilmAuthorization,
    statuses: dict[str, tuple[bool, str]],
    film_path: Path | None,
    film_absent_reason: str | None = None,
    frames: int | None = None,
) -> BoardFilmReceipt:
    """Assemble the receipt, refusing a status that is claimed without evidence."""
    missing = [name for name in STATUS_NAMES if name not in statuses]
    unknown = [name for name in statuses if name not in STATUS_NAMES]
    if missing or unknown:
        raise BoardFilmError(f"receipt statuses must be exactly the seven; missing {missing}, unknown {unknown}")
    for name, (value, evidence) in statuses.items():
        if value and not evidence.strip():
            raise BoardFilmError(f"status {name!r} is claimed with no evidence")
        if not value and not evidence.strip():
            raise BoardFilmError(f"status {name!r} is refused with no reason")
    film_sha = None
    if film_path is not None and Path(film_path).is_file():
        film_sha = sha256_file(film_path)
    elif statuses["rendered"][0]:
        raise BoardFilmError(
            "rendered is claimed but the film's bytes are not on this box; the receipt cannot carry a hash "
            "it did not recompute"
        )
    if film_sha is None and not film_absent_reason:
        raise BoardFilmError("a receipt without the film must say why the film is absent")
    return BoardFilmReceipt(
        receipt_id=receipt_id,
        authorization_id=authorization.authorization_id,
        film_name=Path(film_path).name if film_path else "",
        film_sha256=film_sha,
        film_absent_reason=film_absent_reason,
        frames=frames,
        direction_id=authorization.direction_id,
        direction_sha256=authorization.direction_sha256,
        content_set_sha256=authorization.content_set_sha256,
        props_fingerprint=authorization.props_fingerprint,
        commit_sha=authorization.commit_sha,
        tree_sha=authorization.tree_sha,
        statuses={name: {"value": value, "evidence": evidence} for name, (value, evidence) in statuses.items()},
    )


def four_numbers(
    frames_a: list[bytes],
    frames_b: list[bytes],
    *,
    width: int,
    height: int,
    lane: tuple[int, int, int, int],
    window_start: int,
) -> dict:
    """The decision map's four numbers, measured on two frame sets of the same size."""
    if len(frames_a) != len(frames_b):
        raise SensitivityError(f"the two renders have {len(frames_a)} and {len(frames_b)} frames")
    if not frames_a:
        raise SensitivityError("no frames to compare")
    stride = width * height * 4
    for index, frame in enumerate(frames_a + frames_b):
        if len(frame) != stride:
            raise SensitivityError(f"frame {index} carries {len(frame)} bytes, not {width}x{height}x4")
    x0, y0, x1, y1 = lane
    before = from_start = 0
    outside = inside = 0
    for index, (a, b) in enumerate(zip(frames_a, frames_b)):
        differing = 0
        for y in range(height):
            row = y * width * 4
            for x in range(width):
                at = row + x * 4
                if a[at : at + 4] != b[at : at + 4]:
                    differing += 1
                    if x0 <= x < x1 and y0 <= y < y1:
                        inside += 1
                    else:
                        outside += 1
        if differing:
            if index < window_start:
                before += 1
            else:
                from_start += 1
    total_from_start = max(0, len(frames_a) - window_start)
    return {
        "frames_compared": len(frames_a),
        "window_start": window_start,
        "A_frames_before_start": before,
        "B_frames_from_start": from_start,
        "B_frames_from_start_total": total_from_start,
        "C_pixels_outside_lane": outside,
        "D_pixels_inside_lane": inside,
        "lane": {"x0": x0, "y0": y0, "x1": x1, "y1": y1},
    }


def require_measured(report: dict, *, expect_page_level: bool = False) -> dict:
    """Judge a four-number report the way the decision map said it would be judged."""
    if report["A_frames_before_start"] != 0:
        raise SensitivityError(
            f"{report['A_frames_before_start']} frames differ before the governed beat's window start"
        )
    if report["B_frames_from_start"] == 0:
        raise SensitivityError("no frame differs from the governed beat's window start; the decision is decorative")
    if not expect_page_level and report["C_pixels_outside_lane"] != 0:
        raise SensitivityError(f"{report['C_pixels_outside_lane']} pixels differ outside the governed lane")
    if report["D_pixels_inside_lane"] == 0:
        raise SensitivityError("no pixel differs inside the governed lane")
    return report
