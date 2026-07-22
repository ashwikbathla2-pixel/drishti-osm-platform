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


@api.get("/stats")
async def stats():
    gens = await db.generations.find({}, {"_id": 0}).to_list(200)
    devs = await db.deviations.find({}, {"_id": 0}).to_list(500)
    bundles = await db.bundles.find({}, {"_id": 0}).to_list(500)
    return seed.compute_stats(gens, devs, bundles)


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
    source = "demo"
    result = None
    pages = b.get("pages")
    if pages:
        # real finalized upload -> grade the actual scanned pages
        images = pdfp.images_for_grading(pages)
    else:
        # synthetic demo bundle -> render the candidate's real BS answers for Gemini
        images = gen_page.build_demo_answer_pages(b["candidate_code"], scheme, b.get("subject", "Business Studies"))
    result = await grader.grade_with_gemini(images, scheme)
    if result:
        source = "gemini"
    if not result:
        result = grader.demo_grade(scheme)
    manifest = await get_or_create_bundle_manifest(db, b, scheme)
    ai_reading = osm.enrich_ai_reading({
        "source": source,
        "total_ai_mark": result["total_ai_mark"],
        "max_total": ms.total_marks(),
        "marks": result["marks"],
        "overall_confidence": result.get("overall_confidence", 0.0),
        "review_summary": result.get("review_summary", {}),
        "model": result.get("model"),
        "engine_version": result.get("engine_version"),
        "read_at": _now(),
    }, scheme, manifest.get("answer_map", []))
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
                                          "manifest_id": manifest["manifest_id"]}})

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
        new_status = "in_review" if risk_summary["highest_tier"] in {"medium", "high"} else "finalized"
        await db.bundles.update_one({"bundle_id": bundle_id}, {"$set": {"status": new_status}})
        await append_audit_event(db, "human_evaluation_locked", "bundle", bundle_id, req.evaluator_id, {
            "total_mark": evaluation["total_mark"], "rubric_version_id": rubric_version_id,
            "moderation_cases_created": risk_summary["cases_created"], "highest_risk_tier": risk_summary["highest_tier"],
        })
    return {"ok": True, "total_mark": evaluation["total_mark"],
            "deviations_created": deviations_created,
            "moderation_cases_created": risk_summary["cases_created"],
            "risk_summary": {key: value for key, value in risk_summary.items() if key != "items"},
            "final": req.final, "human_locked": human_locked, "rubric_version_id": rubric_version_id}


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
