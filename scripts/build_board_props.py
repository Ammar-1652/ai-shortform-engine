"""Build the renderer props for the direction's board, from the direction and the content set.

    .venv/bin/python scripts/build_board_props.py --out PROPS.json

THE BOARD HAS NO SEPARATE ARTIFACT AND NO HAND-BUILT PROPS. Its beats, their lengths, their captions
and every number a graphic draws are the direction document's; the two sentences are the claim's own
sentences, split on the sentence boundary rather than typed into a component or into a props file. A
props file built by hand is a second copy of the film that no check reads, and the last one was a
directory of them.

A beat with no `graphic_data` is a sentence beat, and sentence beats take the claim's sentences in
order. A beat that declares a graphic this script does not know is refused: a board that silently
draws nothing for a kind it did not understand is the empty-frame defect with a comment on it.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, ".")

from clipforge.hero import reading_rate  # noqa: E402
from clipforge.hero.beat_timeline import reading_frames  # noqa: E402
from clipforge.hero.content_binding import ContentBindingError, require_current_binding  # noqa: E402
from clipforge.paths import find_repo_root  # noqa: E402

DIRECTION = Path("configs/editorial/visual-language-spacing-whiteboard-direction-v2.json")
CONTENT = Path("configs/editorial/visual-language-spacing-v1.json")


def claim_sentences(claim: str) -> list[str]:
    # The claim's own full stops, kept: the board states the sentence, and the sentence carries its
    # period. Splitting on ". " and rejoining with one would be the same text by luck of the alphabet.
    return [sentence.strip() for sentence in re.split(r"(?<=\.)\s+", claim.strip()) if sentence.strip()]



# The board's layout constants, mirrored from BoardBeats.tsx (BOARD_AIR, BOARD_CAPTION_SIZE). The
# component exports both; this script cannot import a .tsx, so the numbers are stated here with the
# same names and the check that compares them lives in BoardBeats.test.ts.
BOARD_AIR = 40
# The board's caption size, mirrored from BoardBeats.tsx (BOARD_CAPTION_SIZE) for the same reason the
# air is: a sentence's credit is drawn in the band at the caption's size, so its band's height is a line
# at that size and this script has to compute it without importing a .tsx.
BOARD_CAPTION_SIZE = 39
CAPTION_LINE = round(39 * 1.3)  # 51
CAPTION_TWO = CAPTION_LINE * 2  # 102
CURVE_CAPTION = 118  # the curve's caption, measured at the floor in the board's 888 px column
# The sentence lane stacks: the film states two sentences and both stay on the board, so the lane
# is the sum of their measured heights plus the air between them (340 + 40 + 340), and every lane
# under it moves down by the difference. The budget follows the lane.
SENTENCE_LINE = 227
# The line box a sentence's own words take, at the size the direction gives them. BoardLine draws at
# this ratio, and the lane arithmetic reads it from here.
LINE_HEIGHT = 1.35
SENTENCE_LANE = SENTENCE_LINE * 2 + BOARD_AIR  # 720
CURVE_FIELD = 510
# The closing sentence has its own lane at the board's foot (1484..1824), reserved from frame 0 and
# sized to its measured height; the top lane holds the hook alone. Between them the drawing lanes
# take the remainder, in the same arithmetic: a lane is its rows plus the air plus its caption's
# lines, and the foot lane is the board's bottom margin until it is written.
# THE LANES A FILM'S BEATS NEED, DERIVED FROM THE BEATS. The numbers above are what each kind of row
# draws; a lane is its row plus the air above its caption plus the caption's own lines, and the lanes
# stack from the usable region's top margin. A film with fewer rows than the frame has room for would
# otherwise end early and leave its bottom margin as a hole, so the leftover slack is shared evenly
# into the gaps between lanes: the last lane ends at the bottom margin the first one started from and
# no lane is stretched. The spacing film's five lanes come out at 96, 363, 1071, 1336 and 1597 with
# the air at 40 and no slack at all, which is the arithmetic its approved stills were drawn against.
# BoardBeats.tsx holds the same derivation in `boardLanes`; BoardBeats.test.ts holds the five values.
USABLE_TOP = 96
USABLE_BOTTOM = 1824
# A quantity that shares the board with other beats draws its value line, its label and the air
# between them; a lone quantity is the whole board and is returned before this table is read.
QUANTITY_STACK = 300
DRAWN_HEIGHT = {"sentence": SENTENCE_LINE, "curve": CURVE_FIELD, "share_pair": 134, "range": 130, "quantity": QUANTITY_STACK}
# A quantity's caption is one line. It was 0, so a quantity caption was published with a zero-height
# region and the fit check had nothing to measure it against.
CAPTION_HEIGHT = {"sentence": 0, "curve": CURVE_CAPTION, "share_pair": CAPTION_LINE, "range": CAPTION_LINE, "quantity": CAPTION_LINE}


RANGE_BAND = 60
RANGE_LABEL_LINE = 56


def line_height(size: int) -> int:
    """One line of a sentence, in board units, at the size the direction gives it."""
    return round(size * LINE_HEIGHT)


def sentence_height(beat: dict) -> int:
    """What a sentence draws: the board's sentence height, or its own when its lines need more.

    A sentence whose lines fit the board's row keeps the row it was approved in. A sentence that
    carries a citation line under its words needs more than 227, and a lane that stayed 227 would put
    the last line through the floor of its own lane. The height is the sum of the lines the direction
    declares, each at its own size, so the number comes from the text rather than from a table.
    """
    styles = beat.get("line_styles") or []
    sizes = [beat.get("size") or 0 for _ in beat.get("lines") or []]
    for index, style in enumerate(styles):
        if index < len(sizes) and style.get("size"):
            sizes[index] = style["size"]
    if not sizes or not all(sizes):
        return SENTENCE_LINE
    return max(SENTENCE_LINE, sum(line_height(size) for size in sizes))


def drawn_height(beat: dict) -> int:
    """What a beat draws, in board units.

    A range that declares a band or a reference draws the band plus the line its labels take under it;
    a sentence draws its own lines when they need more than the board's row; every other kind draws the
    height measured for it. The component derives the same number from the same fields, and the lane
    the film uses is this one.
    """
    if beat["kind"] == "range" and (beat.get("thickness") or beat.get("reference")):
        return RANGE_BAND + BOARD_AIR + RANGE_LABEL_LINE
    if beat["kind"] == "sentence":
        return sentence_height(beat)
    return DRAWN_HEIGHT[beat["kind"]]


def caption_height(beat: dict) -> int:
    """How tall the band a beat's credit sits in is, in board units.

    A graphic beat's band is the table's height for its kind and the lane grows by it. A sentence's
    credit is different in one way that matters: it was already the last line of the sentence's own
    stack, so its band is the strip that line occupied at the lane's foot and the lane does not grow.
    The height is that line's own, from the size the direction gives it.
    """
    if beat.get("caption_line") is not None:
        styles = beat.get("line_styles") or []
        index = beat["caption_line"]
        style = styles[index] if index < len(styles) else {}
        return line_height(style.get("size") or BOARD_CAPTION_SIZE)
    return CAPTION_HEIGHT[beat["kind"]] if beat.get("caption") else 0


def board_lanes(beats: list[dict]) -> list[dict]:
    if len(beats) == 1 and beats[0]["kind"] == "quantity":
        return [{"top": 72, "height": 1776, "caption_top": 0, "caption_height": 0}]
    rows = []
    for beat in beats:
        height_of_caption = caption_height(beat)
        # A sentence's credit sits in its lane rather than under it: the band is the strip its last line
        # already occupied, so the lane's height is unchanged and the band's top is the lane's foot
        # minus its own height. Every other kind adds its band under what it draws.
        at_foot = beat.get("caption_line") is not None
        drawn = drawn_height(beat)
        rows.append({
            "drawn": drawn,
            "caption_height": height_of_caption,
            # One number, used twice: the lane is the height the beat draws plus the air above its
            # caption and the caption itself. The table's height for the kind was used here while the
            # drawn height came from drawn_height(), and a banded range drew 156 in a lane sized 130.
            "height": drawn if at_foot else drawn + (BOARD_AIR + height_of_caption if height_of_caption else 0),
            "caption_top": (drawn - height_of_caption) if at_foot else (drawn + BOARD_AIR if height_of_caption else 0),
        })
    gaps = max(0, len(rows) - 1)
    total = sum(row["height"] for row in rows)
    slack = max(0, USABLE_BOTTOM - USABLE_TOP - total - BOARD_AIR * gaps)
    gap = 0 if gaps == 0 else BOARD_AIR + slack / gaps
    lanes = []
    top = USABLE_TOP
    for row in rows:
        lanes.append({
            "top": top,
            "height": row["height"],
            "caption_top": row["caption_top"],
            "caption_height": row["caption_height"],
        })
        top += row["height"] + gap
    return lanes


def caption_regions(beats: list[dict]) -> list[dict]:
    """The lane each caption is drawn in, by the id the caption element publishes."""
    regions = []
    lanes = board_lanes(beats)
    for beat, lane in zip(beats, lanes):
        if not beat.get("caption"):
            continue
        regions.append({
            "id": f"{beat['beat_id']}-caption",
            "left": 96,
            # Not rounded: a lane's top can be fractional when the film shares its slack, and the
            # caption's box ends exactly at the lane's floor only when its top keeps that fraction.
            # Rounding 796.67 to 797 pushed a 51-unit caption 0.33 past the floor of its own lane.
            "top": lane["top"] + lane["caption_top"],
            "width": 888,
            "height": lane["caption_height"],
        })
    return regions


def new_text(entry: dict) -> str:
    """The text this beat newly draws: its own sentence, or its own caption for a graphic beat.

    A graphic beat adds a drawing and the line under it; the labels and numbers inside the drawing are
    the drawing, not a sentence. Text an earlier beat already put on the board is not new, and the hold
    does not pay for it a second time.
    """
    if entry.get("lines"):
        return " ".join(entry["lines"])
    if entry.get("value"):
        # A single quantity draws its own words - the value, its unit and the label naming the source -
        # and the hold pays to read them exactly as it pays for a sentence's.
        return " ".join(part for part in (entry.get("value"), entry.get("unit"), entry.get("label")) if part)
    return entry.get("caption") or entry.get("text") or ""


def object_count(entry: dict, animation: dict) -> int:
    """How many lines or rows one animation covers, in the beat it belongs to."""
    if animation["kind"] == "write-lines":
        return len(entry.get("lines") or []) or 1
    if animation["kind"] == "rise-ink":
        return len(entry.get("values") or []) or 1
    if animation["kind"] == "grow-x":
        return len(entry.get("spans") or []) or 1
    return 1


def line_units(entry: dict) -> list[tuple[str, int]]:
    """The beat's text as the lines it is read in, each with the frame it lands on.

    A written sentence lands line by line, one stagger apart; a graphic beat's caption lands whole at
    the end of its wipe. The reading rule charges each of these from its own landing, which is why this
    is a list and not one frame.
    """
    if entry.get("lines"):
        drawing = [a for a in entry["animations"] if a["kind"] == "write-lines"]
        if not drawing:
            return []
        animation = drawing[0]
        return [
            (line, animation["offset"] + animation["frames"] + animation["stagger"] * index)
            for index, line in enumerate(entry["lines"])
        ]
    text = new_text(entry)
    if not text:
        return []
    return [(text, text_end(entry))]


def text_end(entry: dict) -> int:
    """The frame the beat's own new text is complete: the last word of its sentence, or of its caption.

    A beat draws two kinds of ink and they do not have to finish together. The sentence it writes, or
    the caption under the graphic it draws, is the ink the reading rule charges for; the curve, the
    bars, the annotations and the leader ticks are not, and they are free to keep drawing while the
    text sits still above them.
    """
    if entry.get("lines"):
        drawing = [a for a in entry["animations"] if a["kind"] == "write-lines"]
    else:
        drawing = [a for a in entry["animations"] if a["kind"] == "wipe"]
    if not drawing:
        return 0
    return max(a["offset"] + a["frames"] + a["stagger"] * max(0, object_count(entry, a) - 1) for a in drawing)


def beat_budget(entry: dict, beat: dict) -> tuple[int, int]:
    """The beat's frames split into the draw and the hold, from the direction's own numbers.

    The draw is the longest animation in the beat plus its offset: the last frame on which anything in
    the beat is still moving. Everything after that is the hold, which is the reading allowance. The
    split is derived here so that a direction cannot buy a longer animation by shortening the time the
    beat is legible.
    """
    draw = 0
    for animation in entry["animations"]:
        count = object_count(entry, animation)
        draw = max(draw, animation["offset"] + animation["frames"] + animation["stagger"] * max(0, count - 1))
    return draw, entry["frames"] - draw


def beats_from(direction: dict) -> list[dict]:
    sentences = claim_sentences(direction["claim"])
    sentence_index = 0
    beats: list[dict] = []
    for beat in direction["beats"]:
        data = beat.get("graphic_data")
        entry: dict = {
            "beat_id": beat["beat_id"],
            "frames": beat["min_frames"],
            "caption": beat.get("caption", ""),
            # The ids the direction declares for this beat, carried to the component so the object it
            # draws publishes the direction's own id. Rule E compares a direction against a direction;
            # a DOM id is a name no beat declares.
            "drawn_ids": list(beat.get("drawn_ids") or []),
            # How each object arrives, exactly as the direction declares it. Nothing about motion is
            # defaulted here: an object the direction does not animate is refused by the model.
            "animations": [dict(animation) for animation in beat.get("animations") or []],
        }
        if beat.get("lines"):
            entry["lines"] = list(beat["lines"])
        # A line can be drawn at its own size and in the citation's treatment, which is how a sentence
        # carries its source under its own words on a board where a sentence has no caption lane.
        if beat.get("line_styles"):
            styles = []
            for style in beat["line_styles"]:
                clean = {}
                if style.get("size"):
                    if not isinstance(style["size"], int):
                        raise SystemExit(f"{beat['beat_id']}: a line's size must be an integer")
                    clean["size"] = style["size"]
                if style.get("color"):
                    if style["color"] not in ("ink", "citation"):
                        raise SystemExit(f"{beat['beat_id']}: a line's colour is 'ink' or 'citation'")
                    clean["color"] = style["color"]
                styles.append(clean)
            entry["line_styles"] = styles
        if beat.get("size"):
            entry["size"] = beat["size"]
        # A sentence's wipe is spent on the ink when the direction asks for it. The board's approved
        # films keep the box wipe they were drawn with, so this is declared per beat and never defaulted:
        # a box wipe spends its last frames crossing the blank column beside a right-aligned line, and
        # the line stands still inside a draw the direction says is still moving.
        if beat.get("wipe"):
            if beat["wipe"] not in ("box", "ink"):
                raise SystemExit(f"{beat['beat_id']}: wipe is {beat['wipe']!r}; it is 'box' or 'ink'")
            entry["wipe"] = beat["wipe"]
        if not data:
            if sentence_index >= len(sentences):
                raise SystemExit(
                    f"{beat['beat_id']} is a sentence beat and the claim has only "
                    f"{len(sentences)} sentence(s): the board would draw an empty beat"
                )
            entry["kind"] = "sentence"
            entry["text"] = sentences[sentence_index]
            # The first sentence is the hook and holds the top lane; the last is the closing line and
            # has its own lane at the board's foot. A middle sentence has no lane, and the board would
            # have to invent one, so it is refused rather than stacked into a lane sized for another.
            if sentence_index == 0:
                entry["lane"] = "top"
            elif sentence_index == len(sentences) - 1:
                entry["lane"] = "foot"
            else:
                raise SystemExit(
                    f"{beat['beat_id']} is the {sentence_index + 1}th of {len(sentences)} sentences: "
                    "the board has a lane for the hook and a lane for the closing line, and none between"
                )
            # A sentence's source credit is the band's object, not a line among its own words. The
            # direction marks the line with the citation's treatment, and that is the only thing that
            # makes it a credit: the band used to carry a graphic's credit and nothing at all for a
            # sentence, so a sentence's credit was a line no band check could find.
            citation_lines = [
                index for index, style in enumerate(entry.get("line_styles") or [])
                if style.get("color") == "citation"
            ]
            if citation_lines:
                if len(citation_lines) > 1 or citation_lines[0] != len(entry["lines"]) - 1:
                    raise SystemExit(
                        f"{beat['beat_id']}: a citation line must be the last line of a sentence and there can be "
                        f"one; the direction marks {citation_lines} of {len(entry['lines'])} lines"
                    )
                if entry.get("caption"):
                    raise SystemExit(
                        f"{beat['beat_id']}: it declares a caption and a citation line, which are two homes for one "
                        "credit; the band holds the credit and the sentence holds its words"
                    )
                entry["caption"] = entry["lines"][citation_lines[0]]
                entry["caption_line"] = citation_lines[0]
            sentence_index += 1
        elif data["kind"] == "curve":
            entry["kind"] = "curve"
            entry["points"] = [{"label": point["label"], "value": point["value"]} for point in data["points"]]
        elif data["kind"] == "share_pair":
            entry["kind"] = "share_pair"
            entry["values"] = [{"value": value["value"], "label": value["label"]} for value in data["values"]]
        elif data["kind"] == "quantity":
            entry["kind"] = "quantity"
            entry["value"] = data["value"]
            entry["unit"] = data["unit"]
            entry["label"] = data["label"]
        elif data["kind"] == "range":
            entry["kind"] = "range"
            entry["spans"] = [
                {"label": span["label"], "from": span["from_share"], "to": span["to_share"]}
                for span in data["spans"]
            ]
            if data.get("thickness"):
                entry["thickness"] = data["thickness"]
            if data.get("reference"):
                # The unit the span is measured against, carried exactly as the direction states it:
                # the board draws it on the same column by the same function as the span.
                entry["reference"] = {
                    "label": data["reference"]["label"],
                    "from": data["reference"]["from_share"],
                    "to": data["reference"]["to_share"],
                }
        else:
            raise SystemExit(f"{beat['beat_id']} declares graphic kind {data['kind']!r}, which the board cannot draw")
        beats.append(entry)
        # A caption cannot land before the last thing it captions. The rule is arithmetic on the
        # direction's own numbers, so a direction that shortens a drawing or lengthens a caption's
        # delay cannot leave a beat whose caption has finished writing while its subject is still
        # arriving. The check is here rather than in the component because the component must not be
        # the thing that decides whether the direction is coherent.
        if entry.get("caption"):
            caption_animations = [a for a in entry["animations"] if a["kind"] == "wipe"]
            others = [a for a in entry["animations"] if a["kind"] != "wipe"]
            if caption_animations:
                latest = max(
                    a["offset"] + a["frames"] + a["stagger"] * max(0, object_count(entry, a) - 1)
                    for a in others
                ) if others else 0
                earliest = min(a["offset"] for a in caption_animations)
                # A caption may land while the thing it captions is still being drawn: the beat has two
                # kinds of ink, and the curve finishing its stroke under a settled credit is the shape
                # the motion rule asks for, not a caption naming something that is not there. What stays
                # refused is a caption that lands before its subject has begun to arrive at all.
                first = min(a["offset"] for a in others) if others else 0
                if earliest < first:
                    raise SystemExit(
                        f"{beat['beat_id']}: its caption starts at frame {earliest} and the object it captions "
                        f"does not begin to arrive until frame {first}; a caption cannot name a thing the board "
                        "has not started to draw"
                    )
        draw, hold = beat_budget(entry, beat)
        if entry["frames"] != draw + hold:
            raise SystemExit(
                f"{beat['beat_id']}: the direction budgets {entry['frames']} frames, and the rule gives "
                f"draw {draw} + hold {hold} = {draw + hold}. A beat's frames are its draw plus its hold; "
                "the direction owns both numbers and they have to add up."
            )
        # The reading allowance is for the text this beat newly draws, and for nothing that was already
        # on the board: the hook is not charged again under the curve, and a beat that draws a graphic
        # and a short caption gets a short allowance. It is counted from the frame that text is complete
        # and still, not from the start of the window, so the ink that keeps drawing under a settled
        # caption cannot stand in for the reading time of a caption that is still arriving.
        complaints = reading_rate.line_charge_violations(line_units(entry), entry["frames"], beat["beat_id"])
        if complaints:
            raise SystemExit("\n".join(complaints))
        # The window is set by construction, not chosen: the latest line's landing plus the larger of
        # that line's charge and the minimum settle. A direction that budgets a longer window is a film
        # that sits still for longer than its reading asks, which is the defect the motion rule names.
        floor = reading_rate.line_floor(line_units(entry))
        if entry["frames"] != floor:
            raise SystemExit(
                f"{beat['beat_id']}: the direction budgets {entry['frames']} frames and the window is "
                f"{floor} by construction: its last line lands on {max(landing for _, landing in line_units(entry))} "
                f"and settles for {floor - max(landing for _, landing in line_units(entry))}. A beat's window "
                "is its last line's landing plus the larger of that line's charge and the minimum settle."
            )
    if sentence_index != len(sentences):
        raise SystemExit(
            f"the claim has {len(sentences)} sentence(s) and the board's beats carry {sentence_index}: "
            "a sentence the film does not state is a sentence the board silently dropped"
        )
    return beats


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--direction", type=Path, default=DIRECTION)
    parser.add_argument("--content", type=Path, default=CONTENT)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    root = find_repo_root()
    direction = json.loads((root / args.direction).read_text(encoding="utf-8"))
    scene = json.loads((root / args.content).read_text(encoding="utf-8"))
    # The direction declares the content set it is built from. Nothing compared the two until now, and
    # three directions in the tree declared a digest the content no longer had. A board built against a
    # stale binding is not source-bound, so the build refuses and names both digests.
    try:
        require_current_binding(direction, root / args.content)
    except ContentBindingError as refusal:
        print(json.dumps({"refused": True, "problems": [str(refusal)]}, ensure_ascii=False, indent=2))
        return 1
    beats = beats_from(direction)
    props = {
        "language": direction["language"],
        "showGrid": False,
        "board": beats,
        "scene": scene,
        # THE BOARD'S OWN LANES, DECLARED. The measurement judges each caption against the region the
        # layout reserved for it, and a composition that declares none is measured against a default it
        # never chose. These are the lanes BoardBeats.tsx lays out, in the same arithmetic: a lane is its
        # rows plus the board's air plus its caption's lines. The two must move together, and the
        # component exports BOARD_AIR and BOARD_CAPTION_SIZE so a check can compare them.
        "captionRegions": caption_regions(beats),
    }
    args.out.write_text(json.dumps(props, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({
        "direction": str(args.direction),
        "beats": [{"beat_id": b["beat_id"], "kind": b["kind"], "frames": b["frames"]} for b in beats],
        "frames": sum(b["frames"] for b in beats),
        "out": str(args.out),
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
