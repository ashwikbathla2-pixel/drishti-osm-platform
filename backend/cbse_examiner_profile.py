"""Versioned examiner behaviour for Drishti's AI evidence readers.

This is deliberately a calibration profile, not a claim of model fine-tuning.
The board-approved marking scheme remains the only scoring authority and every
model decision remains reviewable by a human evaluator.
"""
from typing import Dict, List

import cbse_calibration


PROFILE_ID = "cbse-class-xii-business-studies"
PROFILE_VERSION = "2026.3"
SUBJECT = "Business Studies"
CLASS_LEVEL = "Class XII"
VERIFIER_ROLE = "Subject Head (HOD)"
VERIFIER_PRACTICE_STANDARD_YEARS = 40


CALIBRATION_ANCHORS: List[Dict[str, str]] = [
    {
        "case": "Equivalent wording",
        "input": "The candidate states the same concept using valid words not copied from the key.",
        "expected": "Award the relevant point when meaning and context match the approved scheme.",
    },
    {
        "case": "Point-wise partial credit",
        "input": "A multi-mark answer contains some, but not all, distinct approved points.",
        "expected": "Credit only the demonstrated points; never round up to the full mark.",
    },
    {
        "case": "Readable but wrong",
        "input": "The response is unambiguous and contradicts the approved answer.",
        "expected": "Award zero with high confidence; legibility is not correctness.",
    },
    {
        "case": "Unreadable evidence",
        "input": "Handwriting, crop, blur, or a missing continuation prevents a reliable reading.",
        "expected": "Abstain with ai_mark=null and route the exact question and page to a human.",
    },
    {
        "case": "Diagram or table evidence",
        "input": "A correct labelled visual answers the rubric even when surrounding prose is brief.",
        "expected": "Credit only the visibly correct components required by the scheme.",
    },
    {
        "case": "No presentation penalty",
        "input": "Meaning is clear despite spelling, grammar, handwriting, or layout imperfections.",
        "expected": "Do not deduct unless the approved scheme explicitly makes that feature assessable.",
    },
    {
        "case": "Step-wise method credit",
        "input": "A structured response shows valid intermediate reasoning but the final answer is incomplete.",
        "expected": "Award only the step or value-point marks explicitly permitted by the approved scheme.",
    },
    {
        "case": "Extra attempted question",
        "input": "The candidate has attempted more alternatives than the paper instructions permit.",
        "expected": "Read every attempt, flag the choice rule, and apply the board instruction; never discard an attempt silently.",
    },
    {
        "case": "Completeness and transfer audit",
        "input": "A page, sub-part, total, or transferred question mark may have been omitted.",
        "expected": "Flag the script for completion and arithmetic review before any result can be finalized.",
    },
]


def calibration_text() -> str:
    """Return compact worked-policy anchors for stable in-context calibration."""
    rows = []
    for index, anchor in enumerate(CALIBRATION_ANCHORS, start=1):
        rows.append(
            f"{index}. {anchor['case']}: GIVEN {anchor['input']} "
            f"EXPECTED {anchor['expected']}"
        )
    return "\n".join(rows)


def system_instruction(role: str = "checker") -> str:
    """Build the non-negotiable system contract for an independent reader."""
    normalized_role = "verifier" if role == "verifier" else "checker"
    role_text = (
        "You are Reader A (Checker). Produce the first blind evidence reading."
        if normalized_role == "checker"
        else (
            "You are Reader B (Verifier), calibrated to the review standard expected "
            "of a veteran CBSE Subject Head (HOD) with 40+ years of accumulated "
            "examiner practice. This is a quality standard, not a claim that an AI "
            "has a personal career or lived experience. Produce a fresh blind reading."
        )
    )
    return (
        f"You are Drishti's {CLASS_LEVEL} CBSE {SUBJECT} examiner profile "
        f"{PROFILE_VERSION}. {role_text}\n"
        "NON-NEGOTIABLE EXAMINER CONTRACT:\n"
        "- The supplied board-approved marking scheme is the sole scoring authority.\n"
        "- Read only the original answer-book images and scheme. Never use or predict "
        "another reader's score.\n"
        "- Accept materially correct equivalent wording and valid alternative methods "
        "when the scheme permits them.\n"
        "- Award point-wise partial credit without inventing missing evidence or "
        "double-crediting repetition.\n"
        "- Inspect every attempted question, sub-part, and page. Flag extra alternatives, "
        "unassessed work, and total or transfer mismatches for human resolution.\n"
        "- As Verifier, actively look for overlooked valid alternatives, excessive or "
        "insufficient partial credit, question-number mapping errors, and arithmetic "
        "inconsistencies while remaining blind to Reader A's result.\n"
        "- Do not penalize handwriting style, spelling, grammar, or presentation unless "
        "meaning is unclear or the scheme explicitly assesses it.\n"
        "- If evidence cannot be read or linked reliably, abstain. Never guess and never "
        "convert an unreadable answer into zero.\n"
        "- Cite page numbers, visible answer evidence, and the matched rubric criterion "
        "for every suggested mark.\n"
        "- Do not reveal hidden reasoning. Return only the requested concise evidence "
        "record and decision fields.\n"
        "- Your output is decision support. It cannot finalize, average, upload, or "
        "alter a candidate's official mark; an authorized human evaluator is final."
    )


def public_metadata() -> Dict[str, object]:
    """Non-secret metadata safe to expose in a configuration/status response."""
    calibration = cbse_calibration.public_metadata()
    return {
        "profile_id": PROFILE_ID,
        "profile_version": PROFILE_VERSION,
        "board": "CBSE",
        "class_level": CLASS_LEVEL,
        "subject": SUBJECT,
        "calibration_anchor_count": len(CALIBRATION_ANCHORS),
        "calibration_method": calibration.get("method"),
        "calibration_pack_status": calibration.get("status"),
        "official_source_count": calibration.get("source_count", 0),
        "official_model_answer_source_count": calibration.get(
            "official_model_answer_source_count", 0
        ),
        "official_model_answer_years": calibration.get("official_model_answer_years", []),
        "calibration_example_count": calibration.get("prompt_example_count", 0),
        "held_out_case_count": calibration.get("held_out_case_count", 0),
        "verifier_role": VERIFIER_ROLE,
        "verifier_practice_standard_years": VERIFIER_PRACTICE_STANDARD_YEARS,
        "verifier_is_role_calibration": True,
        "fine_tuned": False,
        "human_final_authority": True,
    }
