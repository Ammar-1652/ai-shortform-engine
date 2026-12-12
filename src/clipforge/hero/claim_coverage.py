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

# A prescription is not an assertion, and two rows that share a number are not stating the same fact
# when one of them tells the viewer what to do and the other reports what a study found. The markers
# below are explicit ones only: Arabic imperatives are recognised by these words, not by verb shape,
# so the classifier stays silent rather than guessing when a row is a plain report.
_DIRECTIVE_MARKERS = {
    # Arabic: explicit imperatives and deontic markers.
    "استخدم", "استعملي", "وزع", "وزّع", "وزعي", "وزّعي", "احفظ", "احفظي", "راجع", "راجعي",
    "ابدأ", "ابدئي", "اختر", "اختاري", "اجعل", "اجعلي", "خطط", "خطّط", "خصص", "خصّص",
    "طبق", "طبّق", "قسم", "قسّم", "كرر", "كرّر", "ذكر", "ذكّر", "حاول", "لا", "تجنب", "تجنّب",
    "يجب", "ينبغي", "الأفضل أن",
    # English: base-form openers and deontic markers.
    "use", "space", "review", "keep", "try", "add", "avoid", "start", "choose", "make",
    "should", "must", "don't", "do",
}


def numbers_in(text: str) -> set[str]:
    """The numbers a statement states, normalised, so 1,354 and 1354 are one number."""
    normalised = text.translate(_ARABIC_INDIC)
    found: set[str] = set()
    for raw in _NUMBER.findall(normalised):
        cleaned = raw.replace(",", "")
        if "." in cleaned:
            cleaned = cleaned.rstrip("0").rstrip(".")
        found.add(cleaned)
    # A range states both ends: "20-40" is 20 and 40, not the string "20-40".
    for low, high in re.findall(r"(\d+)\s*-\s*(\d+)", normalised):
        found.update({low, high})
    return found


def words_in(text: str) -> set[str]:
    words = {word.strip("،.:;()[]«»\"'") for word in text.split()}
    return {word for word in words if word and word not in _STOPWORDS and not _NUMBER.fullmatch(word)}


# A row that cites something reports what that thing found. That is a weaker signal than a marker, so
# it only ever yields "assertion"; without either signal the kind stays unknown.
_ATTRIBUTION = {"تحليل", "دراسة", "وجد", "وجدت", "قاس", "قاست", "أظهر", "أظهرت", "بيانات", "study", "analysis", "found", "measured", "reported"}
_YEAR = re.compile(r"\b(1[89]\d{2}|20\d{2})\b")


def statement_kind(text: str) -> Literal["assertion", "directive", "unknown"]:
    """Whether a statement reports something or tells the viewer to do something.

    "unknown" is the honest answer for a row with neither an imperative nor an attribution marker: the
    check would rather not classify than call a report a prescription, because that mistake either
    invents a duplicate or hides one.
    """
    tokens = {word.strip("،.:;()[]«»\"'") for word in text.split()}
    if tokens & _DIRECTIVE_MARKERS:
        return "directive"
    normalised = text.translate(_ARABIC_INDIC)
    if tokens & _ATTRIBUTION or _YEAR.search(normalised):
        return "assertion"
    return "unknown"


def study_years(text: str) -> set[str]:
    """The years a statement cites, which is how it names the study it is reporting."""
    return set(_YEAR.findall(text.translate(_ARABIC_INDIC)))


def _is_year(number: str) -> bool:
    return len(number) == 4 and number.startswith(("18", "19", "20"))


def contradiction(first: Statement, second: Statement, shared: tuple[str, ...]) -> str | None:
    """The shared figure one of them cannot both have come from, when the two name different studies.

    Two rows may not both be the origin of one number. A figure that two rows share while each row
    cites a different study is not a repetition and it is not a possible duplicate: it is the film
    saying where a number came from twice, with two answers, and the viewer has no way to choose.
    """
    figures = [number for number in shared if not _is_year(number)]
    if not figures:
        return None
    first_years, second_years = study_years(first.text), study_years(second.text)
    if not first_years or not second_years or (first_years & second_years):
        return None
    return (
        f"{first.label} and {second.label} both state {', '.join(figures)}, and each attributes it to a different "
        f"study ({', '.join(sorted(first_years))} against {', '.join(sorted(second_years))}); one number cannot have "
        f"two origins, so the film has to say where it came from once"
    )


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
    def kind(self) -> Literal["assertion", "directive", "unknown"]:
        return statement_kind(self.text)

    @property
    def label(self) -> str:
        return f"{self.source}[{self.index}]" + (f" {self.beat_id}" if self.beat_id else "")


@dataclass(frozen=True)
class Finding:
    kind: Literal[
        "distinct_required_claims",
        "intended_order",
        "unintended_duplicate",
        "contradictory_attribution",
        "possible_duplicate",
        "assertion_and_directive",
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
    by_id = {claim.claim_id: claim for claim in required.claims}
    seen_pairs: set[tuple[int, int]] = set()
    for i, first in enumerate(rows):
        for j in range(i + 1, len(rows)):
            second = rows[j]
            same, shared = _same_fact(first, second)
            if not same or (i, j) in seen_pairs:
                continue
            seen_pairs.add((i, j))

            # An assertion and its prescription are not one fact stated twice. Reporting that pair as a
            # duplicate would force a correct scene to be damaged to satisfy the check.
            if (first.kind == "directive") != (second.kind == "directive"):
                findings.append(
                    Finding(
                        kind="assertion_and_directive",
                        detail=(
                            f"{first.label} is {first.kind} and {second.label} is {second.kind}; they share "
                            f"the numbers {', '.join(shared)}, but a finding and the instruction drawn from it are "
                            f"not the same fact stated twice"
                        ),
                        statements=(first.label, second.label),
                        numbers=shared,
                    )
                )
                continue

            declared_here = [
                repetition
                for repetition in required.repetitions
                if repetition.claim_id in by_id
                and repetition.claim_id in declared
                and set(shared) == set(by_id[repetition.claim_id].numbers)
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
                continue

            contradiction_detail = contradiction(first, second, shared)
            if contradiction_detail is not None:
                findings.append(
                    Finding(
                        kind="contradictory_attribution",
                        detail=contradiction_detail,
                        statements=(first.label, second.label),
                        numbers=shared,
                    )
                )
                continue

            first_numbers, second_numbers = numbers_in(first.text), numbers_in(second.text)
            only_first = first_numbers - second_numbers
            only_second = second_numbers - first_numbers
            if not only_first or not only_second:
                # One row states nothing the other does not: the shorter row is a restatement of part of
                # the longer one, in the same graphic, adjacent. That is the defect, reported plainly.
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
            else:
                # Each row states something the other does not, so the check cannot settle whether the
                # shared numbers are one fact twice or two facts that happen to share a figure. It says so
                # with its reasoning instead of failing the film on a guess.
                findings.append(
                    Finding(
                        kind="possible_duplicate",
                        detail=(
                            f"{first.label} and {second.label} share the numbers {', '.join(shared)}; "
                            f"{first.label} alone states {', '.join(sorted(only_first))}, {second.label} alone "
                            f"states {', '.join(sorted(only_second))}, so this may be one fact stated twice or two "
                            f"facts that share a figure - a person has to read the words to settle it"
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
