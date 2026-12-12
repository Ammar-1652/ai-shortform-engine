"""Stage the pinned caption fonts from exact-version artifacts.

The renderer never downloads a font. This bootstrap is the only supported way to put the
font files on a machine: every artifact is addressed by an exact version or commit recorded
in `configs/fonts/fonts.lock.json`, the artifact's own hash is checked before anything is
extracted, and each font's hash is checked before and after it is staged. A mutable
`latest`-style endpoint, a missing file or a changed hash fails loudly; a system font is
never substituted.

Two steps, because extraction needs a zstd-capable `tar` that a locked-down machine may
not expose:

1. fetch and verify the artifacts (no extraction):

       python scripts/bootstrap_fonts.py fetch --artifacts /tmp/font-artifacts

2. extract them yourself into one directory tree, then stage with hash checks:

       tar --zstd -xf /tmp/font-artifacts/ttf-dejavu-2.37+18+g9b5d1b2f-8-any.pkg.tar.zst \
         -C /tmp/font-artifacts/dejavu
       unzip -q /tmp/font-artifacts/NotoSansArabic-v2.013.zip -d /tmp/font-artifacts/arabic
       python scripts/bootstrap_fonts.py stage --from /tmp/font-artifacts --dest /some/dir/staged

`--verify-only DIR` re-checks an already staged directory against the lock.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
import urllib.parse
import urllib.request
from pathlib import Path

LOCK_PATH = Path("configs/fonts/fonts.lock.json")
HASH_LENGTH = 64
PACK_NAMES = ("core", "concat", "quran")


class FontBootstrapError(RuntimeError):
    """A pinned font could not be verified or staged."""


def load_lock(path: Path | None = None) -> dict:
    lock_path = path or LOCK_PATH
    if not lock_path.is_file():
        raise FontBootstrapError(f"font lock is missing: {lock_path}")
    return json.loads(lock_path.read_text(encoding="utf-8"))


def _is_hash(value: object) -> bool:
    return isinstance(value, str) and len(value) == HASH_LENGTH and all(c in "0123456789abcdef" for c in value)


def validate_lock(lock: dict) -> None:
    """Refuse a lock that could resolve to something other than one exact artifact."""
    fonts = lock.get("fonts")
    if not isinstance(fonts, list) or not fonts:
        raise FontBootstrapError("font lock holds no fonts")
    names = [font.get("staged_name") for font in fonts]
    if len(set(names)) != len(names):
        raise FontBootstrapError("font lock repeats a staged name")
    for pack, entry in (lock.get("packs") or {}).items():
        if pack not in PACK_NAMES:
            raise FontBootstrapError(f"unknown pack: {pack}")
        for name in entry.get("fonts", []):
            if name not in names:
                raise FontBootstrapError(f"pack {pack} names an unlisted font: {name}")
        if not entry.get("production_profiles"):
            raise FontBootstrapError(f"pack {pack} names no production profile")
    for font in fonts:
        name = font.get("staged_name")
        if not _is_hash(font.get("sha256")):
            raise FontBootstrapError(f"{name}: missing or malformed sha256")
        if not font.get("packs"):
            raise FontBootstrapError(f"{name}: names no pack")
        license_entry = font.get("license") or {}
        if not license_entry.get("spdx") or not license_entry.get("notice"):
            raise FontBootstrapError(f"{name}: license and notice must be recorded")
        if not font.get("language_coverage"):
            raise FontBootstrapError(f"{name}: language coverage must be recorded")
        artifact = font.get("artifact") or {}
        kind = artifact.get("kind")
        if kind == "unrecorded":
            if not artifact.get("note"):
                raise FontBootstrapError(f"{name}: an unrecorded artifact needs a note saying so")
            continue
        if kind not in {"arch-package", "release-zip", "git-file"}:
            raise FontBootstrapError(f"{name}: unknown artifact kind: {kind}")
        url = artifact.get("url") or ""
        if not url.startswith("https://"):
            raise FontBootstrapError(f"{name}: artifact URL must be https")
        if "latest" in url.lower():
            raise FontBootstrapError(f"{name}: mutable endpoint is not allowed: {url}")
        version = artifact.get("version")
        if not version or version not in urllib.parse.unquote(url):
            raise FontBootstrapError(f"{name}: artifact URL does not name its exact version")
        if kind == "git-file":
            if len(version) != 40:
                raise FontBootstrapError(f"{name}: git artifact must name a full commit")
        elif not _is_hash(artifact.get("sha256")):
            raise FontBootstrapError(f"{name}: artifact sha256 must be recorded")
        if not artifact.get("member"):
            raise FontBootstrapError(f"{name}: artifact member path must be recorded")


def fonts_for_pack(lock: dict, pack: str) -> list[dict]:
    entry = (lock.get("packs") or {}).get(pack)
    if entry is None:
        raise FontBootstrapError(f"unknown pack: {pack}")
    by_name = {font["staged_name"]: font for font in lock["fonts"]}
    return [by_name[name] for name in entry["fonts"]]


def hash_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_file(path: Path, expected: str, expected_bytes: int | None = None) -> None:
    if not path.is_file() or path.is_symlink():
        raise FontBootstrapError(f"not a regular file: {path}")
    if expected_bytes is not None and path.stat().st_size != expected_bytes:
        raise FontBootstrapError(f"size changed: {path} ({path.stat().st_size} != {expected_bytes})")
    actual = hash_file(path)
    if actual != expected:
        raise FontBootstrapError(
            f"hash changed: {path} ({actual} != {expected}); a new reviewed recipe is required"
        )


def fetch_artifacts(lock: dict, artifacts: Path) -> list[Path]:
    """Download every recorded artifact into `artifacts`, verifying each hash."""
    artifacts.mkdir(parents=True, exist_ok=True)
    written: list[Path] = []
    for font in lock["fonts"]:
        artifact = font.get("artifact") or {}
        if artifact.get("kind") == "unrecorded":
            print(f"skip {font['staged_name']}: upstream artifact is unrecorded")
            continue
        url = artifact["url"]
        target = artifacts / url.rsplit("/", 1)[-1]
        if target.is_file():
            verify_file(target, artifact["sha256"], artifact.get("bytes"))
            written.append(target)
            continue
        with urllib.request.urlopen(url, timeout=120) as response, target.open("wb") as handle:
            shutil.copyfileobj(response, handle)
        verify_file(target, artifact["sha256"], artifact.get("bytes"))
        written.append(target)
    return written


def stage(lock: dict, pack: str, extracted: Path, dest: Path) -> list[Path]:
    """Copy each pack font from an extracted artifact tree, verifying before and after."""
    dest.mkdir(parents=True, exist_ok=True)
    staged: list[Path] = []
    for font in fonts_for_pack(lock, pack):
        name = font["staged_name"]
        candidates = [extracted / name]
        member = (font.get("artifact") or {}).get("member")
        if member:
            candidates.append(extracted / member)
        source = next((path for path in candidates if path.is_file()), None)
        if source is None:
            raise FontBootstrapError(f"{name}: not found under {extracted}")
        verify_file(source, font["sha256"], font.get("bytes"))
        target = dest / name
        shutil.copyfile(source, target)
        verify_file(target, font["sha256"], font.get("bytes"))
        staged.append(target)
    return staged


def verify_staged(lock: dict, pack: str, dest: Path) -> list[str]:
    problems: list[str] = []
    for font in fonts_for_pack(lock, pack):
        path = dest / font["staged_name"]
        try:
            verify_file(path, font["sha256"], font.get("bytes"))
        except FontBootstrapError as error:
            problems.append(str(error))
    return problems


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=("check-lock", "fetch", "stage", "verify-only"))
    parser.add_argument("--lock", type=Path, default=LOCK_PATH)
    parser.add_argument("--artifacts", type=Path, help="directory for fetched artifacts")
    parser.add_argument("--from", dest="extracted", type=Path, help="directory holding extracted artifacts")
    parser.add_argument("--dest", type=Path, help="staging directory")
    parser.add_argument("--pack", default="core", choices=(*PACK_NAMES, "all"))
    arguments = parser.parse_args()

    lock = load_lock(arguments.lock)
    validate_lock(lock)
    packs = PACK_NAMES if arguments.pack == "all" else (arguments.pack,)

    if arguments.command == "check-lock":
        print(f"lock is valid: {len(lock['fonts'])} fonts, packs {', '.join(lock['packs'])}")
        return 0
    if arguments.command == "fetch":
        if arguments.artifacts is None:
            raise FontBootstrapError("fetch needs --artifacts")
        written = fetch_artifacts(lock, arguments.artifacts)
        print(f"verified {len(written)} artifacts in {arguments.artifacts}")
        return 0
    if arguments.command == "stage":
        if arguments.extracted is None or arguments.dest is None:
            raise FontBootstrapError("stage needs --from and --dest")
        for pack in packs:
            staged = stage(lock, pack, arguments.extracted, arguments.dest)
            print(f"staged {len(staged)} fonts for {pack} into {arguments.dest}")
        return 0
    if arguments.dest is None:
        raise FontBootstrapError("verify-only needs --dest")
    problems = [problem for pack in packs for problem in verify_staged(lock, pack, arguments.dest)]
    if problems:
        for problem in problems:
            print(problem)
        return 1
    print(f"staged fonts match the lock: {arguments.dest}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except FontBootstrapError as error:
        print(f"font bootstrap refused: {error}", file=sys.stderr)
        sys.exit(1)
