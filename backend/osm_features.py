"""Deterministic domain helpers for Drishti's OSM integrity workflows.

The functions in this module deliberately avoid database and network access.  They
are used both by the FastAPI routes and by unit tests, and keep the hackathon demo
fully functional when Gemini is unavailable.
"""
from __future__ import annotations

import base64
import hashlib
import io
import json
import re
from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List, Optional

try:
    from PIL import Image, ImageStat
except ImportError:  # pragma: no cover - Pillow is part of the app requirements.
    Image = None
    ImageStat = None


RISK_THRESHOLDS = {"medium": 30.0, "high": 60.0}

# Below this fraction of estimated ink/non-background coverage, a sampled answer region is
# treated as a suspicious blank rather than a normally marked response.
BLANK_COVERAGE_THRESHOLD = 0.02

# Honest description of the answer-map heuristic surfaced to callers -- this is a deterministic,
# typed-page proportional split; it is explicitly NOT bounding-box OCR.
ANSWER_MAP_METHOD = "typed-page proportional split, no bounding-box OCR"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def canonical_json(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str)


def sha256_text(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def page_fingerprint(page: Dict[str, Any]) -> str:
    """Return a stable content fingerprint without exposing the scanned image."""
    encoded = page.get("full_b64", "")
    if encoded:
        try:
            return hashlib.sha256(base64.b64decode(encoded, validate=False)).hexdigest()
        except Exception:
            pass
    stable = {
        "page_no": page.get("page_no"),
        "candidate_code": page.get("candidate_code"),
        "blur_score": page.get("blur_score"),
        "synthetic_key": page.get("synthetic_key"),
    }
    return sha256_text(canonical_json(stable))


def perceptual_fingerprint(page: Dict[str, Any]) -> str:
    """Compute a compact aHash for images, with a deterministic safe fallback."""
    encoded = page.get("full_b64", "")
    if Image is not None and encoded:
        try:
            image = Image.open(io.BytesIO(base64.b64decode(encoded))).convert("L").resize((8, 8))
            pixels = list(image.getdata())
            mean = sum(pixels) / len(pixels)
            bits = "".join("1" if px >= mean else "0" for px in pixels)
            return f"ahash:{int(bits, 2):016x}"
        except Exception:
            pass
    return f"digest:{page_fingerprint(page)[:16]}"


def _image_dimensions(page: Dict[str, Any]) -> Optional[tuple[int, int]]:
    if Image is None or not page.get("full_b64"):
        return None
    try:
        with Image.open(io.BytesIO(base64.b64decode(page["full_b64"]))) as image:
            return image.size
    except Exception:
        return None


def _issue(issue_type: str, page_no: Optional[int], message: str, severity: str = "high",
           blocking: bool = True) -> Dict[str, Any]:
    key = f"{issue_type}:{page_no}:{message}"
    return {
        "issue_id": f"issue-{sha256_text(key)[:10]}",
        "type": issue_type,
        "page_no": page_no,
        "severity": severity,
        "blocking": blocking,
        "status": "open",
        "message": message,
    }


def _region_ink_coverage(page: Optional[Dict[str, Any]], bbox: Dict[str, float]) -> Optional[float]:
    """Lightweight ink/non-background coverage proxy for one answer-region crop.

    Mirrors the ImageStat-based sharpness heuristic already used in pdf_pipeline.py: no OCR,
    just a deterministic brightness-based estimate of how much of the cropped region carries
    visible marks. Returns None (never guesses) when there is no image to sample.
    """
    if Image is None or ImageStat is None or not page or not page.get("full_b64"):
        return None
    try:
        with Image.open(io.BytesIO(base64.b64decode(page["full_b64"]))) as image:
            width, height = image.size
            x0 = max(0, min(width - 1, int(bbox.get("x", 0.0) * width)))
            y0 = max(0, min(height - 1, int(bbox.get("y", 0.0) * height)))
            x1 = max(x0 + 1, min(width, x0 + int(bbox.get("width", 1.0) * width)))
            y1 = max(y0 + 1, min(height, y0 + int(bbox.get("height", 1.0) * height)))
            region = image.convert("L").crop((x0, y0, x1, y1))
            mean = ImageStat.Stat(region).mean[0]
    except Exception:
        return None
    # A blank scanned page is close to pure white (~250/255); pull-down from that baseline is
    # used as a crude proxy for the fraction of the region covered by ink/handwriting.
    return round(max(0.0, min(1.0, (250.0 - mean) / 250.0)), 4)


def _classify_blank(page: Optional[Dict[str, Any]], bbox: Dict[str, float]) -> "tuple[str, str]":
    """Classify an answer region as suspicious_blank / not_blank with an explanation."""
    coverage = _region_ink_coverage(page, bbox)
    if coverage is None:
        return "not_blank", "No page image was available to assess ink coverage; defaulting to not_blank."
    if coverage < BLANK_COVERAGE_THRESHOLD:
        return (
            "suspicious_blank",
            f"Sampled answer region shows only {coverage:.1%} ink/non-background coverage "
            f"(below the {BLANK_COVERAGE_THRESHOLD:.0%} suspicious-blank threshold).",
        )
    return "not_blank", f"Sampled answer region shows {coverage:.1%} ink/non-background coverage."


def _continuation_flag_for_question(q_no: str, page_nos: List[int],
                                    ai_marks_by_q: Dict[str, Dict[str, Any]]) -> bool:
    """True when the AI reading signals the response spills onto another page that our
    deterministic page mapping did not already account for. Defaults to False (no signal)
    whenever there is no AI reading to check -- never guesses."""
    mark = ai_marks_by_q.get(q_no)
    if not mark or not mark.get("continuation_reference"):
        return False
    return len(page_nos) <= 1


_LEADING_QUESTION_PATTERN = re.compile(
    r"^[\s\W]{0,6}(?:q(?:uestion)?|ans(?:wer)?(?:\s+to\s+q(?:uestion)?)?)\.?\s*[-:]?\s*(\d{1,3})\b",
    re.IGNORECASE,
)


def _question_number(q_no: str) -> Optional[int]:
    match = re.search(r"(\d+)", str(q_no or ""))
    return int(match.group(1)) if match else None


def _leading_question_number(text: str) -> Optional[int]:
    """Best-effort extraction of a candidate-written question-number header, e.g. 'Q5' or
    'Ans 5'. Returns None (no guessing) when no such marker is visible."""
    if not text:
        return None
    match = _LEADING_QUESTION_PATTERN.match(text.strip())
    if not match:
        return None
    try:
        return int(match.group(1))
    except (TypeError, ValueError):
        return None


def _wrong_question_issues(answer_map: List[Dict[str, Any]],
                           ai_reading: Optional[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Cheap 'answer against wrong question' plausibility check: does the candidate's own
    question-number header on the transcribed page match the question we mapped it to?

    Skips entirely (never guesses) when there is no AI transcription available to check
    against -- this only ever fires as a low-confidence heuristic on real evidence.
    """
    if not ai_reading:
        return []
    ai_marks_by_q = {
        mark["q_no"]: mark for mark in (ai_reading.get("marks") or [])
        if isinstance(mark, dict) and mark.get("q_no")
    }
    found: List[Dict[str, Any]] = []
    for row in answer_map:
        q_no = row.get("q_no")
        mark = ai_marks_by_q.get(q_no)
        if not mark:
            continue
        transcription = str(mark.get("transcription") or "").strip()
        if not transcription:
            continue
        leading_q = _leading_question_number(transcription)
        expected_q = _question_number(q_no)
        if leading_q is None or expected_q is None or leading_q == expected_q:
            continue
        page_no = (row.get("page_nos") or [None])[0]
        found.append(_issue(
            "wrong_question", page_no,
            f"Candidate wrote a '{leading_q}' header on the page mapped to {q_no} "
            f"(expected header {expected_q}) -- low-confidence heuristic, verify manually.",
            severity="medium", blocking=False,
        ))
    return found


def build_answer_map(page_count: int, scheme: List[Dict[str, Any]],
                     overrides: Optional[Dict[str, List[int]]] = None,
                     page_types: Optional[Dict[int, str]] = None,
                     pages: Optional[List[Dict[str, Any]]] = None,
                     ai_reading: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
    """Create a stable question-to-page/region map for demo and scanned scripts.

    This is a deterministic, content-aware *estimate*: it weights page allocation by each
    question's mark value (higher-mark questions plausibly span more pages) and excludes
    typed non-"main" pages (supplement/map/graph) from the base proportional split when page
    typing is available. It is explicitly NOT bounding-box OCR -- see ANSWER_MAP_METHOD, which
    is echoed back on every row so callers never mistake this for ground truth.
    """
    page_count = max(1, int(page_count or 1))
    overrides = overrides or {}
    page_types = page_types or {}
    pages_by_no = {int(p.get("page_no", i + 1)): p for i, p in enumerate(pages or [])}
    ai_marks_by_q: Dict[str, Dict[str, Any]] = {}
    if ai_reading:
        for mark in ai_reading.get("marks") or []:
            if isinstance(mark, dict) and mark.get("q_no"):
                ai_marks_by_q[mark["q_no"]] = mark

    # Only pages typed "main" participate in the base proportional split -- typed
    # supplement/map/graph pages (cover-style or annexure pages) are excluded as non-answer
    # base pages, unless every page is typed that way, in which case we fall back to the full
    # page range so the map never ends up empty.
    eligible_pages = [p for p in range(1, page_count + 1) if page_types.get(p, "main") == "main"]
    if not eligible_pages:
        eligible_pages = list(range(1, page_count + 1))
    n_eligible = len(eligible_pages)

    total_marks = sum(max(1, int(q.get("marks", 1) or 1)) for q in scheme) or 1

    answer_map: List[Dict[str, Any]] = []
    cumulative_marks = 0
    for index, question in enumerate(scheme):
        q_no = question["q_no"]
        marks = max(1, int(question.get("marks", 1) or 1))
        cumulative_before = cumulative_marks
        cumulative_marks += marks
        cumulative_after = cumulative_marks
        start_idx = int(round((cumulative_before / total_marks) * n_eligible))
        end_idx = int(round((cumulative_after / total_marks) * n_eligible))
        start_idx = max(0, min(n_eligible - 1, start_idx))
        end_idx = max(start_idx + 1, min(n_eligible, end_idx))
        span_pages = eligible_pages[start_idx:end_idx] or [eligible_pages[start_idx]]
        default_page = span_pages[len(span_pages) // 2]

        page_nos = [int(p) for p in overrides.get(q_no, span_pages) if 1 <= int(p) <= page_count]
        if not page_nos:
            page_nos = [default_page]
        row = index % 4
        regions = [{
            "page_no": page_no,
            "bbox": {"x": 0.07, "y": round(0.08 + row * 0.215, 3), "width": 0.86, "height": 0.19},
            "source": "operator_override" if q_no in overrides else "deterministic_locator",
        } for page_no in page_nos]

        blank_classification, blank_reason = _classify_blank(
            pages_by_no.get(page_nos[0]), regions[0]["bbox"],
        )
        unexpected_continuation = _continuation_flag_for_question(q_no, page_nos, ai_marks_by_q)

        answer_map.append({
            "q_no": q_no,
            "page_nos": page_nos,
            "regions": regions,
            "continuation_detected": len(page_nos) > 1,
            "unexpected_continuation": unexpected_continuation,
            "blank_classification": blank_classification,
            "blank_classification_reason": blank_reason,
            "confidence": 0.99 if q_no in overrides else 0.88,
            "mapping_method": ANSWER_MAP_METHOD,
        })
    return answer_map


def build_manifest(source_id: str, candidate_code: str, pages: List[Dict[str, Any]],
                   scheme: List[Dict[str, Any]], expected_page_count: Optional[int] = None,
                   supplementary_pages: Optional[Iterable[int]] = None,
                   map_pages: Optional[Iterable[int]] = None,
                   graph_pages: Optional[Iterable[int]] = None,
                   question_pages: Optional[Dict[str, List[int]]] = None,
                   waived_issue_ids: Optional[Iterable[str]] = None,
                   revisions: Optional[List[Dict[str, Any]]] = None,
                   ai_reading: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Build ScriptDNA, detecting the high-impact scanning failure classes.

    ``ai_reading`` is optional and, when supplied, is the evidence-grader output shape
    (see gemini_grader.py) -- it sharpens the answer map's continuation detection and enables
    the "answer against wrong question" plausibility check. Callers that don't have an AI
    reading yet (e.g. manifest built before grading) simply omit it and those checks no-op.
    """
    expected = max(1, int(expected_page_count or len(pages) or 1))
    supplementary = set(int(p) for p in (supplementary_pages or []))
    maps = set(int(p) for p in (map_pages or []))
    graphs = set(int(p) for p in (graph_pages or []))
    waived = set(waived_issue_ids or [])
    revisions_by_page: Dict[int, List[Dict[str, Any]]] = {}
    for revision in revisions or []:
        revisions_by_page.setdefault(int(revision.get("page_no", 0)), []).append(revision)

    issues: List[Dict[str, Any]] = []
    identities: List[Dict[str, Any]] = []
    page_types: Dict[int, str] = {}
    seen_fingerprints: Dict[str, int] = {}
    observed_numbers = [int(page.get("page_no", index + 1)) for index, page in enumerate(pages)]
    if observed_numbers != list(range(1, len(pages) + 1)):
        issues.append(_issue("wrong_order", None, "Page sequence is not contiguous and ordered."))

    for index, page in enumerate(pages):
        page_no = int(page.get("page_no", index + 1))
        fingerprint = page_fingerprint(page)
        duplicate_of = seen_fingerprints.get(fingerprint)
        if duplicate_of is not None:
            issues.append(_issue(
                "duplicate_page", page_no,
                f"Page {page_no} duplicates the content fingerprint of page {duplicate_of}.",
            ))
        else:
            seen_fingerprints[fingerprint] = page_no

        verdict = str(page.get("verdict", "OK")).upper()
        if bool(page.get("needs_fix")) and not bool(page.get("fixed")) or verdict in {"BLURRY", "FLAGGED"}:
            issues.append(_issue(
                "blurred_page", page_no,
                page.get("reason") or f"Page {page_no} is not reliably legible.",
            ))

        page_candidate = page.get("candidate_code")
        if page_candidate and page_candidate != candidate_code:
            issues.append(_issue(
                "wrong_candidate", page_no,
                f"Page {page_no} belongs to a different candidate identifier.",
            ))

        dimensions = _image_dimensions(page)
        if dimensions:
            width, height = dimensions
            ratio = width / max(height, 1)
            if ratio < 0.55 or ratio > 0.85:
                issues.append(_issue(
                    "cropped_page", page_no,
                    f"Page {page_no} has an unusual {width}x{height} scan aspect ratio.",
                    severity="medium",
                ))
        else:
            width = height = None

        if page_no in supplementary:
            page_type = "supplement"
        elif page_no in maps:
            page_type = "map"
        elif page_no in graphs:
            page_type = "graph"
        else:
            page_type = "main"
        page_types[page_no] = page_type
        identities.append({
            "page_no": page_no,
            "expected_position": page_no,
            "page_type": page_type,
            "candidate_match": not page_candidate or page_candidate == candidate_code,
            "sha256": fingerprint,
            "perceptual_hash": perceptual_fingerprint(page),
            "blur_score": page.get("blur_score"),
            "quality": "needs_fix" if page.get("needs_fix") and not page.get("fixed") else "verified",
            "dimensions": {"width": width, "height": height} if dimensions else None,
            "revision_count": len(revisions_by_page.get(page_no, [])),
        })

    present = set(observed_numbers)
    for page_no in range(1, expected + 1):
        if page_no not in present:
            issues.append(_issue("missing_page", page_no, f"Expected page {page_no} is missing."))
    if len(pages) > expected:
        issues.append(_issue(
            "unexpected_page", None,
            f"Observed {len(pages)} pages but the booklet manifest expects {expected}.",
            severity="medium",
        ))

    answer_map = build_answer_map(len(pages) or expected, scheme, question_pages,
                                  page_types=page_types, pages=pages, ai_reading=ai_reading)
    issues.extend(_wrong_question_issues(answer_map, ai_reading))

    for issue in issues:
        if issue["issue_id"] in waived:
            issue["status"] = "waived"
    blockers = [i for i in issues if i["blocking"] and i["status"] == "open"]
    manifest_id = f"manifest-{sha256_text(source_id)[:12]}"
    return {
        "manifest_id": manifest_id,
        "source_id": source_id,
        "candidate_code": candidate_code,
        "expected_page_count": expected,
        "observed_page_count": len(pages),
        "status": "blocked" if blockers else "verified",
        "pages": identities,
        "issues": issues,
        "blocking_issue_count": len(blockers),
        "answer_map": answer_map,
        "mapping_method": ANSWER_MAP_METHOD,
        "verified_at": utc_now(),
    }


def enrich_ai_reading(reading: Dict[str, Any], scheme: List[Dict[str, Any]],
                      answer_map: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Attach bounded page/rubric evidence and explicit abstention metadata."""
    scheme_by_q = {q["q_no"]: q for q in scheme}
    map_by_q = {m["q_no"]: m for m in answer_map}
    enriched = dict(reading)
    enriched_marks = []
    for original in reading.get("marks", []):
        mark = dict(original)
        q_no = mark.get("q_no")
        question = scheme_by_q.get(q_no, {})
        mapped = map_by_q.get(q_no, {"page_nos": [], "regions": []})
        if not mark.get("pages"):
            mark["pages"] = mapped.get("page_nos", [])
        alternative_interpretations = original.get("alternative_interpretations", [])
        if not isinstance(alternative_interpretations, list):
            alternative_interpretations = []
        mark["alternative_interpretations"] = [
            str(item)[:240] for item in alternative_interpretations[:5] if str(item).strip()
        ]
        if mark.get("ai_mark") is None or float(mark.get("confidence", 0.0)) < 0.25:
            mark["reading_status"] = "unable_to_read"
            mark["abstention_reason"] = "The response is missing or cannot be read with sufficient confidence."
            mark["evidence_citations"] = []
            mark["needs_human_review"] = True
        else:
            mark["reading_status"] = "scored"
            mark["abstention_reason"] = None
            citations = []
            rubric_rows = mark.get("rubric_breakdown") or []
            if rubric_rows:
                for row in rubric_rows[:5]:
                    citations.append({
                        "page_no": (mark.get("pages") or mapped.get("page_nos") or [1])[0],
                        "region": (mapped.get("regions") or [{}])[0].get("bbox"),
                        "rubric_criterion": str(row.get("criterion", ""))[:240],
                        "visible_evidence": str(row.get("evidence", ""))[:300],
                    })
            else:
                key_points = question.get("key_points") or []
                criterion = key_points[0] if key_points else question.get("answer", "Marking scheme criterion")
                citations.append({
                    "page_no": (mark.get("pages") or mapped.get("page_nos") or [1])[0],
                    "region": (mapped.get("regions") or [{}])[0].get("bbox"),
                    "rubric_criterion": str(criterion)[:240],
                    "visible_evidence": str(mark.get("transcription") or mark.get("justification", ""))[:300],
                })
            mark["evidence_citations"] = citations
        enriched_marks.append(mark)
    enriched["marks"] = enriched_marks
    enriched["evidence_contract"] = "page_region_and_rubric_v1"
    return enriched


def calculate_risk(teacher_mark: float, max_mark: float, ai_mark: Optional[float],
                   ai_confidence: float, manifest_issues: List[Dict[str, Any]],
                   answer_pages: List[int], marker_session: Optional[Dict[str, Any]] = None,
                   marking_seconds: Optional[float] = None, rubric_ambiguous: bool = False,
                   unexpected_continuation: bool = False) -> Dict[str, Any]:
    """Return an explainable 0..100 moderation risk score."""
    marker_session = marker_session or {}
    answer_page_set = set(answer_pages)
    relevant_issues = [
        issue for issue in manifest_issues
        if issue.get("status", "open") == "open" and
        (issue.get("page_no") is None or issue.get("page_no") in answer_page_set)
    ]
    components: List[Dict[str, Any]] = []

    def add(code: str, label: str, points: float, explanation: str) -> None:
        points = round(max(0.0, points), 1)
        if points:
            components.append({"code": code, "label": label, "score": points, "explanation": explanation})

    scan_points = min(20.0, sum(8.0 if i.get("severity") == "high" else 4.0 for i in relevant_issues))
    add("scan_uncertainty", "Scan uncertainty", scan_points,
        f"{len(relevant_issues)} unresolved scan or provenance issue(s) affect the answer pages.")

    if ai_mark is None:
        disagreement = 24.0
        add("ai_abstention", "AI abstention", disagreement,
            "The evidence reader abstained; a human must verify the response directly.")
    else:
        gap_ratio = abs(float(teacher_mark) - float(ai_mark)) / max(float(max_mark), 1.0)
        add("mark_disagreement", "Human/AI disagreement", min(30.0, gap_ratio * 30.0),
            f"Human and evidence-reader marks differ by {abs(float(teacher_mark) - float(ai_mark)):.1f}.")

    add("ai_uncertainty", "Evidence uncertainty", (1.0 - max(0.0, min(ai_confidence, 1.0))) * 15.0,
        f"Evidence-reader confidence is {max(0.0, min(ai_confidence, 1.0)):.0%}.")

    seed_failure_rate = float(marker_session.get("seed_failure_rate", 0.0) or 0.0)
    add("marker_drift", "Evaluator drift", min(15.0, seed_failure_rate * 15.0),
        f"The evaluator's current hidden-seed failure rate is {seed_failure_rate:.0%}.")

    if marking_seconds is not None and marking_seconds < 18:
        add("unusual_speed", "Unusual marking speed", 8.0,
            f"The answer was marked in {float(marking_seconds):.0f} seconds.")
    if teacher_mark in (0, max_mark):
        add("extreme_mark", "Boundary mark", 4.0, "Zero or full marks receive a lightweight boundary check.")
    if rubric_ambiguous:
        add("rubric_ambiguity", "Rubric ambiguity", 4.0, "The active rubric contains a relevant clarification.")
    if unexpected_continuation:
        add("unexpected_continuation", "Unexpected continuation", 4.0,
            "The answer continues outside its expected page region.")

    score = round(min(100.0, sum(c["score"] for c in components)), 1)
    tier = "high" if score >= RISK_THRESHOLDS["high"] else "medium" if score >= RISK_THRESHOLDS["medium"] else "low"
    route = {"low": "finalize", "medium": "focused_check", "high": "blind_second_mark"}[tier]
    return {"score": score, "tier": tier, "route": route, "components": components}


def audit_hash(sequence: int, timestamp: str, action: str, entity_type: str,
               entity_id: str, actor: str, payload: Dict[str, Any], previous_hash: str) -> str:
    body = {
        "sequence": sequence,
        "timestamp": timestamp,
        "action": action,
        "entity_type": entity_type,
        "entity_id": entity_id,
        "actor": actor,
        "payload": payload,
        "previous_hash": previous_hash,
    }
    return sha256_text(canonical_json(body))


def verify_audit_chain(events: List[Dict[str, Any]]) -> Dict[str, Any]:
    expected_previous = "GENESIS"
    for expected_sequence, event in enumerate(events, start=1):
        if event.get("sequence") != expected_sequence or event.get("previous_hash") != expected_previous:
            return {"valid": False, "checked": expected_sequence - 1, "broken_at": event.get("event_id")}
        digest = audit_hash(
            event["sequence"], event["timestamp"], event["action"], event["entity_type"],
            event["entity_id"], event["actor"], event.get("payload", {}), event["previous_hash"],
        )
        if digest != event.get("hash"):
            return {"valid": False, "checked": expected_sequence - 1, "broken_at": event.get("event_id")}
        expected_previous = digest
    return {"valid": True, "checked": len(events), "head_hash": expected_previous}
