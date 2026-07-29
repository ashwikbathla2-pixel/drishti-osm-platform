import os
import json
import uuid
import base64
import logging
import copy
from pathlib import Path
from datetime import datetime, timezone

from fastapi import FastAPI, APIRouter, UploadFile, File, Form, HTTPException, Response
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
try:
    from motor.motor_asyncio import AsyncIOMotorClient
except ImportError:  # Local quick-start works without Mongo/Motor.
    AsyncIOMotorClient = None
from pydantic import BaseModel, Field
from typing import Any, List, Optional, Dict
import jwt

import marking_scheme as ms
import gemini_grader as grader
import pdf_pipeline as pdfp
import gen_page
import store as seed
import osm_features as osm
from osm_api import (
    append_audit_event,
    build_osm_router,
    create_moderation_cases,
    get_or_create_bundle_manifest,
    seed_osm_data,
    upsert_job_manifest,
)
from memory_db import InMemoryClient

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

mongo_url = os.environ.get("MONGO_URL")
if mongo_url and AsyncIOMotorClient is not None:
    client = AsyncIOMotorClient(mongo_url)
    db = client[os.environ.get("DB_NAME", "drishti")]
    DB_BACKEND = "mongodb"
else:
    client = InMemoryClient()
    db = client[os.environ.get("DB_NAME", "drishti")]
    DB_BACKEND = "memory"

JWT_SECRET = os.environ.get("JWT_SECRET", "drishti-local-development-secret-2026")

logging.basicConfig(level=logging.INFO,
                    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("drishti")

app = FastAPI(title="Drishti API")
api = APIRouter(prefix="/api/v1")

ROLE_NAMES = {
    "scan_operator": "Scan Operator",
    "evaluator": "Evaluator",
    "moderator": "Moderator",
    "admin": "Administrator",
    "candidate": "Candidate",
}


# --------------------------------------------------------------------------- #
# startup seed
# --------------------------------------------------------------------------- #
@app.on_event("startup")
async def _seed():
    if await db.bundles.count_documents({}) == 0:
        await db.bundles.insert_many(seed.seed_bundles())
    elif not await db.bundles.find_one({"candidate_code": "DL12-BST-09482"}):
        await db.bundles.insert_one(seed.seed_bundles()[-1])
    if await db.deviations.count_documents({}) == 0:
        await db.deviations.insert_many(seed.seed_deviations())
    if await db.devices.count_documents({}) == 0:
        await db.devices.insert_many(seed.seed_devices())
    if await db.generations.count_documents({}) == 0:
        await db.generations.insert_many(seed.DRI_HISTORY)
    await seed_osm_data(db, _scheme())
    logger.info("Drishti seed complete")


def _scheme():
    return ms.scheme_as_dicts()


def _now():
    return datetime.now(timezone.utc).isoformat()


# --------------------------------------------------------------------------- #
# non-secret runtime status
# --------------------------------------------------------------------------- #
@api.get("/ai/config")
async def ai_config():
    """Report the active reader policy without exposing API credentials."""
    return grader.runtime_config()


# --------------------------------------------------------------------------- #
# auth
# --------------------------------------------------------------------------- #
class LoginReq(BaseModel):
    role: str
    candidate_code: Optional[str] = None


@api.post("/auth/login")
async def login(req: LoginReq):
    if req.role not in ROLE_NAMES:
        raise HTTPException(400, "Unknown role")
    name = ROLE_NAMES[req.role]
    candidate_code = None
    if req.role == "candidate":
        candidate_code = req.candidate_code or "DL12-BST-09482"
        if not await db.bundles.find_one({"candidate_code": candidate_code}):
            raise HTTPException(404, "Candidate answer book not found")
        name = f"Candidate {candidate_code.split('|')[1] if '|' in candidate_code else candidate_code}"
    payload = {"role": req.role, "name": name, "iat": int(datetime.now(timezone.utc).timestamp())}
    if candidate_code:
        payload["candidate_code"] = candidate_code
    token = jwt.encode(payload, JWT_SECRET, algorithm="HS256")
    user = {"name": name, "role": req.role}
    if candidate_code:
        user["candidate_code"] = candidate_code
    return {"token": token, "user": user}


@api.get("/me")
async def me(token: Optional[str] = None):
    if not token:
        raise HTTPException(401, "No token")
    try:
        data = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
        result = {"name": data["name"], "role": data["role"]}
        if data.get("candidate_code"):
            result["candidate_code"] = data["candidate_code"]
        return result
    except Exception:
        raise HTTPException(401, "Invalid token")


# --------------------------------------------------------------------------- #
# scheme / stats / queue / devices
# --------------------------------------------------------------------------- #
@api.get("/scheme")
async def get_scheme():
    return {"scheme": _scheme(), "total_marks": ms.total_marks(),
            "subject": "Business Studies", "label": "CBSE Class 12 · Business Studies (80)"}


def _median(values: List[float]) -> Optional[float]:
    ordered = sorted(values)
    if not ordered:
        return None
    middle = len(ordered) // 2
    if len(ordered) % 2:
        return round(float(ordered[middle]), 1)
    return round((float(ordered[middle - 1]) + float(ordered[middle])) / 2.0, 1)


def _age_minutes(raw: Optional[str]) -> Optional[int]:
    if not raw:
        return None
    try:
        stamp = datetime.fromisoformat(str(raw))
    except ValueError:
        return None
    if stamp.tzinfo is None:
        stamp = stamp.replace(tzinfo=timezone.utc)
    return max(0, int((datetime.now(timezone.utc) - stamp).total_seconds() // 60))


@api.get("/stats")
async def stats():
    """Control-tower stats: every figure is computed from stored records — honest zeros
    are preferred over fabricated numbers when a collection is still empty."""
    gens = await db.generations.find({}, {"_id": 0}).to_list(200)
    devs = await db.deviations.find({}, {"_id": 0}).to_list(500)
    bundles = await db.bundles.find({}, {"_id": 0, "pages": 0}).to_list(500)
    base = seed.compute_stats(gens, devs, bundles)

    # --- evaluated today + median turnaround (per-bundle marking seconds) ---
    today = datetime.now(timezone.utc).date().isoformat()
    evaluated = [b for b in bundles if (b.get("evaluation") or {}).get("evaluated_at")]
    evaluated_today = len([
        b for b in evaluated if str(b["evaluation"]["evaluated_at"])[:10] == today
    ])
    turnaround_samples: List[float] = []
    for b in evaluated:
        seconds = (b.get("evaluation") or {}).get("marking_seconds")
        if isinstance(seconds, dict) and seconds:
            total = sum(float(v) for v in seconds.values() if isinstance(v, (int, float)))
            if total > 0:
                turnaround_samples.append(total)
        elif isinstance(seconds, (int, float)) and float(seconds) > 0:
            turnaround_samples.append(float(seconds))

    # --- page integrity from ScriptDNA manifests ---
    manifests = await db.script_manifests.find(
        {}, {"_id": 0, "status": 1, "issues": 1, "pages": 1}
    ).to_list(5000)
    pages_total = sum(len(m.get("pages", [])) for m in manifests)
    pages_verified = sum(
        len([p for p in m.get("pages", []) if p.get("quality") == "verified"])
        for m in manifests
    )
    all_issues = [i for m in manifests for i in m.get("issues", [])]
    open_blocking = len([i for i in all_issues if i.get("status") == "open" and i.get("blocking")])
    duplicates_caught = len([i for i in all_issues if i.get("type") == "duplicate_page"])
    integrity_pct = round(pages_verified / pages_total * 100.0, 2) if pages_total else None

    # --- risk-ranked moderation queue (reuses osm.calculate_risk output stored on cases) ---
    open_cases = await db.moderation_cases.find(
        {"status": "open"}, {"_id": 0}
    ).sort("risk_score", -1).to_list(500)
    risk_queue = [{
        "case_id": c.get("case_id"),
        "bundle_id": c.get("bundle_id"),
        "candidate_code": c.get("candidate_code"),
        "subject": c.get("subject"),
        "q_no": c.get("q_no"),
        "risk_score": c.get("risk_score"),
        "tier": c.get("tier"),
        "route": c.get("route"),
        "age_minutes": _age_minutes(c.get("created_at")),
        "reasons": [
            comp.get("label") for comp in (c.get("components") or [])[:3] if comp.get("label")
        ],
    } for c in open_cases[:6]]

    # --- per-evaluator drift from MarkerGuard seed checkpoints ---
    sessions = await db.marker_sessions.find({}, {"_id": 0}).sort("updated_at", -1).to_list(50)
    drift = []
    for session in sessions[:6]:
        failure_rate = float(session.get("seed_failure_rate", 0.0) or 0.0)
        checkpoints = session.get("checkpoints", [])
        drift.append({
            "session_id": session.get("session_id"),
            "evaluator_id": session.get("evaluator_id"),
            "status": session.get("status"),
            "seed_accuracy": round((1.0 - failure_rate) * 100.0, 1),
            "drift_sigma": round(float(session.get("ewma_residual", 0.0) or 0.0), 2),
            "consecutive_failures": int(session.get("consecutive_failures", 0) or 0),
            "marked_count": await db.bundles.count_documents(
                {"evaluation.marker_session_id": session.get("session_id")}
            ),
            "checkpoints": [{
                "id": cp.get("script_id") or cp.get("checkpoint_id"),
                "residual": cp.get("residual"),
                "tolerance": cp.get("tolerance"),
                "passed": bool(cp.get("passed")),
                "marked_at": cp.get("marked_at"),
            } for cp in checkpoints[-8:]],
        })

    # --- recent tamper-evident ledger entries ---
    ledger_rows = await db.audit_events.find(
        {}, {"_id": 0, "payload": 0}
    ).sort("sequence", -1).to_list(8)
    ledger_seals = await db.audit_events.count_documents({})
    active_rubric = await db.rubric_versions.find_one(
        {"status": "active"}, {"_id": 0, "version_id": 1}
    )

    return {
        **base,
        "generated_at": _now(),
        "evaluated_today": evaluated_today,
        "evaluated_total": len(evaluated),
        "median_turnaround_seconds": _median(turnaround_samples),
        "turnaround_samples": len(turnaround_samples),
        "page_integrity_pct": integrity_pct,
        "pages_total": pages_total,
        "pages_verified": pages_verified,
        "pages_held": pages_total - pages_verified,
        "open_blocking_issues": open_blocking,
        "duplicates_caught": duplicates_caught,
        "manifests_blocked": len([m for m in manifests if m.get("status") == "blocked"]),
        "priority_deviations": base.get("open_deviations", 0),
        "moderation_open": len(open_cases),
        "moderation_high": len([c for c in open_cases if c.get("tier") == "high"]),
        "moderator_actions_due": len(open_cases),
        "risk_queue": risk_queue,
        "drift": drift,
        "sessions_paused": len([s for s in sessions if s.get("status") == "paused"]),
        "ledger": ledger_rows,
        "ledger_seals": ledger_seals,
        "active_rubric_version": (active_rubric or {}).get("version_id"),
    }


# Inject one hidden gold-standard bundle roughly every 8-12 real evaluations for an active evaluator.
SEED_INJECTION_CADENCE = 10


async def _evaluations_since_last_seed(session: dict) -> int:
    """Count real marking evaluations recorded for this session after its most recent seed checkpoint."""
    checkpoints = session.get("checkpoints", [])
    last_seed_at = checkpoints[-1].get("marked_at", "") if checkpoints else session.get("started_at", "")
    rows = await db.bundles.find(
        {"evaluation.marker_session_id": session.get("session_id")}, {"_id": 0, "evaluation.evaluated_at": 1}
    ).to_list(1000)
    return len([
        row for row in rows
        if (row.get("evaluation") or {}).get("evaluated_at", "") > (last_seed_at or "")
    ])


def _pick_seed_bundle(items: List[dict]) -> Optional[dict]:
    """Deterministically pick one not-yet-evaluated bundle to flag as the hidden gold-standard check."""
    unevaluated = sorted((item for item in items if not item.get("evaluation")), key=lambda item: item["bundle_id"])
    return unevaluated[0] if unevaluated else None


@api.get("/queue")
async def queue(evaluator_id: Optional[str] = None, marker_session_id: Optional[str] = None):
    bundles = await db.bundles.find({}, {"_id": 0, "pages": 0}).to_list(500)
    bundles.sort(key=lambda b: b.get("ingested_at", ""), reverse=True)
    items = [{**b, "is_seed": False} for b in bundles]
    session = None
    if marker_session_id:
        session = await db.marker_sessions.find_one({"session_id": marker_session_id}, {"_id": 0})
    elif evaluator_id:
        session = await db.marker_sessions.find_one(
            {"evaluator_id": evaluator_id}, {"_id": 0}, sort=[("updated_at", -1)]
        )
    if session and session.get("status") == "monitoring" and (session.get("calibration") or {}).get("status") == "passed":
        if await _evaluations_since_last_seed(session) >= SEED_INJECTION_CADENCE:
            candidate = _pick_seed_bundle(items)
            if candidate is not None:
                candidate["is_seed"] = True
    return {"items": items}


@api.get("/devices")
async def devices():
    items = await db.devices.find({}, {"_id": 0}).to_list(100)
    return {"items": items}


class Heartbeat(BaseModel):
    device_id: str


@api.post("/devices/heartbeat")
async def heartbeat(hb: Heartbeat):
    await db.devices.update_one({"device_id": hb.device_id},
                                {"$set": {"last_heartbeat": _now(), "status": "online"}})
    return {"ok": True}


# --------------------------------------------------------------------------- #
# deviations
# --------------------------------------------------------------------------- #
@api.get("/deviations")
async def deviations(status: str = "open"):
    q = {} if status == "all" else {"status": status}
    items = await db.deviations.find(q, {"_id": 0}).to_list(500)
    return {"items": items}


@api.post("/deviations/{dev_id}/approve")
async def approve_dev(dev_id: str):
    r = await db.deviations.update_one({"dev_id": dev_id}, {"$set": {"status": "upheld", "resolved_at": _now()}})
    if r.matched_count == 0:
        raise HTTPException(404, "Deviation not found")
    await append_audit_event(db, "deviation_upheld", "deviation", dev_id, "moderator", {})
    return {"ok": True, "action": "upheld"}


@api.post("/deviations/{dev_id}/reevaluate")
async def reeval_dev(dev_id: str):
    dev = await db.deviations.find_one({"dev_id": dev_id}, {"_id": 0})
    if not dev:
        raise HTTPException(404, "Deviation not found")
    await db.deviations.update_one({"dev_id": dev_id}, {"$set": {"status": "reevaluate", "resolved_at": _now()}})
    await db.bundles.update_one({"bundle_id": dev["bundle_id"]}, {"$set": {"status": "ready"}})
    await append_audit_event(db, "deviation_reopened", "deviation", dev_id, "moderator", {
        "bundle_id": dev["bundle_id"],
    })
    return {"ok": True, "action": "reevaluate"}


# --------------------------------------------------------------------------- #
# bundle detail + grading + evaluation
# --------------------------------------------------------------------------- #
def _bundle_public(b: dict) -> dict:
    pages = b.get("pages")
    page_count = b.get("page_count", len(pages) if pages else 24)
    evaluation = b.get("evaluation")
    human_locked = bool((evaluation or {}).get("human_locked"))
    return {
        "bundle_id": b["bundle_id"],
        "candidate_code": b["candidate_code"],
        "subject": b["subject"],
        "page_count": page_count,
        "status": b.get("status"),
        "ingested_at": b.get("ingested_at"),
        "evaluation": evaluation,
        # The evidence twin remains sealed until the evaluator locks a human mark.
        "ai_reading": b.get("ai_reading") if human_locked else None,
        "ai_reading_status": "revealed" if human_locked and b.get("ai_reading") else (
            "sealed" if b.get("ai_reading") else "not_started"
        ),
        "official_result": b.get("official_result") if human_locked else None,
        "authorized_for_upload": bool(b.get("authorized_for_upload", False)) if human_locked else False,
        "adjudication_receipt": b.get("adjudication_receipt") if human_locked else None,
        "manifest_id": b.get("manifest_id"),
        "synthetic_pages": b.get("synthetic_pages", False),
    }


@api.get("/bundle/{bundle_id}")
async def bundle_detail(bundle_id: str):
    b = await db.bundles.find_one({"bundle_id": bundle_id}, {"_id": 0})
    if not b:
        raise HTTPException(404, "Bundle not found")
    return _bundle_public(b)


@api.get("/bundle/{bundle_id}/page/{page_no}/image")
async def bundle_page_image(bundle_id: str, page_no: int):
    b = await db.bundles.find_one({"bundle_id": bundle_id})
    if not b:
        raise HTTPException(404, "Bundle not found")
    pages = b.get("pages")
    if pages:
        for p in pages:
            if p["page_no"] == page_no:
                return Response(content=base64.b64decode(p["full_b64"]), media_type="image/jpeg")
        raise HTTPException(404, "Page not found")
    data = gen_page.gen_answer_page(b["candidate_code"], page_no, b.get("subject", "Business Studies"))
    return Response(content=data, media_type="image/jpeg")


@api.post("/ai-read/{bundle_id}")
async def ai_read(bundle_id: str):
    b = await db.bundles.find_one({"bundle_id": bundle_id})
    if not b:
        raise HTTPException(404, "Bundle not found")
    human_locked = bool((b.get("evaluation") or {}).get("human_locked"))
    if not human_locked:
        return {
            "status": "sealed",
            "revealed": False,
            "message": "The independent evidence reading starts only after the human decision is locked.",
            "read_at": None,
            "engine_version": "evidence-grader-v2",
        }
    if b.get("ai_reading"):
        return {**b["ai_reading"], "status": "revealed", "revealed": True}
    scheme = _scheme()
    pages = b.get("pages")
    if pages:
        # real finalized upload -> grade the actual scanned pages
        images = pdfp.images_for_grading(pages)
    else:
        # synthetic demo bundle -> render the candidate's real BS answers for Gemini
        images = gen_page.build_demo_answer_pages(b["candidate_code"], scheme, b.get("subject", "Business Studies"))
    # Two-reader consensus quorum: blind independent model reads, with per-question
    # divergences auto-escalated to human review. Falls back to a single reader, or
    # to two deterministic demo readers offline so the flow stays demonstrable.
    result = await grader.grade_consensus(images, scheme)
    source = result.get("source", "demo")
    manifest = await get_or_create_bundle_manifest(db, b, scheme)
    read_at = _now()
    ai_reading = osm.enrich_ai_reading({
        "source": source,
        "total_ai_mark": result["total_ai_mark"],
        "max_total": ms.total_marks(),
        "marks": result["marks"],
        "overall_confidence": result.get("overall_confidence", 0.0),
        "review_summary": result.get("review_summary", {}),
        "model": result.get("model"),
        "engine_version": result.get("engine_version"),
        "read_at": read_at,
    }, scheme, manifest.get("answer_map", []))
    checker = osm.enrich_ai_reading({
        **(result.get("checker") or {}),
        "read_at": read_at,
    }, scheme, manifest.get("answer_map", []))
    verifier = osm.enrich_ai_reading({
        **(result.get("verifier") or {}),
        "read_at": read_at,
    }, scheme, manifest.get("answer_map", []))
    checker_by_q = {mark["q_no"]: mark for mark in checker.get("marks", [])}
    verifier_by_q = {mark["q_no"]: mark for mark in verifier.get("marks", [])}
    consensus = copy.deepcopy(result.get("consensus") or {})
    consensus_marks = []
    for original in consensus.get("marks") or consensus.get("per_question") or []:
        row = dict(original)
        checker_mark = checker_by_q.get(row.get("q_no"), {})
        verifier_mark = verifier_by_q.get(row.get("q_no"), {})
        row["checker_reading_status"] = checker_mark.get("reading_status", "unable_to_read")
        row["verifier_reading_status"] = verifier_mark.get("reading_status", "unable_to_read")
        row["checker_evidence_citations"] = checker_mark.get("evidence_citations", [])
        row["verifier_evidence_citations"] = verifier_mark.get("evidence_citations", [])
        consensus_marks.append(row)
    consensus["marks"] = consensus_marks
    consensus["per_question"] = consensus_marks
    ai_reading.update({
        "protocol": result.get("protocol", "independent_dual_read_v1"),
        "checker": checker,
        "verifier": verifier,
        "consensus": consensus,
        "human_is_final_authority": True,
        "authorized_for_upload": False,
    })
    await db.bundles.update_one({"bundle_id": bundle_id}, {"$set": {"ai_reading": ai_reading}})
    return {**ai_reading, "status": "revealed", "revealed": True}


class EvaluateReq(BaseModel):
    marks: Dict[str, float]
    pages_viewed: List[int] = Field(default_factory=list)
    final: bool = False
    human_locked: Optional[bool] = None
    rubric_version_id: Optional[str] = None
    evaluator_id: str = "EVAL-DEMO"
    marker_session_id: Optional[str] = None
    marking_seconds: Dict[str, float] = Field(default_factory=dict)


class AdjudicationReq(BaseModel):
    evaluator_id: str
    decisions: Any = Field(default_factory=list)
    authorize_upload: bool = True


def _normalize_adjudication_decisions(raw: Any) -> List[Dict[str, Any]]:
    """Accept the canonical list plus a map-shaped compatibility form."""
    if isinstance(raw, dict):
        rows = []
        for q_no, value in raw.items():
            if not isinstance(value, dict):
                raise HTTPException(400, f"Decision for {q_no} must be an object")
            rows.append({"q_no": q_no, **value})
    elif isinstance(raw, list):
        rows = raw
    else:
        raise HTTPException(400, "decisions must be a list or question-keyed object")

    normalized, seen = [], set()
    for value in rows:
        if not isinstance(value, dict):
            raise HTTPException(400, "Each adjudication decision must be an object")
        q_no = str(value.get("q_no", "")).strip()
        if not q_no:
            raise HTTPException(400, "Each adjudication decision needs q_no")
        if q_no in seen:
            raise HTTPException(400, f"Duplicate adjudication decision for {q_no}")
        seen.add(q_no)
        try:
            official_mark = float(value["official_mark"])
        except (KeyError, TypeError, ValueError):
            raise HTTPException(400, f"Decision for {q_no} needs a numeric official_mark")
        normalized.append({
            "q_no": q_no,
            "official_mark": official_mark,
            "reason": str(value.get("reason") or "").strip()[:1000],
        })
    return normalized


@api.post("/evaluate/{bundle_id}")
async def evaluate(bundle_id: str, req: EvaluateReq):
    b = await db.bundles.find_one({"bundle_id": bundle_id})
    if not b:
        raise HTTPException(404, "Bundle not found")
    marker_session = None
    if req.marker_session_id:
        marker_session = await db.marker_sessions.find_one({"session_id": req.marker_session_id}, {"_id": 0})
    if not marker_session and req.evaluator_id:
        marker_session = await db.marker_sessions.find_one(
            {"evaluator_id": req.evaluator_id}, {"_id": 0}, sort=[("updated_at", -1)]
        )
    if marker_session and marker_session.get("status") == "paused":
        failures = int(marker_session.get("consecutive_failures", 0))
        raise HTTPException(423, f"Marking paused pending calibration re-check for this evaluator "
                                 f"({failures} consecutive hidden-seed failures). Resume the marker "
                                 f"session before submitting further marks.")
    human_locked = req.final if req.human_locked is None else req.human_locked
    if (b.get("evaluation") or {}).get("human_locked"):
        raise HTTPException(409, "The human decision is locked; use the controlled re-review workflow")
    scheme_rows = _scheme()
    scheme = {q["q_no"]: q for q in scheme_rows}
    manifest = await get_or_create_bundle_manifest(db, b, scheme_rows)
    if manifest.get("status") == "blocked":
        raise HTTPException(409, {
            "message": "ScriptDNA blockers must be resolved or supervisor-waived before marking.",
            "manifest_id": manifest["manifest_id"],
            "issues": [issue for issue in manifest["issues"] if issue["status"] == "open" and issue["blocking"]],
        })
    if human_locked:
        missing_pages = sorted(set(range(1, int(b.get("page_count", 24)) + 1)) - set(req.pages_viewed))
        if missing_pages:
            raise HTTPException(400, f"All answer-book pages must be viewed before locking; missing {missing_pages[:10]}")
        missing_questions = sorted(set(scheme) - set(req.marks))
        if missing_questions:
            raise HTTPException(400, f"All questions must be marked before locking; missing {missing_questions[:10]}")
    active_rubric = await db.rubric_versions.find_one({"rubric_id": "bst-2026", "status": "active"}, {"_id": 0})
    rubric_version_id = req.rubric_version_id or (active_rubric or {}).get("version_id", "rubric-bst-2026-v1")
    rubric = await db.rubric_versions.find_one({"version_id": rubric_version_id}, {"_id": 0})
    if not rubric:
        raise HTTPException(400, "Unknown rubric version")
    sanitized_marks = {}
    total = 0.0
    for q_no, mk in req.marks.items():
        if q_no in scheme:
            value = max(0.0, min(float(mk), scheme[q_no]["marks"]))
            sanitized_marks[q_no] = value
            total += value
    evaluation = {
        "marks": sanitized_marks,
        "total_mark": round(total, 1),
        "pages_viewed": req.pages_viewed,
        "final": req.final,
        "human_locked": human_locked,
        "rubric_version_id": rubric_version_id,
        "evaluator_id": req.evaluator_id,
        "marker_session_id": req.marker_session_id,
        "marking_seconds": req.marking_seconds,
        "evaluated_at": _now(),
    }
    await db.bundles.update_one({"bundle_id": bundle_id},
                                {"$set": {"evaluation": evaluation, "status": "evaluating" if human_locked else "ready",
                                          "manifest_id": manifest["manifest_id"],
                                          "authorized_for_upload": False}})

    risk_summary = {"cases_created": 0, "counts": {"low": 0, "medium": 0, "high": 0},
                    "highest_score": 0.0, "highest_tier": "low", "items": []}
    deviations_created = 0
    if human_locked:
        if not b.get("ai_reading"):
            await ai_read(bundle_id)
        b = await db.bundles.find_one({"bundle_id": bundle_id})
        ai_reading = b.get("ai_reading")
        risk_summary = await create_moderation_cases(db, b, evaluation, ai_reading, scheme_rows)
        await db.deviations.delete_many({"bundle_id": bundle_id, "status": "open"})
        ai_by_no = {m["q_no"]: m for m in (ai_reading or {}).get("marks", [])}
        risk_by_no = {row["q_no"]: row for row in risk_summary["items"]}
        for q_no, risk in risk_by_no.items():
            if risk["tier"] == "low":
                continue
            ai = ai_by_no.get(q_no, {})
            teacher_mark = sanitized_marks[q_no]
            ai_mark = ai.get("ai_mark")
            await db.deviations.insert_one({
                "dev_id": f"dev-{uuid.uuid4().hex[:8]}", "bundle_id": bundle_id,
                "candidate_code": b["candidate_code"], "subject": b["subject"], "q_no": q_no,
                "teacher_mark": teacher_mark, "ai_mark": ai_mark,
                "gap": abs(teacher_mark - ai_mark) if ai_mark is not None else scheme[q_no]["marks"],
                "status": "open", "justification": ai.get("justification", ""),
                "confidence": ai.get("confidence", 0.0), "confidence_label": ai.get("confidence_label", "low"),
                "review_reasons": ai.get("review_reasons", []), "trigger": "risk_router",
                "risk_score": risk["score"], "risk_tier": risk["tier"], "risk_components": risk["components"],
            })
            deviations_created += 1
        # Locking a human mark reveals the two AI reads, but never uploads/finalizes it.
        # A separate evaluator adjudication receipt is the only upload authorization.
        new_status = (
            "in_review" if risk_summary["highest_tier"] in {"medium", "high"}
            else "awaiting_adjudication"
        )
        await db.bundles.update_one({"bundle_id": bundle_id}, {"$set": {"status": new_status}})
        await append_audit_event(db, "human_evaluation_locked", "bundle", bundle_id, req.evaluator_id, {
            "total_mark": evaluation["total_mark"], "rubric_version_id": rubric_version_id,
            "moderation_cases_created": risk_summary["cases_created"], "highest_risk_tier": risk_summary["highest_tier"],
        })
    return {"ok": True, "total_mark": evaluation["total_mark"],
            "deviations_created": deviations_created,
            "moderation_cases_created": risk_summary["cases_created"],
            "risk_summary": {key: value for key, value in risk_summary.items() if key != "items"},
            "final": req.final, "human_locked": human_locked, "rubric_version_id": rubric_version_id,
            "authorized_for_upload": False}


@api.post("/evaluations/{bundle_id}/adjudicate")
async def adjudicate_evaluation(bundle_id: str, req: AdjudicationReq):
    """Let the original evaluator resolve AI collisions and authorize official marks.

    The locked human evaluation is never rewritten. Instead, this produces a separate,
    immutable receipt containing the official upload marks and a tamper-evident audit
    link. AI marks remain advisory throughout.
    """
    b = await db.bundles.find_one({"bundle_id": bundle_id})
    if not b:
        raise HTTPException(404, "Bundle not found")
    evaluation = b.get("evaluation") or {}
    if not evaluation.get("human_locked"):
        raise HTTPException(409, "Lock the human evaluation before adjudicating AI evidence")
    if req.evaluator_id != evaluation.get("evaluator_id"):
        raise HTTPException(403, "Only the evaluator who locked this decision may authorize its upload")
    if not req.authorize_upload:
        raise HTTPException(400, "This endpoint records a final authorization; authorize_upload must be true")
    existing = b.get("adjudication_receipt") or await db.adjudication_receipts.find_one(
        {"bundle_id": bundle_id}, {"_id": 0}
    )
    if existing:
        raise HTTPException(409, {
            "message": "An immutable adjudication receipt already exists for this evaluation",
            "receipt_id": existing.get("receipt_id"),
        })

    if not b.get("ai_reading"):
        await ai_read(bundle_id)
        b = await db.bundles.find_one({"bundle_id": bundle_id})
    ai_reading = b.get("ai_reading") or {}
    consensus = ai_reading.get("consensus") or {}
    consensus_rows = consensus.get("marks") or consensus.get("per_question") or []
    if not consensus_rows:
        raise HTTPException(409, "The dual-reader evidence is not available for adjudication")

    scheme = {row["q_no"]: row for row in _scheme()}
    human_marks = {q_no: float(mark) for q_no, mark in evaluation.get("marks", {}).items()}
    decisions = _normalize_adjudication_decisions(req.decisions)
    decision_by_q = {row["q_no"]: row for row in decisions}
    unknown = sorted(set(decision_by_q) - set(scheme))
    if unknown:
        raise HTTPException(400, f"Unknown question(s) in adjudication: {unknown}")

    required_rows = [
        row for row in consensus_rows
        if row.get("requires_human_decision") or row.get("status") in {"conflict", "abstain"}
    ]
    required = {row["q_no"] for row in required_rows}
    missing = sorted(required - set(decision_by_q), key=lambda value: int(value[1:]))
    if missing:
        raise HTTPException(400, {
            "message": "Every AI conflict or abstention needs an evaluator decision before upload",
            "unresolved_questions": missing,
        })

    official_marks = dict(human_marks)
    receipt_decisions = []
    consensus_by_q = {row["q_no"]: row for row in consensus_rows}
    for q_no, decision in decision_by_q.items():
        if q_no not in human_marks:
            raise HTTPException(400, f"{q_no} was not part of the locked human evaluation")
        max_mark = float(scheme[q_no]["marks"])
        official_mark = decision["official_mark"]
        if official_mark < 0 or official_mark > max_mark:
            raise HTTPException(400, f"Official mark for {q_no} must be between 0 and {max_mark:g}")
        changed = abs(official_mark - human_marks[q_no]) > 1e-9
        collision = consensus_by_q.get(q_no, {})
        reason_required = q_no in required or changed
        if reason_required and not decision["reason"]:
            raise HTTPException(400, f"A reason is required for the {q_no} adjudication")
        official_marks[q_no] = official_mark
        receipt_decisions.append({
            "q_no": q_no,
            "human_mark": human_marks[q_no],
            "checker_mark": collision.get("checker_mark"),
            "verifier_mark": collision.get("verifier_mark"),
            "collision_status": collision.get("status", "not_flagged"),
            "official_mark": official_mark,
            "changed_from_human": changed,
            "reason": decision["reason"],
        })

    authorized_at = _now()
    receipt_id = f"adj-{uuid.uuid4().hex[:12]}"
    official_total = round(sum(official_marks.values()), 1)
    receipt_core = {
        "receipt_id": receipt_id,
        "bundle_id": bundle_id,
        "evaluator_id": req.evaluator_id,
        "rubric_version_id": evaluation.get("rubric_version_id"),
        "human_evaluation_locked_at": evaluation.get("evaluated_at"),
        "human_marks_preserved": True,
        "human_marks": human_marks,
        "official_marks": official_marks,
        "official_total": official_total,
        "decisions": sorted(receipt_decisions, key=lambda row: int(row["q_no"][1:])),
        "resolved_questions": sorted(required, key=lambda value: int(value[1:])),
        "authorized_for_upload": True,
        "authorized_at": authorized_at,
        "protocol": "evaluator_adjudication_v1",
    }
    receipt_hash = osm.sha256_text(json.dumps(receipt_core, sort_keys=True, separators=(",", ":")))
    event = await append_audit_event(
        db, "official_marks_authorized", "bundle", bundle_id, req.evaluator_id, {
            "receipt_id": receipt_id,
            "receipt_hash": receipt_hash,
            "official_total": official_total,
            "resolved_questions": receipt_core["resolved_questions"],
            "human_marks_preserved": True,
        },
    )
    receipt = {
        **receipt_core,
        "receipt_hash": receipt_hash,
        "audit_event_id": event["event_id"],
        "audit_sequence": event["sequence"],
    }
    await db.adjudication_receipts.insert_one(dict(receipt))
    await db.bundles.update_one({"bundle_id": bundle_id}, {"$set": {
        "adjudication_receipt": receipt,
        "official_result": {
            "marks": official_marks,
            "total_mark": official_total,
            "rubric_version_id": evaluation.get("rubric_version_id"),
            "authorized_at": authorized_at,
            "receipt_id": receipt_id,
        },
        "authorized_for_upload": True,
        "status": "upload_authorized",
    }})
    return {"ok": True, "authorized_for_upload": True, "receipt": receipt}


@api.get("/audit/{bundle_id}")
async def audit(bundle_id: str):
    b = await db.bundles.find_one({"bundle_id": bundle_id}, {"_id": 0})
    if not b:
        raise HTTPException(404, "Bundle not found")
    devs = await db.deviations.find({"bundle_id": bundle_id}, {"_id": 0}).to_list(100)
    events = await db.audit_events.find({"entity_id": bundle_id}, {"_id": 0}).sort("sequence", 1).to_list(500)
    return {"bundle": _bundle_public(b), "deviations": devs, "events": events}


# --------------------------------------------------------------------------- #
# PDF pipeline
# --------------------------------------------------------------------------- #
def _job_public(job: dict) -> dict:
    pages = [{
        "page_no": p["page_no"],
        "thumb_url": f"data:image/jpeg;base64,{p['thumb_b64']}",
        "blur_score": p["blur_score"],
        "needs_fix": p["needs_fix"],
        "fixed": p.get("fixed", False),
        "verdict": p["verdict"],
        "reason": p.get("reason", ""),
    } for p in job["pages"]]
    return {
        "job_id": job["job_id"],
        "candidate_code": job["candidate_code"],
        "subject": job["subject"],
        "total_pages": len(job["pages"]),
        "status": job["status"],
        "pages": pages,
        "final_pdf_url": job.get("final_pdf_url"),
        # Scan operators can see that an evidence read is sealed, never its marks.
        "ai_grade": None,
        "ai_grade_status": "sealed" if job.get("ai_grade") else "not_started",
        "manifest_id": job.get("manifest_id"),
        "manifest_status": job.get("manifest_status", "not_verified"),
    }


@api.post("/pdf/upload")
async def pdf_upload(file: UploadFile = File(...),
                     candidate: str = Form(...), subject: str = Form(...)):
    data = await file.read()
    try:
        pages = pdfp.process_pdf(data)
    except Exception as e:
        raise HTTPException(400, f"Could not read PDF: {e}")
    if not pages:
        raise HTTPException(400, "PDF has no pages")

    job = {
        "job_id": f"job-{uuid.uuid4().hex[:10]}",
        "candidate_code": candidate,
        "subject": subject,
        "status": "ready",
        "pages": pages,
        "ai_grade": None,
        "created_at": _now(),
    }
    await db.jobs.insert_one(job)
    manifest = await upsert_job_manifest(db, job, _scheme())
    job.update({"manifest_id": manifest["manifest_id"], "manifest_status": manifest["status"]})
    await append_audit_event(db, "script_uploaded", "pdf_job", job["job_id"], "scan-operator", {
        "candidate_code": candidate, "page_count": len(pages), "manifest_status": manifest["status"],
    })
    return _job_public(job)


@api.get("/pdf/{job_id}")
async def get_job(job_id: str):
    job = await db.jobs.find_one({"job_id": job_id})
    if not job:
        raise HTTPException(404, "Job not found")
    return _job_public(job)


@api.get("/pdf/{job_id}/page/{page_no}/image")
async def job_page_image(job_id: str, page_no: int):
    job = await db.jobs.find_one({"job_id": job_id})
    if not job:
        raise HTTPException(404, "Job not found")
    for p in job["pages"]:
        if p["page_no"] == page_no:
            return Response(content=base64.b64decode(p["full_b64"]), media_type="image/jpeg")
    raise HTTPException(404, "Page not found")


@api.post("/pdf/{job_id}/page/{page_no}/replace")
async def replace_page(job_id: str, page_no: int, file: UploadFile = File(...),
                       reason: str = Form("Operator re-scan"), actor: str = Form("scan-operator")):
    job = await db.jobs.find_one({"job_id": job_id})
    if not job:
        raise HTTPException(404, "Job not found")
    img_bytes = await file.read()
    try:
        res = pdfp.process_single_image(img_bytes)
    except Exception as e:
        raise HTTPException(400, f"Could not read image: {e}")
    pages = job["pages"]
    found = False
    revision = None
    for p in pages:
        if p["page_no"] == page_no:
            previous_page = copy.deepcopy(p)
            p.update({
                "full_b64": res["full_b64"],
                "thumb_b64": res["thumb_b64"],
                "blur_score": res["blur_score"],
                "verdict": res["verdict"],
                "needs_fix": res["needs_fix"],
                "fixed": not res["needs_fix"],
                "reason": reason,
            })
            revision = {
                "revision_id": f"revision-{uuid.uuid4().hex[:10]}", "job_id": job_id,
                "page_no": page_no, "reason": reason, "actor": actor, "replaced_at": _now(),
                "previous_sha256": osm.page_fingerprint(previous_page), "new_sha256": osm.page_fingerprint(p),
                "previous_page": previous_page, "replacement_page": copy.deepcopy(p),
            }
            found = True
            break
    if not found:
        raise HTTPException(404, "Page not found")
    await db.page_revisions.insert_one(dict(revision))
    await db.jobs.update_one({"job_id": job_id}, {"$set": {"pages": pages}})
    job = await db.jobs.find_one({"job_id": job_id})
    manifest = await upsert_job_manifest(db, job, _scheme())
    await append_audit_event(db, "page_replaced", "pdf_job", job_id, actor, {
        "page_no": page_no, "revision_id": revision["revision_id"], "reason": reason,
        "previous_sha256": revision["previous_sha256"], "new_sha256": revision["new_sha256"],
        "manifest_status": manifest["status"],
    })
    job["manifest_id"] = manifest["manifest_id"]
    job["manifest_status"] = manifest["status"]
    return _job_public(job)


@api.post("/pdf/{job_id}/finalize")
async def finalize(job_id: str):
    job = await db.jobs.find_one({"job_id": job_id})
    if not job:
        raise HTTPException(404, "Job not found")
    if any(p["needs_fix"] and not p.get("fixed") for p in job["pages"]):
        raise HTTPException(400, "Fix all flagged pages before finalizing")
    manifest = await db.script_manifests.find_one({"job_id": job_id}, {"_id": 0})
    if not manifest:
        manifest = await upsert_job_manifest(db, job, _scheme())
    if manifest.get("status") != "verified":
        raise HTTPException(409, {
            "message": "ScriptDNA blockers must be fixed or supervisor-waived before finalizing.",
            "manifest_id": manifest["manifest_id"],
            "issues": [issue for issue in manifest["issues"] if issue["status"] == "open" and issue["blocking"]],
        })

    final_url = f"/api/v1/pdf/{job_id}/final.pdf"
    await db.jobs.update_one({"job_id": job_id},
                             {"$set": {"status": "finalized", "final_pdf_url": final_url}})

    bundle_id = f"bundle-{uuid.uuid4().hex[:8]}"
    await db.bundles.insert_one({
        "bundle_id": bundle_id,
        "candidate_code": job["candidate_code"],
        "subject": job["subject"],
        "page_count": len(job["pages"]),
        "ingested_at": _now(),
        "status": "ready",
        "synthetic_pages": False,
        "pages": job["pages"],
        "evaluation": None,
        "ai_reading": None,
        "manifest_id": manifest["manifest_id"],
    })
    await db.jobs.update_one({"job_id": job_id}, {"$set": {"bundle_id": bundle_id}})
    await db.script_manifests.update_one({"manifest_id": manifest["manifest_id"]}, {"$set": {"bundle_id": bundle_id}})
    await append_audit_event(db, "script_finalized", "bundle", bundle_id, "scan-operator", {
        "job_id": job_id, "manifest_id": manifest["manifest_id"], "page_count": len(job["pages"]),
    })
    return {"ok": True, "final_pdf_url": final_url, "bundle_id": bundle_id}


@api.get("/pdf/{job_id}/final.pdf")
async def final_pdf(job_id: str):
    job = await db.jobs.find_one({"job_id": job_id})
    if not job:
        raise HTTPException(404, "Job not found")
    pdf_bytes = pdfp.build_final_pdf(job["pages"])
    cand = job["candidate_code"].replace("|", "_")
    return Response(content=pdf_bytes, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{cand}.pdf"'})


@api.post("/pdf")
async def pdf_direct_grade(file: UploadFile = File(...)):
    data = await file.read()
    pages = pdfp.process_pdf(data)
    scheme = _scheme()
    result = await grader.grade_with_gemini(pdfp.images_for_grading(pages), scheme)
    source = "gemini" if result else "demo"
    if not result:
        result = grader.demo_grade(scheme)
    return {"source": source, "total_ai_mark": result["total_ai_mark"],
            "max_total": ms.total_marks(), "marks": result["marks"],
            "overall_confidence": result.get("overall_confidence", 0.0),
            "review_summary": result.get("review_summary", {}),
            "model": result.get("model"), "engine_version": result.get("engine_version")}


# --------------------------------------------------------------------------- #
# answer generation + evaluation (research surface)
# --------------------------------------------------------------------------- #
class GenerateReq(BaseModel):
    prompt: str
    subject: str = "Business Studies"


def _demo_generation(prompt: str, subject: str) -> dict:
    return {
        "answer": (
            f"In the context of {subject}, {prompt.strip().rstrip('?.')} can be explained "
            "as follows. The concept is grounded in the prescribed CBSE syllabus and is "
            "structured around clearly defined principles, each supported by an example. "
            "Key points are organised in a logical sequence so that the reasoning is "
            "transparent and verifiable against the reference material."
        ),
        "sources": ["CBSE Class 12 Syllabus", "NCERT Textbook", "Marking Scheme Reference"],
        "accuracy": 90, "reasoning": 86, "hallucination": 8,
        "reasoning_trace": [
            "Identified the concept being asked from the prompt.",
            "Retrieved grounded definitions from the reference corpus.",
            "Structured the answer into definition, explanation and example.",
            "Cross-checked claims against the reference to bound hallucination risk.",
        ],
    }


@api.post("/generate")
async def generate(req: GenerateReq):
    gen = None
    if grader.EMERGENT_LLM_KEY:
        try:
            from emergentintegrations.llm.chat import LlmChat, UserMessage
            chat = LlmChat(api_key=grader.EMERGENT_LLM_KEY, session_id="drishti-gen",
                           system_message="You generate grounded CBSE Class 12 answers and self-evaluate them. Output strict JSON only.").with_model("gemini", grader.GEMINI_MODEL)
            ask = (
                f"Subject: {req.subject}. Question: {req.prompt}.\n"
                "Return ONLY JSON: {\"answer\":\"...\",\"sources\":[\"..\"],"
                "\"accuracy\":0-100,\"reasoning\":0-100,\"hallucination\":0-100,"
                "\"reasoning_trace\":[\"step\"]}"
            )
            reply = await chat.send_message(UserMessage(text=ask))
            parsed = grader._parse_json(reply if isinstance(reply, str) else str(reply))
            if parsed and parsed.get("answer"):
                gen = parsed
        except Exception as e:
            logger.warning("generate failed: %s", e)
    if not gen:
        gen = _demo_generation(req.prompt, req.subject)

    record = {
        "id": f"gen-{uuid.uuid4().hex[:8]}",
        "prompt": req.prompt,
        "subject": req.subject,
        "answer": gen["answer"],
        "sources": gen.get("sources", []),
        "accuracy": int(gen.get("accuracy", 90)),
        "reasoning": int(gen.get("reasoning", 85)),
        "hallucination": int(gen.get("hallucination", 8)),
        "reasoning_trace": gen.get("reasoning_trace", []),
        "created_at": _now(),
    }
    await db.generations.insert_one(dict(record))
    return record


@api.get("/generations")
async def generations():
    items = await db.generations.find({}, {"_id": 0}).to_list(200)
    items.sort(key=lambda g: g.get("created_at", ""), reverse=True)
    return {"items": items}


@api.get("/generations/{gen_id}")
async def generation_detail(gen_id: str):
    g = await db.generations.find_one({"id": gen_id}, {"_id": 0})
    if not g:
        raise HTTPException(404, "Not found")
    return g


@api.get("/")
async def root():
    return {"service": "Drishti", "status": "ok", "database": DB_BACKEND}


app.include_router(api)
app.include_router(build_osm_router(db, _scheme, JWT_SECRET))
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def _shutdown():
    client.close()
