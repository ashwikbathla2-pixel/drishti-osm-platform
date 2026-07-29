"""Evidence-first multimodal answer-sheet grader.

The model reads handwriting and visual answers, but this module owns the safety
contract: marks are clamped to the scheme, every question is represented, and
uncertain work is routed to a human instead of being silently guessed.
"""
import os
import json
import asyncio
import base64
import logging
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field

import cbse_examiner_profile as examiner_profile
import cbse_calibration
try:
    from dotenv import load_dotenv
except ImportError:  # Keep contract/unit tests usable before optional app deps install.
    def load_dotenv(*_args, **_kwargs):
        return False

load_dotenv(Path(__file__).with_name(".env"))
logger = logging.getLogger("drishti.gemini")

GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.6-flash")
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
GEMINI_VERIFIER_API_KEY = os.environ.get("GEMINI_VERIFIER_API_KEY") or GEMINI_API_KEY
EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY")
GEMINI_THINKING_LEVEL = os.environ.get("GEMINI_THINKING_LEVEL", "high").strip().lower()
if GEMINI_THINKING_LEVEL not in {"minimal", "low", "medium", "high"}:
    GEMINI_THINKING_LEVEL = "high"
GEMINI_MEDIA_RESOLUTION = os.environ.get("GEMINI_MEDIA_RESOLUTION", "high").strip().lower()
if GEMINI_MEDIA_RESOLUTION not in {"low", "medium", "high"}:
    GEMINI_MEDIA_RESOLUTION = "high"
try:
    MAX_GEMINI_PAGES = max(1, min(int(os.environ.get("MAX_GEMINI_PAGES", "30")), 100))
except (TypeError, ValueError):
    MAX_GEMINI_PAGES = 30

# --- Consensus quorum (Reader B) -------------------------------------------- #
# The second reader only adds value if it fails DIFFERENTLY from Gemini, so it must
# be a different vendor. Model ids are env-driven — point OPENAI_MODEL at whatever
# vision model your key actually has access to; the defaults are safe current ids.
OPENAI_MODEL = os.environ.get("OPENAI_MODEL", "gpt-4o")
CHECKER_MODEL = os.environ.get("AI_CHECKER_MODEL", GEMINI_MODEL)
VERIFIER_PROVIDER = os.environ.get("AI_VERIFIER_PROVIDER", "gemini").strip().lower()
if VERIFIER_PROVIDER not in {"gemini", "openai"}:
    VERIFIER_PROVIDER = "gemini"
VERIFIER_MODEL = os.environ.get(
    "AI_VERIFIER_MODEL",
    "gemini-3.1-pro-preview" if VERIFIER_PROVIDER == "gemini" else OPENAI_MODEL,
)
CONSENSUS_ENABLED = os.environ.get("CONSENSUS_GRADING", "1").strip().lower() not in (
    "0", "false", "no", "off",
)
try:
    # Per-question mark gap at/above which the two readers are treated as diverging
    # and the question is auto-escalated to human review.
    CONSENSUS_MARK_THRESHOLD = float(os.environ.get("CONSENSUS_DIVERGENCE_THRESHOLD", "3"))
except (TypeError, ValueError):
    CONSENSUS_MARK_THRESHOLD = 3.0

HIGH_CONFIDENCE = 0.85
MEDIUM_CONFIDENCE = 0.60

# Soft text-ending signals used to derive `continuation_reference` deterministically whenever
# there is no live model to ask directly (demo fallback, or a defensive cross-check).
_CONTINUATION_KEYWORDS = (
    "continued on", "contd", "cont'd", "see next page", "see over", "turn over",
    "p.t.o", "continued...", "continued overleaf",
)


class _RubricBreakdown(BaseModel):
    criterion: str
    awarded: float
    possible: float
    evidence: str


class _VisualEvidence(BaseModel):
    present: bool = False
    type: str = "none"
    checks: List[str] = Field(default_factory=list)
    summary: str = ""


class _QuestionReading(BaseModel):
    q_no: str
    pages: List[int] = Field(default_factory=list)
    transcription: str = ""
    ai_mark: Optional[float] = None
    max_mark: float
    rubric_breakdown: List[_RubricBreakdown] = Field(default_factory=list)
    visual_evidence: _VisualEvidence = Field(default_factory=_VisualEvidence)
    justification: str
    confidence: float
    needs_human_review: bool
    review_reasons: List[str] = Field(default_factory=list)
    continuation_reference: bool = False
    alternative_interpretations: List[str] = Field(default_factory=list)


class _GraderResponse(BaseModel):
    questions: List[_QuestionReading]
    total_ai_mark: float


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


def build_grader_prompt(scheme: List[dict], role: str = "checker") -> str:
    scheme_json = json.dumps(scheme, ensure_ascii=False, indent=1)
    role_instruction = (
        "You are the CHECKER: produce the first independent evidence reading. "
        "You have not seen and must not anticipate any other reader's result."
        if role == "checker" else
        "You are the VERIFIER: perform a fresh independent reading from the original "
        "script and rubric only. You have not been shown the Checker's result; do not "
        "infer, imitate, or reconcile with another reader."
    )
    return (
        role_instruction + "\n\n"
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
        "CALIBRATION ANCHORS (apply as policy, not as candidate evidence):\n"
        + examiner_profile.calibration_text()
        + "\n\nOFFICIAL SOURCE-LINKED EXAMINER MICRO-CASES:\n"
        + cbse_calibration.calibration_context(scheme)
        + "\n\nMARKING SCHEME (JSON):\n" + scheme_json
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


def _safe_error(error: Exception) -> str:
    """Return a useful error message without ever leaking configured API keys."""
    message = f"{type(error).__name__}: {error}"
    for secret in (GEMINI_API_KEY, GEMINI_VERIFIER_API_KEY, EMERGENT_LLM_KEY):
        if secret:
            message = message.replace(secret, "[REDACTED]")
    return message[:500]


def runtime_config() -> Dict[str, Any]:
    """Expose operational AI metadata while keeping credentials server-side."""
    if GEMINI_API_KEY:
        provider = "google_genai"
    elif EMERGENT_LLM_KEY:
        provider = "emergent_gateway"
    else:
        provider = "deterministic_demo"
    return {
        "configured": bool(GEMINI_API_KEY or EMERGENT_LLM_KEY),
        "checker_configured": bool(GEMINI_API_KEY or EMERGENT_LLM_KEY),
        "verifier_configured": bool(
            CONSENSUS_ENABLED
            and (
                (VERIFIER_PROVIDER == "gemini" and GEMINI_VERIFIER_API_KEY)
                or (VERIFIER_PROVIDER == "openai" and EMERGENT_LLM_KEY)
            )
        ),
        "provider": provider,
        "checker_model": CHECKER_MODEL,
        "verifier_model": VERIFIER_MODEL,
        "checker_api_version": "v1beta" if "preview" in CHECKER_MODEL else "v1",
        "verifier_api_version": "v1beta" if "preview" in VERIFIER_MODEL else "v1",
        "verifier_provider": VERIFIER_PROVIDER,
        "verifier_independence": (
            "blind_different_model_same_vendor"
            if VERIFIER_PROVIDER == "gemini"
            else "blind_cross_vendor"
        ),
        "consensus_enabled": CONSENSUS_ENABLED,
        "thinking_level": GEMINI_THINKING_LEVEL,
        "media_resolution": GEMINI_MEDIA_RESOLUTION,
        "max_pages_per_read": MAX_GEMINI_PAGES,
        "structured_output": True,
        "credentials_exposed": False,
        "examiner_profile": examiner_profile.public_metadata(),
        "calibration_pack": cbse_calibration.public_metadata(),
    }


def _decoded_page_parts(types, images_b64: List[str]) -> list:
    """Decode only valid page images and convert them to Gemini multimodal parts."""
    parts = []
    for encoded in images_b64[:MAX_GEMINI_PAGES]:
        try:
            payload = base64.b64decode(encoded, validate=True)
        except (TypeError, ValueError):
            continue
        if payload:
            parts.append(types.Part.from_bytes(data=payload, mime_type="image/jpeg"))
    return parts


def _direct_gemini_read(
    images_b64: List[str],
    scheme: List[dict],
    role: str = "checker",
    model: Optional[str] = None,
    api_key: Optional[str] = None,
) -> Optional[dict]:
    """Synchronous blind Gemini read, executed off the event loop."""
    normalized_role = "verifier" if role == "verifier" else "checker"
    selected_model = model or (VERIFIER_MODEL if normalized_role == "verifier" else CHECKER_MODEL)
    api_version = "v1beta" if "preview" in selected_model else "v1"
    selected_key = api_key or (
        GEMINI_VERIFIER_API_KEY if normalized_role == "verifier" else GEMINI_API_KEY
    )
    if not selected_key:
        return None
    try:
        from google import genai
        from google.genai import types
    except Exception as error:  # noqa: BLE001
        logger.warning("Google Gen AI SDK unavailable: %s", _safe_error(error))
        return None

    parts = _decoded_page_parts(types, images_b64)
    if not parts:
        return None

    prompt = build_grader_prompt(scheme, role=normalized_role)
    try:
        client = genai.Client(
            api_key=selected_key,
            http_options={"api_version": api_version},
        )
        config = types.GenerateContentConfig(
            system_instruction=examiner_profile.system_instruction(normalized_role),
            response_mime_type="application/json",
            response_schema=_GraderResponse,
            thinking_config=types.ThinkingConfig(thinking_level=GEMINI_THINKING_LEVEL),
            media_resolution=getattr(
                types.MediaResolution,
                f"MEDIA_RESOLUTION_{GEMINI_MEDIA_RESOLUTION.upper()}",
            ),
        )
        response = client.models.generate_content(
            model=selected_model,
            contents=[
                *parts,
                (
                    prompt
                    + "\n\nGrade the attached answer-book page image(s) now. "
                    "Return the complete evidence record for every scheme question."
                ),
            ],
            config=config,
        )
        parsed_value = getattr(response, "parsed", None)
        if isinstance(parsed_value, BaseModel):
            parsed = parsed_value.model_dump()
        elif isinstance(parsed_value, dict):
            parsed = parsed_value
        else:
            parsed = _parse_json(getattr(response, "text", "") or "")
        if not parsed:
            logger.warning("Gemini returned an empty or unparseable structured response")
            return None
        out = _clamp_result(parsed, scheme)
        out["model"] = selected_model
        out["provider"] = "google_genai"
        out["role"] = normalized_role
        out["examiner_profile"] = examiner_profile.public_metadata()
        return out
    except Exception as error:  # noqa: BLE001
        logger.warning(
            "Direct Gemini %s read failed: %s",
            normalized_role,
            _safe_error(error),
        )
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
    if not images_b64:
        return None

    # Prefer Google's first-party SDK when a Gemini key is configured. The legacy
    # gateway remains a compatibility fallback for existing Drishti installations.
    if GEMINI_API_KEY:
        direct_result = await asyncio.to_thread(_direct_gemini_read, images_b64, scheme)
        if direct_result:
            return direct_result
    if not EMERGENT_LLM_KEY:
        return None
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent
    except Exception as error:  # noqa: BLE001
        logger.warning("emergentintegrations unavailable: %s", _safe_error(error))
        return None

    prompt = build_grader_prompt(scheme, role="checker")
    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id="drishti-grade",
            system_message=examiner_profile.system_instruction("checker"),
        ).with_model("gemini", CHECKER_MODEL)
        contents = [ImageContent(image_base64=b) for b in images_b64[:MAX_GEMINI_PAGES]]
        msg = UserMessage(
            text=prompt + "\n\nGrade the attached answer-sheet page image(s) now.",
            file_contents=contents,
        )
        reply = await chat.send_message(msg)
        parsed = _parse_json(reply if isinstance(reply, str) else str(reply))
        if not parsed:
            logger.warning("Gemini returned unparseable output")
            return None
        out = _clamp_result(parsed, scheme)
        out["model"] = CHECKER_MODEL
        out["provider"] = "emergent_gateway"
        out["examiner_profile"] = examiner_profile.public_metadata()
        return out
    except Exception as error:  # noqa: BLE001
        logger.warning("Gemini grading failed: %s", _safe_error(error))
        return None


# --------------------------------------------------------------------------- #
# Consensus quorum: a blind second model + divergence auto-escalation
# --------------------------------------------------------------------------- #
async def grade_with_openai(images_b64: List[str], scheme: List[dict]) -> Optional[dict]:
    """Optional cross-vendor Reader B used when AI_VERIFIER_PROVIDER=openai."""
    if not CONSENSUS_ENABLED or not EMERGENT_LLM_KEY or not images_b64:
        return None
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent
    except Exception as error:  # noqa: BLE001
        logger.warning("emergentintegrations unavailable for reader B: %s", _safe_error(error))
        return None

    prompt = build_grader_prompt(scheme, role="verifier")
    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id="drishti-grade-b",
            system_message=examiner_profile.system_instruction("verifier"),
        ).with_model("openai", VERIFIER_MODEL)
        contents = [ImageContent(image_base64=b) for b in images_b64[:MAX_GEMINI_PAGES]]
        msg = UserMessage(
            text=prompt + "\n\nGrade the attached answer-sheet page image(s) now.",
            file_contents=contents,
        )
        reply = await chat.send_message(msg)
        parsed = _parse_json(reply if isinstance(reply, str) else str(reply))
        if not parsed:
            logger.warning("Reader B (OpenAI) returned unparseable output")
            return None
        out = _clamp_result(parsed, scheme)
        out["model"] = VERIFIER_MODEL  # _clamp_result stamps GEMINI_MODEL by default
        return out
    except Exception as error:  # noqa: BLE001
        logger.warning("Reader B (OpenAI) grading failed: %s", _safe_error(error))
        return None


async def grade_with_gemini_verifier(
    images_b64: List[str],
    scheme: List[dict],
) -> Optional[dict]:
    """Blind Reader B using Gemini 3.1 Pro and the Subject-Head verifier profile."""
    if (
        not CONSENSUS_ENABLED
        or not GEMINI_VERIFIER_API_KEY
        or not images_b64
    ):
        return None
    return await asyncio.to_thread(
        _direct_gemini_read,
        images_b64,
        scheme,
        "verifier",
        VERIFIER_MODEL,
        GEMINI_VERIFIER_API_KEY,
    )


async def grade_with_verifier(
    images_b64: List[str],
    scheme: List[dict],
) -> Optional[dict]:
    """Route Reader B to the configured provider without exposing Reader A's result."""
    if VERIFIER_PROVIDER == "gemini":
        return await grade_with_gemini_verifier(images_b64, scheme)
    return await grade_with_openai(images_b64, scheme)


def demo_grade_variant(scheme: List[dict]) -> dict:
    """Deterministic Reader-B twin for the no-API-key path. Uses a different
    pseudo-random basis and different illegible picks than demo_grade() so the
    divergence + auto-escalation flow is demonstrable fully offline. Like two
    competent human readers, it agrees with Reader A on most items and diverges on a
    realistic minority."""
    out = []
    total = 0.0
    for i, q in enumerate(scheme):
        max_mark = q["marks"]
        seed = (i * 5 + len(q["q_no"]) * 2 + 1) % 10  # different basis than demo_grade
        if q.get("type") in ("mcq", "one_word"):
            mark = max_mark if seed not in (2, 6) else 0
            just = ("Exact match to scheme answer." if mark else
                    "Response did not exactly match the scheme answer.")
            conf = 0.95 if mark else 0.9
        else:
            ratio = 0.6 + (seed % 4) * 0.1  # 0.6..0.9
            if i % 7 == 3:  # occasionally read a descriptive answer a band apart from Reader A
                ratio = min(1.0, ratio + 0.3)
            mark = round(max_mark * ratio)
            just = "Independent second read; partial credit per covered key point(s)."
            conf = 0.78
        if i in (5, 12):  # Reader B finds a different pair illegible -> legibility disagreement
            mark = None
            just = "Answer illegible / not attempted — no marks awarded (not guessed)."
            conf = 0.0
        if mark is not None:
            total += mark
        transcription = "Demo answer transcription (reader B)" if mark is not None else ""
        out.append({
            "q_no": q["q_no"], "ai_mark": mark, "max_mark": max_mark,
            "justification": just, "confidence": conf,
            "confidence_label": _confidence_label(conf),
            "needs_human_review": conf < HIGH_CONFIDENCE,
            "review_reasons": (["Demo result requires human verification"] if conf < HIGH_CONFIDENCE else []),
            "pages": [], "transcription": transcription,
            "rubric_breakdown": [],
            "visual_evidence": {"present": False, "type": "none", "checks": [], "summary": ""},
            "continuation_reference": _detect_continuation_reference(transcription),
            "alternative_interpretations": [],
        })
    high = sum(m["confidence_label"] == "high" for m in out)
    medium = sum(m["confidence_label"] == "medium" for m in out)
    low = len(out) - high - medium
    scored = [m["confidence"] for m in out if m["ai_mark"] is not None]
    return {
        "marks": out, "total_ai_mark": round(total, 1),
        "overall_confidence": round(sum(scored) / len(scored), 3) if scored else 0.0,
        "review_summary": {"high": high, "medium": medium, "low": low,
                           "needs_human_review": sum(m["needs_human_review"] for m in out)},
        "model": "deterministic-demo-b", "engine_version": "evidence-grader-v2",
    }


def _question_consensus(mark_a, mark_b, threshold, max_mark=None) -> dict:
    """Return the explicit collision state for one independently-read answer.

    A percentage guard makes a one-mark MCQ disagreement a real conflict even when
    the global tolerance is higher. Both-reader abstention is deliberately unresolved:
    two models being unable to read an answer is not evidence that zero is correct.
    """
    a_none, b_none = mark_a is None, mark_b is None
    max_value = max(float(max_mark or 0), 1.0)
    effective_threshold = min(float(threshold), max(1.0, max_value * 0.5))
    if a_none and b_none:
        return {
            "gap": 0.0, "status": "abstain", "diverged": False,
            "requires_human_decision": True,
            "reason": "Both independent readers abstained; the evaluator must inspect the original script.",
            "effective_threshold": effective_threshold,
        }
    if a_none != b_none:
        scored = mark_b if a_none else mark_a
        blind, seer = ("Checker", "Verifier") if a_none else ("Verifier", "Checker")
        return {
            "gap": round(abs(float(scored or 0.0)), 2), "status": "conflict", "diverged": True,
            "requires_human_decision": True,
            "reason": (
                f"{blind} could not read the answer while {seer} scored {float(scored or 0):g}; "
                "the evaluator must adjudicate the legibility conflict."
            ),
            "effective_threshold": effective_threshold,
        }
    delta = abs(float(mark_a) - float(mark_b))
    if delta >= effective_threshold:
        return {
            "gap": round(delta, 2), "status": "conflict", "diverged": True,
            "requires_human_decision": True,
            "reason": (
                f"Independent readers differ by {delta:g} mark(s), meeting the "
                f"{effective_threshold:g}-mark question threshold."
            ),
            "effective_threshold": effective_threshold,
        }
    if delta > 0:
        return {
            "gap": round(delta, 2), "status": "near", "diverged": True,
            "requires_human_decision": False,
            "reason": f"Independent readers differ by {delta:g} mark(s), within the review tolerance.",
            "effective_threshold": effective_threshold,
        }
    return {
        "gap": 0.0, "status": "agree", "diverged": False,
        "requires_human_decision": False, "reason": "Both independent readers award the same mark.",
        "effective_threshold": effective_threshold,
    }


def _consensus_for_pair(mark_a, mark_b, threshold):
    """Backward-compatible tuple adapter used by older tests/integrations."""
    row = _question_consensus(mark_a, mark_b, threshold)
    return row["gap"], row["diverged"], row["requires_human_decision"], row["reason"]


def _reader_snapshot(reading: dict, role: str, vendor: str, available: bool = True) -> dict:
    return {
        "role": role,
        "vendor": vendor,
        "model": reading.get("model") if reading else None,
        "available": available,
        "independent": True,
        "input_scope": "original_script_and_rubric_only",
        "total_ai_mark": reading.get("total_ai_mark") if reading else None,
        "overall_confidence": reading.get("overall_confidence", 0.0) if reading else 0.0,
        "review_summary": reading.get("review_summary", {}) if reading else {},
        "engine_version": reading.get("engine_version") if reading else None,
        "marks": [dict(mark) for mark in reading.get("marks", [])] if reading else [],
    }


def _compute_consensus(reading_a: dict, reading_b: dict, source: str, threshold=None) -> dict:
    """Build a dual-reader contract without ever averaging model marks."""
    threshold = CONSENSUS_MARK_THRESHOLD if threshold is None else threshold
    checker_vendor = "deterministic" if source == "demo" else "gemini"
    verifier_vendor = (
        "deterministic"
        if source == "demo"
        else ("gemini" if source.endswith("+gemini") else "openai")
    )
    checker = _reader_snapshot(reading_a, "checker", checker_vendor)
    verifier = _reader_snapshot(reading_b, "verifier", verifier_vendor)
    b_by_q = {m["q_no"]: m for m in verifier["marks"]}
    merged_marks, consensus_marks, divergences = [], [], []
    status_counts = {"agree": 0, "near": 0, "conflict": 0, "abstain": 0}

    for checker_mark in checker["marks"]:
        q_no = checker_mark["q_no"]
        verifier_mark = b_by_q.get(q_no, {})
        comparison = _question_consensus(
            checker_mark.get("ai_mark"), verifier_mark.get("ai_mark"), threshold,
            checker_mark.get("max_mark") or verifier_mark.get("max_mark"),
        )
        status_counts[comparison["status"]] += 1
        row = {
            "q_no": q_no,
            "max_mark": checker_mark.get("max_mark") or verifier_mark.get("max_mark"),
            "checker_mark": checker_mark.get("ai_mark"),
            "verifier_mark": verifier_mark.get("ai_mark"),
            "checker_confidence": checker_mark.get("confidence", 0.0),
            "verifier_confidence": verifier_mark.get("confidence", 0.0),
            **comparison,
        }
        consensus_marks.append(row)
        if comparison["diverged"]:
            divergences.append(dict(row))

        legacy = {
            "mark_a": row["checker_mark"], "mark_b": row["verifier_mark"],
            "confidence_a": row["checker_confidence"], "confidence_b": row["verifier_confidence"],
            "delta": row["gap"], "diverged": row["diverged"],
            "escalated": row["requires_human_decision"], "status": row["status"],
            "requires_human_decision": row["requires_human_decision"], "reason": row["reason"],
        }
        merged = dict(checker_mark)
        merged["consensus"] = legacy
        if row["requires_human_decision"]:
            merged["needs_human_review"] = True
            review_reasons = list(merged.get("review_reasons", []))
            if row["reason"] not in review_reasons:
                review_reasons.append(row["reason"])
            merged["review_reasons"] = review_reasons[:6]
        merged_marks.append(merged)

    unresolved = [row["q_no"] for row in consensus_marks if row["requires_human_decision"]]
    divergent_questions = [row["q_no"] for row in divergences]
    near_questions = [row["q_no"] for row in consensus_marks if row["status"] == "near"]
    total_a, total_b = checker["total_ai_mark"], verifier["total_ai_mark"]
    verdict = "human_adjudication_required" if unresolved else (
        "minor_variance" if near_questions else "consensus"
    )
    consensus = {
        "enabled": True,
        "protocol": "independent_dual_read_v1",
        "mode": source,
        "threshold": threshold,
        "readers": [
            {"role": "checker", "vendor": checker_vendor, "model": checker["model"], "total": total_a},
            {"role": "verifier", "vendor": verifier_vendor, "model": verifier["model"], "total": total_b},
        ],
        "marks": consensus_marks,
        "per_question": consensus_marks,
        "status_counts": status_counts,
        "agreement_rate": round(status_counts["agree"] / len(consensus_marks), 3) if consensus_marks else 1.0,
        "total_a": total_a,
        "total_b": total_b,
        "checker_total": total_a,
        "verifier_total": total_b,
        "total_delta": round(abs(float(total_a or 0) - float(total_b or 0)), 1),
        "divergent_questions": divergent_questions,
        "near_questions": near_questions,
        "escalated_questions": unresolved,
        "unresolved_questions": unresolved,
        "escalated_count": len(unresolved),
        "divergences": divergences,
        "verdict": verdict,
        "human_is_final_authority": True,
        "auto_upload": False,
    }
    result = dict(reading_a)
    result.update({
        "marks": merged_marks,
        "source": source,
        "protocol": "independent_dual_read_v1",
        "checker": checker,
        "verifier": verifier,
        "consensus": consensus,
    })
    return result


def _single_reader_result(reading: dict, vendor: str, role: str = "checker") -> dict:
    """Expose a safe degraded contract without pretending one reader is a quorum."""
    if role == "verifier":
        checker = _reader_snapshot({}, "checker", "unavailable", available=False)
        verifier = _reader_snapshot(reading, "verifier", vendor)
        available_reader = verifier
    else:
        checker = _reader_snapshot(reading, "checker", vendor)
        verifier = _reader_snapshot({}, "verifier", "unavailable", available=False)
        available_reader = checker
    merged_marks, consensus_marks = [], []
    status_counts = {"agree": 0, "near": 0, "conflict": 0, "abstain": 0}
    for mark in available_reader["marks"]:
        status = "abstain" if mark.get("ai_mark") is None else "conflict"
        status_counts[status] += 1
        reason = (
            f"{role.title()} abstained and the other independent reader is unavailable."
            if status == "abstain" else
            "The other independent reader is unavailable; one AI reading cannot form a quorum."
        )
        row = {
            "q_no": mark["q_no"], "max_mark": mark.get("max_mark"),
            "checker_mark": mark.get("ai_mark") if role == "checker" else None,
            "verifier_mark": mark.get("ai_mark") if role == "verifier" else None,
            "checker_confidence": mark.get("confidence", 0.0) if role == "checker" else 0.0,
            "verifier_confidence": mark.get("confidence", 0.0) if role == "verifier" else 0.0,
            "gap": 0.0, "status": status, "diverged": status == "conflict",
            "requires_human_decision": True, "reason": reason,
            "effective_threshold": CONSENSUS_MARK_THRESHOLD,
        }
        consensus_marks.append(row)
        merged = dict(mark)
        merged["needs_human_review"] = True
        merged["consensus"] = {
            "mark_a": row["checker_mark"], "mark_b": row["verifier_mark"], "delta": 0.0,
            "diverged": row["diverged"], "escalated": True, "status": status,
            "requires_human_decision": True, "reason": reason,
        }
        merged_marks.append(merged)
    unresolved = [row["q_no"] for row in consensus_marks]
    result = dict(reading)
    result.update({
        "marks": merged_marks,
        "source": vendor,
        "protocol": "independent_dual_read_v1",
        "checker": checker,
        "verifier": verifier,
        "consensus": {
            "enabled": False,
            "protocol": "independent_dual_read_v1",
            "reason": "Only one AI reader was available; no AI quorum was formed.",
            "readers": [
                {"role": "checker", "vendor": checker["vendor"], "model": checker["model"],
                 "total": checker["total_ai_mark"]},
                {"role": "verifier", "vendor": verifier["vendor"], "model": verifier["model"],
                 "total": verifier["total_ai_mark"]},
            ],
            "marks": consensus_marks,
            "per_question": consensus_marks,
            "status_counts": status_counts,
            "verdict": "human_adjudication_required",
            "escalated_questions": unresolved,
            "unresolved_questions": unresolved,
            "escalated_count": len(unresolved),
            "divergences": [row for row in consensus_marks if row["diverged"]],
            "human_is_final_authority": True,
            "auto_upload": False,
        },
    })
    return result


async def grade_consensus(images_b64: List[str], scheme: List[dict]) -> dict:
    """Run Checker and Verifier independently, then compare without averaging marks."""
    a, b = await asyncio.gather(
        grade_with_gemini(images_b64, scheme),
        grade_with_verifier(images_b64, scheme),
    )
    if a and b:
        return _compute_consensus(a, b, f"gemini+{VERIFIER_PROVIDER}")
    if a:
        return _single_reader_result(a, "gemini")
    if b:
        return _single_reader_result(b, VERIFIER_PROVIDER, role="verifier")
    demo_a = demo_grade(scheme)
    if not CONSENSUS_ENABLED:
        return _single_reader_result(demo_a, "demo")
    return _compute_consensus(demo_a, demo_grade_variant(scheme), "demo")
