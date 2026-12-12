"""A receipt proves what it names, and refuses to exist without it."""

import pytest
from pydantic import ValidationError

from clipforge.hero.fixture_receipt import STATUS_NAMES, FixtureReceipt

SHA = "a" * 64


def receipt(**overrides):
    document = {
        "receipt_id": "receipt-test",
        "alignment_kind": "declared_known",
        "fixture_id": "round41-heatpump-synthetic-v1",
        "audio_sha256": SHA,
        "verification_sha256": SHA,
        "direction_id": "round41-heatpump-direction-v1",
        "props_fingerprint": SHA,
        "compiler_version": "clipforge-fixture-compiler/1.1.0",
        "film_sha256": SHA,
        "film_frames": 816,
        "film_duration_us": 27_200_000,
        "film_width": 1080,
        "film_height": 1920,
        "slate_label": "TEST FIXTURE - NOT SPEECH",
        "statuses": {
            name: {"value": name not in ("creatively_reviewed", "human_approved"), "evidence": f"{name} evidence"}
            for name in STATUS_NAMES
        },
    }
    document.update(overrides)
    return document


def test_a_complete_receipt_is_accepted():
    assert FixtureReceipt.model_validate(receipt()).film_frames == 816


def test_a_receipt_missing_a_status_is_refused():
    document = receipt()
    document["statuses"].pop("source_led")
    with pytest.raises(ValidationError, match="missing the statuses"):
        FixtureReceipt.model_validate(document)


def test_a_status_without_evidence_is_refused():
    document = receipt()
    document["statuses"]["rendered"]["evidence"] = ""
    with pytest.raises(ValidationError):
        FixtureReceipt.model_validate(document)


def test_a_receipt_for_a_film_that_was_not_rendered_is_refused():
    document = receipt()
    document["statuses"]["rendered"] = {"value": False, "evidence": "nothing rendered"}
    with pytest.raises(ValidationError, match="not a receipt"):
        FixtureReceipt.model_validate(document)


def test_creative_review_cannot_be_claimed_without_a_reviewer():
    document = receipt()
    document["statuses"]["creatively_reviewed"] = {"value": True, "evidence": "looked fine"}
    with pytest.raises(ValidationError, match="without saying who reviewed it"):
        FixtureReceipt.model_validate(document)


def test_a_receipt_cannot_name_an_alignment_kind_that_did_not_run():
    document = receipt(alignment_kind="forced")
    with pytest.raises(ValidationError):
        FixtureReceipt.model_validate(document)
