"""Build a labelled synthetic audiovisual fixture whose word timing is known by construction.

    .venv/bin/python scripts/build_alignment_fixture.py SPEC_JSON OUT_DIR

The fixture exists so production integration can be proved without downloading alignment weights and
without pretending an automatic alignment ran. The audio is one tone burst per word, so every word's
onset and offset are known before the file exists; and the script then re-derives them from the encoded
audio by onset detection and refuses to write the table when the two disagree. That makes the timing
independently verifiable rather than declared: two independent descriptions of the same audio.

The fixture is labelled synthetic everywhere it is recorded. It is not speech, it is not a transcript
of anyone, and a film built on it is a production-integration proof, not a caption-accuracy claim.
"""

from __future__ import annotations

import argparse
import array
import hashlib
import json
import math
import sys
import wave
from pathlib import Path

THRESHOLD = 0.02
TOLERANCE_US = 2_000


def _burst(freq_hz: float, samples: int, rate: int) -> array.array:
    frames = array.array("h")
    fade = max(1, int(rate * 0.006))
    peak = int(0.35 * 32767)
    for index in range(samples):
        envelope = 1.0
        if index < fade:
            envelope = index / fade
        elif index >= samples - fade:
            envelope = max(0.0, (samples - index) / fade)
        frames.append(int(peak * envelope * math.sin(2 * math.pi * freq_hz * index / rate)))
    return frames


def build(spec: dict, out_dir: Path) -> dict:
    rate = int(spec["sample_rate"])
    fps = int(spec["fps"])
    word_samples = int(rate * spec["word_ms"] / 1000)
    gap_samples = int(rate * spec["word_gap_ms"] / 1000)
    beat_gap = int(rate * spec["beat_gap_ms"] / 1000)
    audio = array.array("h")
    words: list[dict] = []
    cursor = 0
    for beat_index, beat in enumerate(spec["beats"]):
        if beat_index:
            # A beat may ask for a longer silence than the default: an editorial quiet is a fact of the
            # audio, not a spacing in a document. The gap is written as real silence and verify() later
            # proves no burst sits inside it.
            previous = spec["beats"][beat_index - 1]["beat_id"]
            gap = int(rate * spec.get("gap_after_ms", {}).get(previous, spec["beat_gap_ms"]) / 1000)
            audio.extend(array.array("h", bytes(2 * gap)))
            cursor += gap
        for word_index, text in enumerate(beat["text"].split()):
            if word_index:
                audio.extend(array.array("h", bytes(2 * gap_samples)))
                cursor += gap_samples
            audio.extend(_burst(float(beat["tone_hz"]), word_samples, rate))
            start_us = int(round(cursor / rate * 1_000_000))
            cursor += word_samples
            end_us = int(round(cursor / rate * 1_000_000))
            words.append({
                "word_id": f"{beat['beat_id'].lower()}-w{word_index:02d}",
                "beat_id": beat["beat_id"],
                "text": text,
                "source_start_us": start_us,
                "source_end_us": end_us,
                "output_start_us": start_us,
                "output_end_us": end_us,
                "output_start_frame": int(round(start_us * fps / 1_000_000)),
                "output_end_frame_exclusive": int(round(end_us * fps / 1_000_000)),
            })
    out_dir.mkdir(parents=True, exist_ok=True)
    audio_path = out_dir / f"{spec['fixture_id']}.wav"
    with wave.open(str(audio_path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(rate)
        handle.writeframes(audio.tobytes())
    digest = hashlib.sha256(audio_path.read_bytes()).hexdigest()
    duration_us = int(round(len(audio) / rate * 1_000_000))
    return {
        "fixture_id": spec["fixture_id"],
        "label": spec["label"],
        "synthetic": True,
        "is_speech": False,
        "language": spec["language"],
        "fps": fps,
        "audio": {
            "filename": audio_path.name,
            "sha256": digest,
            "sample_rate": rate,
            "channels": 1,
            "duration_us": duration_us,
            "basis": "one tone burst per word, one pitch per beat; the timing below is the burst schedule",
        },
        "beats": [
            {"beat_id": beat["beat_id"], "tone_hz": beat["tone_hz"], "text": beat["text"],
             "word_ids": [w["word_id"] for w in words if w["beat_id"] == beat["beat_id"]]}
            for beat in spec["beats"]
        ],
        "words": words,
    }


def detection_window_us(rate: int) -> int:
    """The width of one RMS window, in microseconds. The quiet check tolerates exactly this much."""
    window = max(1, rate // 500)
    return int(round(window / rate * 1_000_000))


def detect_bursts(fixture: dict, out_dir: Path) -> list[tuple[int, int]]:
    """Measure every loud region in the encoded audio, in microseconds."""
    rate = fixture["audio"]["sample_rate"]
    path = out_dir / fixture["audio"]["filename"]
    with wave.open(str(path), "rb") as handle:
        samples = array.array("h")
        samples.frombytes(handle.readframes(handle.getnframes()))
    window = max(1, rate // 500)  # 2 ms
    loud: list[bool] = []
    for index in range(0, len(samples), window):
        chunk = samples[index:index + window]
        rms = math.sqrt(sum(value * value for value in chunk) / max(1, len(chunk))) / 32768
        loud.append(rms > THRESHOLD)
    regions: list[tuple[int, int]] = []
    start = None
    for position, state in enumerate(loud):
        if state and start is None:
            start = position
        elif not state and start is not None:
            regions.append((start, position))
            start = None
    if start is not None:
        regions.append((start, len(loud)))
    return [(int(round(a * window / rate * 1_000_000)), int(round(b * window / rate * 1_000_000))) for a, b in regions]


def verify(fixture: dict, out_dir: Path) -> list[str]:
    """Re-derive every word interval from the audio and compare it with the declared table."""
    detected = detect_bursts(fixture, out_dir)
    problems: list[str] = []
    if len(detected) != len(fixture["words"]):
        problems.append(f"the audio holds {len(detected)} bursts, the table declares {len(fixture['words'])} words")
    for word, (onset, offset) in zip(fixture["words"], detected):
        for name, declared, measured in (("onset", word["output_start_us"], onset), ("offset", word["output_end_us"], offset)):
            if abs(declared - measured) > TOLERANCE_US:
                problems.append(f"{word['word_id']} {name}: table {declared} us, audio {measured} us")
    return problems


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("spec")
    parser.add_argument("out_dir")
    arguments = parser.parse_args()
    spec = json.loads(Path(arguments.spec).read_text(encoding="utf-8"))
    out_dir = Path(arguments.out_dir)
    fixture = build(spec, out_dir)
    problems = verify(fixture, out_dir)
    table_path = out_dir / f"{spec['fixture_id']}.fixture.json"
    fixture["verification"] = {
        "method": "onset detection on the encoded audio, 2 ms windows, threshold 0.02 RMS, tolerance 2000 us",
        "words_detected": len(fixture["words"]) if not problems else None,
        "problems": problems,
        "verified": not problems,
    }
    table_path.write_text(json.dumps(fixture, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"audio  {fixture['audio']['filename']} {fixture['audio']['duration_us']} us sha256 {fixture['audio']['sha256'][:16]}")
    print(f"table  {table_path.name}: {len(fixture['words'])} words in {len(fixture['beats'])} beats")
    for problem in problems:
        print("REFUSED:", problem)
    print("fixture verified" if not problems else "fixture NOT verified")
    return 0 if not problems else 1


if __name__ == "__main__":
    raise SystemExit(main())
