"""Content coverage for a direction's claims, checked on the output as well as the input.

Section 14 of the Round 41 brief: the same information about 839 assessments across 317 experiments
appears in two rows of the Swiss Spacing film. The duplicate is in the scene's statements array, not in
the direction's beats, so a contract-only check would have passed it: the direction for that film
carries placeholder beat text and the words on screen come from the scene. This module therefore reads
both, and reports what it finds against a declared set of required claims.

What it can say, and the five outcomes the brief names:

  distinct_required_claims   every required claim appears somewhere in the output
  intended_order             the claims first appear in the order the direction declares
  unintended_duplicate       two statements or beats assert the same fact, and nothing declares it
  declared_repetition        the same fact twice, with a record naming its purpose and its reason
  missing_required_claim     a required claim is nowhere in the output

A duplicate is decided on the numbers a statement states and the words it shares, not on its string:
two rows about "839 assessments across 317 experiments" are the same fact whether or not one of them
says "meta-analysis" and the other says "Cepeda and colleagues". String equality would have passed the
spacing film, which is the defect this module exists for.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Iterable, Literal

# The Arabic-Indic digits, and the separators that go with them: U+066C is the thousands separator and
# U+066B the decimal one, so "١٬٣٥٤" is one number and not two.
_ARABIC_INDIC = str.maketrans({"\u0660": "0", "\u0661": "1", "\u0662": "2", "\u0663": "3", "\u0664": "4", "\u0665": "5", "\u0666": "6", "\u0667": "7", "\u0668": "8", "\u0669": "9", "\u066c": "", "\u066b": "."})
_NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")
# Words that carry no claim of their own: they appear in almost every sentence about a study, so
# sharing them says nothing about two rows stating the same fact.
_STOPWORDS = {
    "في", "من", "على", "إلى", "عن", "أن", "التي", "الذي", "مع", "بعد", "قبل", "هذا", "هذه",
    "the", "and", "of", "in", "to", "a", "an", "is", "are", "that", "with", "for",
}


def numbers_in(text: str) -> set[str]:
    """The numbers a statement states, normalised, so 1,354 and 1354 are one number."""
    normalised = text.translate(_ARABIC_INDIC)
    found: set[str] = set()
    for raw in _NUMBER.findall(normalised):
        cleaned = raw.replace(",", "")
        # A range states both ends: "20-40" is 20 and 40, not the string "20-40".
        if "." in cleaned:
            cleaned = cleaned.rstrip("0").rstrip(".") if "." in cleaned else cleaned
        found.add(cleaned)
    for low, high in re.findall(r"(\d+)\s*-\s*(\d+)", normalised):
        found.update({low, high})
    return found


def words_in(text: str) -> set[str]:
    words = {word.strip("،.:;()[]«»\"'") for word in text.split()}
    return {word for word in words if word and word not in _STOPWORDS and not _NUMBER.fullmatch(word)}


@dataclass(frozen=True)
class Claim:
    claim_id: str
    fact: str
    evidence_id: str
    numbers: frozenset[str] = field(default_factory=frozenset)


@dataclass(frozen=True)
class Repetition:
    claim_id: str
    purpose: Literal["opening_emphasis", "later_payoff", "other"]
    reason: str


@dataclass(frozen=True)
class RequiredClaims:
    claims: tuple[Claim, ...]
    order: tuple[str, ...]
    repetitions: tuple[Repetition, ...] = ()


@dataclass(frozen=True)
class Statement:
    """One place the output states something: a scene statement or a beat's display text."""

    source: Literal["scene", "beat"]
    index: int
    text: str
    beat_id: str | None = None

    @property
    def label(self) -> str:
        return f"{self.source}[{self.index}]" + (f" {self.beat_id}" if self.beat_id else "")


@dataclass(frozen=True)
class Finding:
    kind: Literal[
        "distinct_required_claims",
        "intended_order",
        "unintended_duplicate",
        "declared_repetition",
        "missing_required_claim",
    ]
    detail: str
    statements: tuple[str, ...] = ()
    numbers: tuple[str, ...] = ()


def _same_fact(a: Statement, b: Statement) -> tuple[bool, tuple[str, ...]]:
    """Whether two statements assert one fact, and the numbers they share when they do."""
    shared = numbers_in(a.text) & numbers_in(b.text)
    # Two numbers in common is the conservative bar: a single shared year is how two unrelated rows
    # mention 2006, and flagging that would make the check noise a writer learns to ignore.
    if len(shared) < 2:
        return False, ()
    if not (words_in(a.text) & words_in(b.text)):
        return False, ()
    return True, tuple(sorted(shared))


def coverage(required: RequiredClaims, statements: Iterable[Statement]) -> list[Finding]:
    rows = list(statements)
    findings: list[Finding] = []

    # Duplicates first: this is the finding the spacing film had to produce, and it is decided on what
    # the output says rather than on what the direction promised.
    declared = {repetition.claim_id for repetition in required.repetitions}
    seen_pairs: set[tuple[int, int]] = set()
    for i, first in enumerate(rows):
        for j in range(i + 1, len(rows)):
            second = rows[j]
            same, shared = _same_fact(first, second)
            if not same or (i, j) in seen_pairs:
                continue
            seen_pairs.add((i, j))
            # A declared repetition names the claim it repeats; the claim's own numbers have to be the
            # numbers these two rows share, or the record is about a different fact.
            by_id = {claim.claim_id: claim for claim in required.claims}
            declared_here = [
                repetition
                for repetition in required.repetitions
                if set(shared) == set(by_id[repetition.claim_id].numbers)
                and repetition.claim_id in declared
                and repetition.claim_id in by_id
            ]
            if declared_here:
                findings.append(
                    Finding(
                        kind="declared_repetition",
                        detail=(
                            f"{first.label} and {second.label} state the same fact and the direction declares it: "
                            + "; ".join(f"{item.claim_id} ({item.purpose}) {item.reason}" for item in declared_here)
                        ),
                        statements=(first.label, second.label),
                        numbers=shared,
                    )
                )
            else:
                findings.append(
                    Finding(
                        kind="unintended_duplicate",
                        detail=(
                            f"{first.label} and {second.label} assert the same fact; they share the numbers "
                            f"{', '.join(shared)} and no repetition is declared for it"
                        ),
                        statements=(first.label, second.label),
                        numbers=shared,
                    )
                )

    # Which claims the output actually carries, and where they first appear.
    first_seen: dict[str, int] = {}
    for claim in required.claims:
        wanted = set(claim.numbers) if claim.numbers else numbers_in(claim.fact)
        position = next(
            (index for index, row in enumerate(rows) if wanted and wanted <= numbers_in(row.text)),
            None,
        )
        if position is None:
            findings.append(
                Finding(
                    kind="missing_required_claim",
                    detail=(
                        f"{claim.claim_id} ({claim.fact}) is not stated anywhere in the output; "
                        f"it needs the numbers {', '.join(sorted(wanted)) or '(none declared)'}"
                    ),
                )
            )
        else:
            first_seen[claim.claim_id] = position
            findings.append(
                Finding(
                    kind="distinct_required_claims",
                    detail=f"{claim.claim_id} appears at {rows[position].label}",
                    statements=(rows[position].label,),
                    numbers=tuple(sorted(wanted)),
                )
            )

    expected = [claim_id for claim_id in required.order if claim_id in first_seen]
    actual = [claim_id for claim_id, _ in sorted(first_seen.items(), key=lambda item: item[1])]
    if expected and expected != actual:
        findings.append(
            Finding(
                kind="intended_order",
                detail=f"declared order {expected} but the output first states them as {actual}",
            )
        )
    elif expected:
        findings.append(Finding(kind="intended_order", detail=f"declared order kept: {expected}"))

    return findings


def summary(findings: Iterable[Finding]) -> dict[str, int]:
    counts: dict[str, int] = {}
    for finding in findings:
        counts[finding.kind] = counts.get(finding.kind, 0) + 1
    return counts
