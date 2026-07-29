"""Official-source CBSE calibration pack for Drishti's evidence readers.

This module does not modify Gemini model weights. It supplies compact,
versioned examiner micro-cases at inference time and keeps a separate held-out
set for measurable evaluation.
"""
from __future__ import annotations

import copy
import hashlib
import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, Iterable, List, Sequence
from urllib.parse import urlparse


PACK_PATH = Path(__file__).with_name("data") / "cbse_business_studies_calibration_v1.json"
OFFICIAL_HOSTS = {"cbse.gov.in", "www.cbse.gov.in", "cbseacademic.nic.in"}
MAX_CONTEXT_CHARS = 7000
DECISION_COVERAGE_ORDER = (
    "equivalent",
    "partial",
    "zero",
    "abstain",
    "full",
    "no_double_credit",
    "no_presentation_penalty",
    "pointwise",
)


class CalibrationPackError(ValueError):
    """Raised when the packaged calibration data fails its safety contract."""


def _require(condition: bool, message: str) -> None:
    if not condition:
        raise CalibrationPackError(message)


def _official_url(url: str) -> bool:
    parsed = urlparse(url)
    return parsed.scheme == "https" and (parsed.hostname or "").lower() in OFFICIAL_HOSTS


def _validate_expected(example: Dict[str, Any]) -> None:
    expected = example.get("expected")
    _require(isinstance(expected, dict), f"{example.get('id')}: expected must be an object")
    abstain = expected.get("abstain")
    mark = expected.get("awarded_mark")
    _require(isinstance(abstain, bool), f"{example.get('id')}: abstain must be boolean")
    if abstain:
        _require(mark is None, f"{example.get('id')}: abstentions must use a null mark")
        return
    _require(isinstance(mark, (int, float)) and not isinstance(mark, bool),
             f"{example.get('id')}: scored cases need a numeric mark")
    max_marks = example.get("max_marks")
    _require(isinstance(max_marks, (int, float)) and max_marks > 0,
             f"{example.get('id')}: max_marks must be positive")
    _require(0 <= float(mark) <= float(max_marks),
             f"{example.get('id')}: awarded mark is outside the valid range")


def _validate_examples(
    examples: Iterable[Dict[str, Any]],
    source_ids: set[str],
    section: str,
) -> set[str]:
    ids: set[str] = set()
    for example in examples:
        _require(isinstance(example, dict), f"{section}: every case must be an object")
        case_id = example.get("id")
        _require(isinstance(case_id, str) and case_id.strip(), f"{section}: missing case id")
        _require(case_id not in ids, f"{section}: duplicate case id {case_id}")
        ids.add(case_id)
        _require(isinstance(example.get("question_type"), str),
                 f"{case_id}: question_type is required")
        refs = example.get("source_refs")
        _require(isinstance(refs, list) and refs, f"{case_id}: source_refs are required")
        _require(set(refs).issubset(source_ids), f"{case_id}: unknown source reference")
        _validate_expected(example)
    return ids


def _validate_pack(pack: Dict[str, Any]) -> None:
    _require(isinstance(pack, dict), "Calibration pack root must be an object")
    for field in (
        "pack_id", "version", "profile_version", "board", "class_level",
        "subject", "subject_code", "retrieved_on", "method",
    ):
        _require(isinstance(pack.get(field), str) and pack[field].strip(),
                 f"Calibration pack field {field} is required")
    _require(pack.get("fine_tuned") is False,
             "Calibration pack must not claim unsupported model fine-tuning")

    sources = pack.get("sources")
    _require(isinstance(sources, list) and sources, "At least one official source is required")
    source_ids: set[str] = set()
    for source in sources:
        _require(isinstance(source, dict), "Every source must be an object")
        source_id = source.get("id")
        _require(isinstance(source_id, str) and source_id, "Every source needs an id")
        _require(source_id not in source_ids, f"Duplicate source id {source_id}")
        source_ids.add(source_id)
        _require(_official_url(str(source.get("url", ""))),
                 f"{source_id}: source must use an official CBSE HTTPS domain")
        _require(bool(re.fullmatch(r"[0-9a-f]{64}", str(source.get("sha256", "")))),
                 f"{source_id}: source hash must be lowercase SHA-256")

    observations = pack.get("model_answer_observations", [])
    _require(isinstance(observations, list), "model_answer_observations must be a list")
    observation_ids: set[str] = set()
    for observation in observations:
        observation_id = observation.get("id") if isinstance(observation, dict) else None
        _require(isinstance(observation_id, str) and observation_id,
                 "Every model-answer observation needs an id")
        _require(observation_id not in observation_ids,
                 f"Duplicate observation id {observation_id}")
        observation_ids.add(observation_id)
        _require(observation.get("source_id") in source_ids,
                 f"{observation_id}: unknown source reference")
        _require(isinstance(observation.get("observation"), str),
                 f"{observation_id}: observation text is required")

    prompt_examples = pack.get("prompt_examples")
    held_out = pack.get("held_out_cases")
    _require(isinstance(prompt_examples, list) and prompt_examples,
             "prompt_examples must be a non-empty list")
    _require(isinstance(held_out, list) and held_out,
             "held_out_cases must be a non-empty list")
    prompt_ids = _validate_examples(prompt_examples, source_ids, "prompt_examples")
    held_out_ids = _validate_examples(held_out, source_ids, "held_out_cases")
    _require(prompt_ids.isdisjoint(held_out_ids),
             "Prompt and held-out case ids must be disjoint")


@lru_cache(maxsize=1)
def load_pack() -> Dict[str, Any]:
    """Load and validate the packaged calibration data once per process."""
    try:
        pack = json.loads(PACK_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise CalibrationPackError("Calibration pack could not be loaded") from error
    _validate_pack(pack)
    return pack


def _scheme_signature(scheme: Sequence[Dict[str, Any]]) -> tuple[set[str], set[float]]:
    types: set[str] = set()
    marks: set[float] = set()
    for question in scheme:
        if not isinstance(question, dict):
            continue
        question_type = str(question.get("type", "")).strip().lower()
        if question_type:
            types.add(question_type)
        try:
            marks.add(float(question.get("marks")))
        except (TypeError, ValueError):
            continue
    return types, marks


def _type_family(question_type: str) -> str:
    normalized = question_type.strip().lower()
    if normalized in {"mcq", "one_word", "assertion", "objective"}:
        return "objective"
    if normalized in {"short", "long", "case", "descriptive"}:
        return "descriptive"
    return normalized


def select_prompt_examples(
    scheme: Sequence[Dict[str, Any]],
    max_examples: int = 6,
) -> List[Dict[str, Any]]:
    """Select deterministic, relevant cases with broad decision coverage."""
    if max_examples <= 0:
        return []
    pack = load_pack()
    examples = pack["prompt_examples"]
    scheme_types, scheme_marks = _scheme_signature(scheme)
    scheme_families = {_type_family(value) for value in scheme_types}

    def relevance(example: Dict[str, Any]) -> tuple[int, int, str]:
        example_type = str(example.get("question_type", ""))
        family_match = int(_type_family(example_type) in scheme_families)
        try:
            mark_match = int(float(example.get("max_marks")) in scheme_marks)
        except (TypeError, ValueError):
            mark_match = 0
        return (-mark_match, -family_match, str(example["id"]))

    selected: List[Dict[str, Any]] = []
    selected_ids: set[str] = set()
    for decision_kind in DECISION_COVERAGE_ORDER:
        candidates = [
            example for example in examples
            if example.get("decision_kind") == decision_kind
            and example["id"] not in selected_ids
        ]
        if not candidates:
            continue
        candidate = sorted(candidates, key=relevance)[0]
        selected.append(candidate)
        selected_ids.add(candidate["id"])
        if len(selected) >= max_examples:
            return copy.deepcopy(selected)

    for candidate in sorted(examples, key=relevance):
        if candidate["id"] in selected_ids:
            continue
        selected.append(candidate)
        selected_ids.add(candidate["id"])
        if len(selected) >= max_examples:
            break
    return copy.deepcopy(selected)


def _provenance_label(example: Dict[str, Any]) -> str:
    provenance = example.get("provenance", {})
    if not isinstance(provenance, dict):
        return ""
    fields = []
    for key, label in (
        ("question", "question"),
        ("question_paper_page", "paper p."),
        ("marking_scheme_page", "scheme p."),
        ("model_answer_page", "model-answer p."),
    ):
        value = provenance.get(key)
        if value is not None:
            fields.append(f"{label} {value}")
    return ", ".join(fields)


def calibration_context(
    scheme: Sequence[Dict[str, Any]],
    max_examples: int = 6,
    max_chars: int = MAX_CONTEXT_CHARS,
) -> str:
    """Format the source-linked pack as compact, bounded few-shot guidance."""
    try:
        pack = load_pack()
    except CalibrationPackError:
        return (
            "Official calibration pack unavailable. Apply the current locked marking "
            "scheme and the general examiner safety anchors only."
        )

    lines = [
        (
            f"OFFICIAL CBSE CALIBRATION PACK {pack['pack_id']} v{pack['version']} "
            f"(subject {pack['subject_code']})."
        ),
        (
            "These cases calibrate examiner behaviour; they are not evidence about the "
            "live candidate. The current locked marking scheme always wins if wording, "
            "marks, question structure, or an accepted alternative differs."
        ),
        (
            "Scanned CBSE model answers inform handwriting and point-marking patterns "
            "only. Never copy their score, candidate content, or ticks into a live decision."
        ),
    ]
    for observation in pack.get("model_answer_observations", [])[:2]:
        lines.append(
            f"{observation['id']} (model-answer p.{observation.get('page')}): "
            f"{observation['observation']}"
        )

    for example in select_prompt_examples(scheme, max_examples=max_examples):
        expected = example["expected"]
        outcome = (
            "ABSTAIN / ai_mark=null"
            if expected["abstain"]
            else f"AWARD {expected['awarded_mark']}/{example['max_marks']}"
        )
        matched = "; ".join(expected.get("matched_points", [])) or "no rubric point"
        provenance = _provenance_label(example)
        line = (
            f"{example['id']} [{example['decision_kind']}; {provenance}]: "
            f"TASK {example['question_focus']} "
            f"VISIBLE RESPONSE {example['candidate_evidence']} "
            f"EXPECTED {outcome}; MATCH {matched}; WHY {expected['reason']} "
            f"SOURCES {', '.join(example['source_refs'])}."
        )
        projected = "\n".join(lines + [line])
        if len(projected) <= max_chars:
            lines.append(line)
    return "\n".join(lines)[:max_chars]


def held_out_cases() -> List[Dict[str, Any]]:
    """Return a defensive copy of the gold cases excluded from model prompts."""
    return copy.deepcopy(load_pack()["held_out_cases"])


def public_metadata() -> Dict[str, Any]:
    """Return safe operational metadata without examples, local paths, or secrets."""
    try:
        pack = load_pack()
    except CalibrationPackError:
        return {
            "status": "unavailable",
            "method": "official_source_few_shot_calibration",
            "fine_tuned": False,
        }
    digest = hashlib.sha256(PACK_PATH.read_bytes()).hexdigest()
    model_sources = [
        source for source in pack["sources"]
        if str(source.get("document_type", "")).startswith("model_answer")
    ]
    years = sorted({int(source["year"]) for source in pack["sources"]})
    return {
        "status": "ready",
        "pack_id": pack["pack_id"],
        "version": pack["version"],
        "digest": digest,
        "method": pack["method"],
        "fine_tuned": False,
        "source_count": len(pack["sources"]),
        "official_model_answer_source_count": len(model_sources),
        "official_model_answer_years": sorted({int(source["year"]) for source in model_sources}),
        "model_answer_observation_count": len(pack.get("model_answer_observations", [])),
        "prompt_example_count": len(pack["prompt_examples"]),
        "held_out_case_count": len(pack["held_out_cases"]),
        "source_years": years,
        "subject_code": pack["subject_code"],
        "scoring_authority": "current_locked_marking_scheme",
        "accuracy_status": "not_run",
    }
