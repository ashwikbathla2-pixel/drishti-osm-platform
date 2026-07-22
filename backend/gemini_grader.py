"""Evidence-first multimodal answer-sheet grader.

The model reads handwriting and visual answers, but this module owns the safety
contract: marks are clamped to the scheme, every question is represented, and
uncertain work is routed to a human instead of being silently guessed.
"""
import os
import json
import logging
import re
from typing import List, Optional
try:
    from dotenv import load_dotenv
except ImportError:  # Keep contract/unit tests usable before optional app deps install.
    def load_dotenv(*_args, **_kwargs):
        return False

load_dotenv()
logger = logging.getLogger("drishti.gemini")

GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY")

HIGH_CONFIDENCE = 0.85
MEDIUM_CONFIDENCE = 0.60

# Soft text-ending signals used to derive `continuation_reference` deterministically whenever
# there is no live model to ask directly (demo fallback, or a defensive cross-check).
_CONTINUATION_KEYWORDS = (
    "continued on", "contd", "cont'd", "see next page", "see over", "turn over",
    "p.t.o", "continued...", "continued overleaf",
)


def _confidence_label(confidence: float) -> str:
    if confidence >= HIGH_CONFIDENCE:
        return "high"
    if confidence >= MEDIUM_CONFIDENCE:
        return "medium"
    return "low"


def _detect_continuation_reference(transcription: str) -> bool:
    """Deterministic, heuristic-only signal for whether a transcription looks like it ends
    mid-sentence or explicitly references continuing on another page. Defaults to False
    (never guesses) whenever there is no textual signal to go on."""
    text = (transcription or "").strip()
    if not text:
        return False
    lowered = text.lower()
    if any(keyword in lowered for keyword in _CONTINUATION_KEYWORDS):
        return True
    # Soft mid-sentence cutoff signal: a reasonably long transcription that stops on a word or
    # comma/dash rather than any natural sentence-ending punctuation.
    if len(text) >= 40 and not re.search(r"[.!?:;)\"'”]\s*$", text):
        return True
    return False


def build_grader_prompt(scheme: List[dict]) -> str:
    scheme_json = json.dumps(scheme, ensure_ascii=False, indent=1)
    return (
        "You are a senior CBSE examiner and multimodal assessment specialist. "
        "Independently grade the answer-sheet images ONLY against the supplied scheme. "
        "Read all pages before scoring and behave like a fair, consistent human examiner.\n\n"
        "EVIDENCE-FIRST WORKFLOW (perform for every question):\n"
        "1. Locate the candidate's answer and record the page number(s).\n"
        "2. Transcribe only what is visible. Preserve mathematical symbols and labels.\n"
        "3. Match each rubric/key point separately and cite a short piece of visible evidence.\n"
        "4. Inspect diagrams, graphs, flowcharts, tables and maps when present. Check required "
        "components: structure/relationships, labels, axes, scale, units, plotted values, legend "
        "and direction of arrows as applicable. Judge correctness, not artistic quality.\n"
        "5. Add awarded rubric points, then calibrate confidence from image legibility, answer-to-"
        "question linkage, rubric clarity and visual ambiguity.\n\n"
        "MARKING RULES:\n"
        "- For objective questions (mcq / one_word / assertion), award FULL marks only for an "
        "EXACT match to the scheme `answer` (case-insensitive, option letter or text). Otherwise 0.\n"
        "- For descriptive questions, award PARTIAL CREDIT for each covered `key_points` item, "
        "never exceeding `marks`. Accept correct equivalent wording, examples and alternate valid methods.\n"
        "- Award diagram/chart marks only when the visual satisfies the question or rubric. A correct "
        "visual may earn credit even if surrounding prose is brief. Never infer invisible labels or values.\n"
        "- Do not deduct for handwriting style, grammar, spelling or presentation unless meaning is "
        "unclear or the scheme explicitly requires it. Do not double-credit repeated points.\n"
        "- If a page is illegible or the answer is missing, set `ai_mark` to null and confidence 0.0. "
        "NEVER guess.\n"
        "- Confidence: high 0.85-1.00 (clear direct evidence), medium 0.60-0.84 (minor ambiguity), "
        "low 0.01-0.59 (material ambiguity). Medium and low MUST set needs_human_review=true.\n"
        "- A zero mark can still have high confidence when a clearly readable answer is wrong.\n"
        "- Set `continuation_reference` to true only when the transcribed response visibly ends "
        "mid-sentence/mid-word or the candidate explicitly references continuing the answer on "
        "another page (e.g. 'contd on page 5', 'see overleaf'). Otherwise false.\n"
        "- `alternative_interpretations` is a short list (0-3) of brief strings noting any other "
        "plausible reading of ambiguous handwriting or content. Leave it an empty list when the "
        "response is unambiguous.\n\n"
        "Return ONLY valid JSON of the exact shape:\n"
        '{"questions":[{"q_no":"Q1","pages":[1],"transcription":"visible answer",'
        '"ai_mark":1,"max_mark":1,"rubric_breakdown":[{"criterion":"scheme point",'
        '"awarded":1,"possible":1,"evidence":"short visible evidence"}],'
        '"visual_evidence":{"present":false,"type":"none","checks":[],"summary":""},'
        '"justification":"evidence-based reason","confidence":0.92,'
        '"needs_human_review":false,"review_reasons":[],'
        '"continuation_reference":false,"alternative_interpretations":[]}],'
        '"total_ai_mark":42}\n\n'
        "MARKING SCHEME (JSON):\n" + scheme_json
    )


def _clamp_result(raw: dict, scheme: List[dict]) -> dict:
    by_no = {q["q_no"]: q for q in scheme}
    out = []
    total = 0.0
    questions = raw.get("questions", []) if isinstance(raw, dict) else []
    seen = set()
    for item in questions:
        q_no = item.get("q_no")
        if q_no not in by_no:
            continue
        seen.add(q_no)
        max_mark = by_no[q_no]["marks"]
        mark = item.get("ai_mark", None)
        if mark is not None:
            try:
                mark = max(0.0, min(float(mark), float(max_mark)))
            except (TypeError, ValueError):
                mark = None
        conf = item.get("confidence", 0.0)
        try:
            conf = max(0.0, min(float(conf), 1.0))
        except (TypeError, ValueError):
            conf = 0.0
        if mark is not None:
            total += mark
        pages = item.get("pages", [])
        if not isinstance(pages, list):
            pages = []
        pages = [int(p) for p in pages if str(p).isdigit() and int(p) > 0][:20]
        rubric = item.get("rubric_breakdown", [])
        if not isinstance(rubric, list):
            rubric = []
        safe_rubric = []
        for row in rubric[:20]:
            if not isinstance(row, dict):
                continue
            try:
                possible = max(0.0, float(row.get("possible", 0)))
                awarded = max(0.0, min(float(row.get("awarded", 0)), possible))
            except (TypeError, ValueError):
                possible, awarded = 0.0, 0.0
            safe_rubric.append({
                "criterion": str(row.get("criterion", ""))[:240],
                "awarded": awarded,
                "possible": possible,
                "evidence": str(row.get("evidence", ""))[:300],
            })
        visual = item.get("visual_evidence", {})
        if not isinstance(visual, dict):
            visual = {}
        visual_present = bool(visual.get("present", False))
        checks = visual.get("checks", [])
        if not isinstance(checks, list):
            checks = []
        confidence_label = _confidence_label(conf)
        review_reasons = item.get("review_reasons", [])
        if not isinstance(review_reasons, list):
            review_reasons = []
        needs_review = bool(item.get("needs_human_review", False)) or conf < HIGH_CONFIDENCE or mark is None
        if mark is None and not review_reasons:
            review_reasons = ["Answer is missing or not reliably legible"]
        elif conf < HIGH_CONFIDENCE and not review_reasons:
            review_reasons = ["Evidence confidence is below the automatic-accept threshold"]
        continuation_reference = bool(item.get("continuation_reference", False))
        alt_interpretations = item.get("alternative_interpretations", [])
        if not isinstance(alt_interpretations, list):
            alt_interpretations = []
        alt_interpretations = [str(a)[:200] for a in alt_interpretations[:5] if str(a).strip()]
        out.append({
            "q_no": q_no,
            "ai_mark": mark,
            "max_mark": max_mark,
            "justification": str(item.get("justification", ""))[:600],
            "confidence": conf,
            "confidence_label": confidence_label,
            "needs_human_review": needs_review,
            "review_reasons": [str(r)[:240] for r in review_reasons[:5]],
            "pages": pages,
            "transcription": str(item.get("transcription", ""))[:1200],
            "rubric_breakdown": safe_rubric,
            "visual_evidence": {
                "present": visual_present,
                "type": str(visual.get("type", "none"))[:60],
                "checks": [str(c)[:180] for c in checks[:12]],
                "summary": str(visual.get("summary", ""))[:500],
            },
            "continuation_reference": continuation_reference,
            "alternative_interpretations": alt_interpretations,
        })
    # ensure every scheme question is present
    for q in scheme:
        if q["q_no"] not in seen:
            out.append({
                "q_no": q["q_no"],
                "ai_mark": None,
                "max_mark": q["marks"],
                "justification": "No legible answer detected for this question.",
                "confidence": 0.0,
                "confidence_label": "low",
                "needs_human_review": True,
                "review_reasons": ["No reliable answer was returned by the reader"],
                "pages": [],
                "transcription": "",
                "rubric_breakdown": [],
                "visual_evidence": {"present": False, "type": "none", "checks": [], "summary": ""},
                "continuation_reference": False,
                "alternative_interpretations": [],
            })
    out.sort(key=lambda x: int(x["q_no"][1:]))
    high = sum(m["confidence_label"] == "high" for m in out)
    medium = sum(m["confidence_label"] == "medium" for m in out)
    low = sum(m["confidence_label"] == "low" for m in out)
    review = sum(m["needs_human_review"] for m in out)
    scored = [m["confidence"] for m in out if m["ai_mark"] is not None]
    overall = round(sum(scored) / len(scored), 3) if scored else 0.0
    return {
        "marks": out,
        "total_ai_mark": round(total, 1),
        "overall_confidence": overall,
        "review_summary": {"high": high, "medium": medium, "low": low, "needs_human_review": review},
        "model": GEMINI_MODEL,
        "engine_version": "evidence-grader-v2",
    }


def _parse_json(text: str) -> Optional[dict]:
    if not text:
        return None
    t = text.strip()
    if t.startswith("```"):
        t = t.split("```", 2)[1] if "```" in t[3:] else t.strip("`")
        if t.lower().startswith("json"):
            t = t[4:]
    # grab first { .. last }
    start = t.find("{")
    end = t.rfind("}")
    if start != -1 and end != -1:
        t = t[start:end + 1]
    try:
        return json.loads(t)
    except json.JSONDecodeError:
        return None


def demo_grade(scheme: List[dict]) -> dict:
    """Deterministic fallback grade so the dashboard always renders."""
    out = []
    total = 0.0
    for i, q in enumerate(scheme):
        max_mark = q["marks"]
        # deterministic pseudo-random-ish performance
        seed = (i * 7 + len(q["q_no"]) * 3) % 10
        if q.get("type") in ("mcq", "one_word"):
            mark = max_mark if seed not in (3, 7) else 0
            just = ("Exact match to scheme answer." if mark else
                    "Response did not exactly match the scheme answer.")
            conf = 0.95 if mark else 0.9
        else:
            ratio = 0.6 + (seed % 4) * 0.1  # 0.6..0.9
            mark = round(max_mark * ratio)
            covered = max(1, int(len(q.get("key_points", []) or [1]) * ratio))
            just = f"Covered approximately {covered} key point(s); partial credit awarded."
            conf = 0.8
        # leave a couple illegible to demonstrate null handling
        if i in (5, 26):
            mark = None
            just = "Answer illegible / not attempted — no marks awarded (not guessed)."
            conf = 0.0
        if mark is not None:
            total += mark
        transcription = "Demo answer transcription" if mark is not None else ""
        # No live model in the demo/no-API-key path -- derive both fields deterministically
        # from whatever transcription text we actually have, never guessing when there's none.
        continuation_reference = _detect_continuation_reference(transcription)
        alternative_interpretations = (
            ["Handwriting could plausibly cover one fewer key point than credited here."]
            if mark is not None and q.get("type") not in ("mcq", "one_word")
            else []
        )
        out.append({
            "q_no": q["q_no"], "ai_mark": mark, "max_mark": max_mark,
            "justification": just, "confidence": conf,
            "confidence_label": _confidence_label(conf),
            "needs_human_review": conf < HIGH_CONFIDENCE,
            "review_reasons": (["Demo result requires human verification"] if conf < HIGH_CONFIDENCE else []),
            "pages": [], "transcription": transcription,
            "rubric_breakdown": [],
            "visual_evidence": {"present": False, "type": "none", "checks": [], "summary": ""},
            "continuation_reference": continuation_reference,
            "alternative_interpretations": alternative_interpretations,
        })
    high = sum(m["confidence_label"] == "high" for m in out)
    medium = sum(m["confidence_label"] == "medium" for m in out)
    low = len(out) - high - medium
    scored = [m["confidence"] for m in out if m["ai_mark"] is not None]
    return {
        "marks": out, "total_ai_mark": round(total, 1),
        "overall_confidence": round(sum(scored) / len(scored), 3),
        "review_summary": {"high": high, "medium": medium, "low": low,
                           "needs_human_review": sum(m["needs_human_review"] for m in out)},
        "model": "deterministic-demo", "engine_version": "evidence-grader-v2",
    }


async def grade_with_gemini(images_b64: List[str], scheme: List[dict]) -> Optional[dict]:
    """Grade from JPEG base64 page images. Returns None on failure (caller falls back)."""
    if not EMERGENT_LLM_KEY or not images_b64:
        return None
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent
    except Exception as e:  # noqa
        logger.warning("emergentintegrations unavailable: %s", e)
        return None

    prompt = build_grader_prompt(scheme)
    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id="drishti-grade",
            system_message="You are a precise, fair CBSE examiner that outputs strict JSON only.",
        ).with_model("gemini", GEMINI_MODEL)
        contents = [ImageContent(image_base64=b) for b in images_b64[:30]]
        msg = UserMessage(
            text=prompt + "\n\nGrade the attached answer-sheet page image(s) now.",
            file_contents=contents,
        )
        reply = await chat.send_message(msg)
        parsed = _parse_json(reply if isinstance(reply, str) else str(reply))
        if not parsed:
            logger.warning("Gemini returned unparseable output")
            return None
        return _clamp_result(parsed, scheme)
    except Exception as e:  # noqa
        logger.warning("Gemini grading failed: %s", e)
        return None
