"""Official CBSE calibration-pack contract tests (network-free)."""
import json
import re
from urllib.parse import urlparse

import cbse_calibration as calibration
import gemini_grader as grader


SCHEME = [
    {"q_no": "Q1", "type": "mcq", "marks": 1, "answer": "b"},
    {"q_no": "Q21", "type": "short", "marks": 3, "key_points": ["A", "B", "C"]},
    {"q_no": "Q34", "type": "long", "marks": 6, "key_points": ["A", "B"]},
]


def test_pack_is_versioned_official_and_separates_prompt_from_gold():
    pack = calibration.load_pack()
    metadata = calibration.public_metadata()
    prompt_ids = {case["id"] for case in pack["prompt_examples"]}
    gold_ids = {case["id"] for case in pack["held_out_cases"]}

    assert metadata["status"] == "ready"
    assert metadata["fine_tuned"] is False
    assert metadata["source_count"] == 6
    assert metadata["official_model_answer_source_count"] == 3
    assert metadata["official_model_answer_years"] == [2023, 2024, 2025]
    assert re.fullmatch(r"[0-9a-f]{64}", metadata["digest"])
    assert prompt_ids.isdisjoint(gold_ids)
    for source in pack["sources"]:
        assert urlparse(source["url"]).hostname in calibration.OFFICIAL_HOSTS
        assert re.fullmatch(r"[0-9a-f]{64}", source["sha256"])


def test_example_selection_is_deterministic_bounded_and_covers_failure_modes():
    first = calibration.select_prompt_examples(SCHEME, max_examples=6)
    second = calibration.select_prompt_examples(SCHEME, max_examples=6)
    kinds = {case["decision_kind"] for case in first}

    assert first == second
    assert len(first) == 6
    assert len({case["id"] for case in first}) == 6
    assert {"equivalent", "partial", "zero", "abstain"}.issubset(kinds)


def test_context_is_bounded_and_never_leaks_held_out_gold_cases():
    context = calibration.calibration_context(SCHEME, max_examples=6, max_chars=4200)
    held_out = calibration.held_out_cases()

    assert len(context) <= 4200
    assert "current locked marking scheme always wins" in context
    assert "model answers inform handwriting" in context
    assert "CAL-SCAN-ABSTAIN-01" in context
    for case in held_out:
        assert case["id"] not in context
        assert case["candidate_evidence"] not in context


def test_checker_and_verifier_receive_the_same_blind_calibration_cases():
    selected_ids = {
        case["id"] for case in calibration.select_prompt_examples(SCHEME, max_examples=6)
    }
    checker_prompt = grader.build_grader_prompt(SCHEME, role="checker")
    verifier_prompt = grader.build_grader_prompt(SCHEME, role="verifier")

    for case_id in selected_ids:
        assert case_id in checker_prompt
        assert case_id in verifier_prompt
    assert "You are the CHECKER" in checker_prompt
    assert "You are the VERIFIER" in verifier_prompt
    assert "Checker's result" not in checker_prompt
    assert "Checker's result" in verifier_prompt


def test_public_metadata_contains_no_examples_urls_paths_or_credentials():
    metadata = calibration.public_metadata()
    serialized = json.dumps(metadata)

    assert "candidate_evidence" not in serialized
    assert "https://" not in serialized
    assert "Business_Studies.pdf" not in serialized
    assert "api_key" not in serialized.lower()
    assert metadata["accuracy_status"] == "not_run"
