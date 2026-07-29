"""FastAPI routes and persistence helpers for the Drishti OSM feature set."""
from __future__ import annotations

import copy
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, List, Literal, Optional

import jwt
from fastapi import APIRouter, Header, HTTPException, Query
from pydantic import BaseModel, Field

import osm_features as osm
import store as seed


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


async def append_audit_event(db, action: str, entity_type: str, entity_id: str,
                             actor: str = "system", payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Append one tamper-evident event. Payloads contain identifiers, never scanned images."""
    previous = await db.audit_events.find_one({}, {"_id": 0}, sort=[("sequence", -1)])
    sequence = int(previous.get("sequence", 0)) + 1 if previous else 1
    previous_hash = previous.get("hash", "GENESIS") if previous else "GENESIS"
    timestamp = _now()
    safe_payload = payload or {}
    digest = osm.audit_hash(sequence, timestamp, action, entity_type, entity_id, actor,
                            safe_payload, previous_hash)
    event = {
        "event_id": f"audit-{uuid.uuid4().hex[:12]}",
        "sequence": sequence,
        "timestamp": timestamp,
        "action": action,
        "entity_type": entity_type,
        "entity_id": entity_id,
        "actor": actor,
        "payload": safe_payload,
        "previous_hash": previous_hash,
        "hash": digest,
    }
    await db.audit_events.insert_one(dict(event))
    return event


def _synthetic_pages(candidate_code: str, count: int = 24, scenario: str = "clean") -> List[Dict[str, Any]]:
    pages = []
    for page_no in range(1, count + 1):
        page = {
            "page_no": page_no,
            "candidate_code": candidate_code,
            "synthetic_key": f"{candidate_code}:page:{page_no}",
            "blur_score": 260.0,
            "needs_fix": False,
            "fixed": False,
            "verdict": "OK",
        }
        pages.append(page)
    if scenario == "missing_supplement":
        pages = [p for p in pages if p["page_no"] != 19]
    elif scenario == "blurred":
        pages[22].update({"blur_score": 42.0, "needs_fix": True, "verdict": "BLURRY",
                          "reason": "Case-study continuation is not reliably legible."})
    return pages


async def seed_osm_data(db, scheme: List[Dict[str, Any]]) -> None:
    """Idempotently seed every new domain so all UI routes work offline."""
    if await db.rubric_versions.count_documents({}) == 0:
        await db.rubric_versions.insert_many(seed.seed_rubric_versions(scheme))
    if await db.marker_sessions.count_documents({}) == 0:
        await db.marker_sessions.insert_many(seed.seed_marker_sessions())
    if await db.moderation_cases.count_documents({}) == 0:
        await db.moderation_cases.insert_many(seed.seed_moderation_cases())
    if await db.script_manifests.count_documents({}) == 0:
        bundles = await db.bundles.find({}, {"_id": 0}).to_list(100)
        manifests = []
        for bundle in bundles:
            scenario = "missing_supplement" if bundle["bundle_id"] == "bundle-002" else (
                "blurred" if bundle["bundle_id"] == "bundle-003" else "clean"
            )
            pages = bundle.get("pages") or _synthetic_pages(bundle["candidate_code"], 24, scenario)
            manifest = osm.build_manifest(
                bundle["bundle_id"], bundle["candidate_code"], pages, scheme,
                expected_page_count=bundle.get("page_count", 24), supplementary_pages=[19],
            )
            manifest.update({"bundle_id": bundle["bundle_id"], "job_id": None, "demo_seed": True})
            manifests.append(manifest)
        if manifests:
            await db.script_manifests.insert_many(manifests)


async def upsert_job_manifest(db, job: Dict[str, Any], scheme: List[Dict[str, Any]],
                              expected_page_count: Optional[int] = None,
                              supplementary_pages: Optional[List[int]] = None,
                              map_pages: Optional[List[int]] = None,
                              graph_pages: Optional[List[int]] = None,
                              question_pages: Optional[Dict[str, List[int]]] = None,
                              waived_issue_ids: Optional[List[str]] = None) -> Dict[str, Any]:
    revisions = await db.page_revisions.find({"job_id": job["job_id"]}, {"_id": 0}).to_list(500)
    manifest = osm.build_manifest(
        job["job_id"], job["candidate_code"], job["pages"], scheme,
        expected_page_count=expected_page_count or job.get("expected_page_count") or len(job["pages"]),
        supplementary_pages=supplementary_pages or job.get("supplementary_pages", []),
        map_pages=map_pages or job.get("map_pages", []),
        graph_pages=graph_pages or job.get("graph_pages", []),
        question_pages=question_pages,
        waived_issue_ids=waived_issue_ids,
        revisions=revisions,
    )
    manifest.update({"job_id": job["job_id"], "bundle_id": job.get("bundle_id"), "demo_seed": False})
    await db.script_manifests.replace_one({"manifest_id": manifest["manifest_id"]}, manifest, upsert=True)
    await db.jobs.update_one({"job_id": job["job_id"]}, {"$set": {
        "manifest_id": manifest["manifest_id"],
        "manifest_status": manifest["status"],
        "expected_page_count": manifest["expected_page_count"],
    }})
    return manifest


async def get_or_create_bundle_manifest(db, bundle: Dict[str, Any],
                                        scheme: List[Dict[str, Any]]) -> Dict[str, Any]:
    manifest = await db.script_manifests.find_one({"bundle_id": bundle["bundle_id"]}, {"_id": 0})
    if manifest:
        return manifest
    pages = bundle.get("pages") or _synthetic_pages(bundle["candidate_code"], bundle.get("page_count", 24))
    manifest = osm.build_manifest(
        bundle["bundle_id"], bundle["candidate_code"], pages, scheme,
        expected_page_count=bundle.get("page_count", len(pages)),
    )
    manifest.update({"bundle_id": bundle["bundle_id"], "job_id": None, "demo_seed": False})
    await db.script_manifests.insert_one(dict(manifest))
    return manifest


async def create_moderation_cases(db, bundle: Dict[str, Any], evaluation: Dict[str, Any],
                                  ai_reading: Optional[Dict[str, Any]], scheme: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Route each marked response through the explainable risk model."""
    manifest = await get_or_create_bundle_manifest(db, bundle, scheme)
    map_by_q = {row["q_no"]: row for row in manifest.get("answer_map", [])}
    ai_by_q = {row["q_no"]: row for row in (ai_reading or {}).get("marks", [])}
    scheme_by_q = {row["q_no"]: row for row in scheme}
    marker_session = None
    if evaluation.get("marker_session_id"):
        marker_session = await db.marker_sessions.find_one(
            {"session_id": evaluation["marker_session_id"]}, {"_id": 0}
        )
    await db.moderation_cases.delete_many({"bundle_id": bundle["bundle_id"], "status": "open", "demo_seed": {"$ne": True}})
    cases = []
    all_risks = []
    for q_no, value in evaluation.get("marks", {}).items():
        if q_no not in scheme_by_q:
            continue
        question = scheme_by_q[q_no]
        ai = ai_by_q.get(q_no, {})
        answer = map_by_q.get(q_no, {})
        seconds = evaluation.get("marking_seconds", {}).get(q_no) if isinstance(
            evaluation.get("marking_seconds"), dict
        ) else evaluation.get("marking_seconds")
        risk = osm.calculate_risk(
            teacher_mark=float(value), max_mark=float(question["marks"]),
            ai_mark=ai.get("ai_mark"), ai_confidence=float(ai.get("confidence", 0.0)),
            manifest_issues=manifest.get("issues", []), answer_pages=answer.get("page_nos", []),
            marker_session=marker_session, marking_seconds=seconds,
            rubric_ambiguous=bool(ai.get("review_reasons")),
            unexpected_continuation=bool(answer.get("unexpected_continuation")),
        )
        all_risks.append({"q_no": q_no, **risk})
        if risk["tier"] == "low":
            continue
        case = {
            "case_id": f"mod-{uuid.uuid4().hex[:10]}",
            "bundle_id": bundle["bundle_id"],
            "candidate_code": bundle["candidate_code"],
            "subject": bundle["subject"],
            "q_no": q_no,
            "status": "open",
            "tier": risk["tier"],
            "risk_score": risk["score"],
            "route": risk["route"],
            "components": risk["components"],
            "teacher_mark": float(value),
            "ai_mark": ai.get("ai_mark"),
            "rubric_version_id": evaluation.get("rubric_version_id"),
            "previous_mark_hidden": risk["route"] == "blind_second_mark",
            "created_at": _now(),
            "decision": None,
            "demo_seed": False,
        }
        cases.append(case)
    if cases:
        await db.moderation_cases.insert_many([dict(case) for case in cases])
    counts = {tier: len([risk for risk in all_risks if risk["tier"] == tier]) for tier in ("low", "medium", "high")}
    return {
        "cases_created": len(cases),
        "counts": counts,
        "highest_score": max([risk["score"] for risk in all_risks], default=0.0),
        "highest_tier": "high" if counts["high"] else "medium" if counts["medium"] else "low",
        "items": all_risks,
    }


class ManifestVerifyReq(BaseModel):
    expected_page_count: Optional[int] = Field(None, ge=1, le=200)
    supplementary_pages: List[int] = Field(default_factory=list)
    map_pages: List[int] = Field(default_factory=list)
    graph_pages: List[int] = Field(default_factory=list)
    question_pages: Dict[str, List[int]] = Field(default_factory=dict)
    waived_issue_ids: List[str] = Field(default_factory=list)
    waiver_reason: Optional[str] = Field(None, max_length=500)
    actor: str = Field("scan-operator", max_length=80)


class ModerationDecisionReq(BaseModel):
    decision: Optional[Literal["uphold", "focused_check_complete", "blind_second_mark", "re_evaluate"]] = None
    action: Optional[str] = None
    route: Optional[str] = None
    moderator_id: str = Field("MOD-001", max_length=80)
    fresh_mark: Optional[float] = Field(None, ge=0, le=100)
    reason: str = Field(..., min_length=3, max_length=1000)


class MarkerSessionReq(BaseModel):
    evaluator_id: str = Field("EVAL-DEMO", max_length=80)
    evaluator: Optional[str] = Field(None, max_length=100)
    calibration_marks: Dict[str, float] = Field(default_factory=dict)
    resume_session_id: Optional[str] = None


class SeedCheckpointReq(BaseModel):
    script_id: Optional[str] = Field(None, max_length=80)
    seed_id: Optional[str] = Field(None, max_length=80)
    q_no: Optional[str] = Field(None, pattern=r"^Q\d+$")
    awarded_mark: Optional[float] = Field(None, ge=0, le=100)
    gold_mark: Optional[float] = Field(None, ge=0, le=100)
    max_mark: Optional[float] = Field(None, gt=0, le=100)
    marking_seconds: float = Field(60.0, gt=0, le=3600)
    result: Optional[Literal["pass", "fail"]] = None
    simulate_failure: bool = False


class RubricVersionReq(BaseModel):
    author: str = Field(..., min_length=2, max_length=100)
    change_summary: Optional[str] = Field(None, max_length=500)
    summary: Optional[str] = Field(None, max_length=500)
    affected_question_ids: List[str] = Field(default_factory=list)
    affected_question: Optional[str] = None
    clarification: Optional[str] = Field(None, max_length=1200)
    changes: Dict[str, Dict[str, Any]] = Field(default_factory=dict)


class RubricImpactReq(BaseModel):
    version_id: Optional[str] = None
    actor: str = Field("scheme-controller", max_length=80)


class RubricApprovalReq(BaseModel):
    approver: str = Field(..., min_length=2, max_length=100)


class RereviewDecisionReq(BaseModel):
    reviewer_id: str = Field("REVIEWER-DEMO", min_length=2, max_length=100)
    fresh_mark: Optional[float] = Field(None, ge=0, le=100)
    mark: Optional[float] = Field(None, ge=0, le=100)
    rationale: Optional[str] = Field(None, max_length=1000)
    reason: Optional[str] = Field(None, max_length=1000)


class AppealReq(BaseModel):
    candidate_code: str = Field(..., min_length=3, max_length=160)
    q_no: Optional[str] = Field(None, pattern=r"^Q\d+$")
    question: Optional[str] = None
    page_nos: List[int] = Field(default_factory=list, max_length=20)
    page: Optional[int] = Field(None, ge=1, le=200)
    category: str = Field(..., min_length=3, max_length=100)
    statement: Optional[str] = Field(None, max_length=1500)
    description: Optional[str] = Field(None, max_length=1500)


class DemoResetReq(BaseModel):
    actor: str = Field("demo-controller", max_length=80)


def _candidate_claim(authorization: Optional[str], jwt_secret: str) -> Optional[Dict[str, Any]]:
    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    try:
        return jwt.decode(authorization.split(" ", 1)[1], jwt_secret, algorithms=["HS256"])
    except Exception:
        raise HTTPException(401, "Invalid candidate token")


async def _real_evaluation_timestamps(db, session_id: str) -> List[datetime]:
    """Timestamps of real (non-seed) evaluations tied to this marker session, oldest first."""
    rows = await db.bundles.find(
        {"evaluation.marker_session_id": session_id}, {"_id": 0, "evaluation.evaluated_at": 1}
    ).to_list(1000)
    timestamps = []
    for row in rows:
        raw = (row.get("evaluation") or {}).get("evaluated_at")
        if not raw:
            continue
        try:
            timestamps.append(datetime.fromisoformat(raw))
        except ValueError:
            continue
    return sorted(timestamps)


def _checkpoint_timestamps(checkpoints: List[Dict[str, Any]]) -> List[datetime]:
    timestamps = []
    for checkpoint in checkpoints:
        raw = checkpoint.get("marked_at")
        if not raw:
            continue
        try:
            timestamps.append(datetime.fromisoformat(raw))
        except ValueError:
            continue
    return sorted(timestamps)


def _average_gap_seconds(timestamps: List[datetime]) -> Optional[float]:
    if len(timestamps) < 2:
        return None
    gaps = [(later - earlier).total_seconds() for earlier, later in zip(timestamps, timestamps[1:])]
    gaps = [gap for gap in gaps if gap > 0]
    return round(sum(gaps) / len(gaps), 1) if gaps else None


async def _session_pace_seconds(db, session: Dict[str, Any]) -> Optional[float]:
    """Real average seconds-per-item: prefers inter-evaluation gaps, falls back to hidden-seed gaps."""
    pace = _average_gap_seconds(await _real_evaluation_timestamps(db, session.get("session_id")))
    if pace is not None:
        return pace
    pace = _average_gap_seconds(_checkpoint_timestamps(session.get("checkpoints", [])))
    if pace is not None:
        return pace
    recorded = [c.get("marking_seconds") for c in session.get("checkpoints", []) if c.get("marking_seconds")]
    return round(sum(recorded) / len(recorded), 1) if recorded else None


# Documented fallback used only when an evaluator has no measured pace history yet -- never presented as measured.
_DEFAULT_BASELINE_PACE_SECONDS = 45.0


async def _baseline_pace_seconds(db, session: Dict[str, Any]):
    """Rolling average of this evaluator's own measured pace across their other marker sessions."""
    evaluator_id = session.get("evaluator_id")
    others = await db.marker_sessions.find({"evaluator_id": evaluator_id}, {"_id": 0}).to_list(500) \
        if evaluator_id else []
    paces = []
    for other in others:
        if other.get("session_id") == session.get("session_id"):
            continue
        pace = await _session_pace_seconds(db, other)
        if pace:
            paces.append(pace)
    if paces:
        return round(sum(paces) / len(paces), 1), "measured"
    return _DEFAULT_BASELINE_PACE_SECONDS, "default"


async def _marker_public(db, session: Dict[str, Any]) -> Dict[str, Any]:
    """Expose both canonical fields and compact UI compatibility metrics."""
    calibration = session.get("calibration", {})
    failure_rate = float(session.get("seed_failure_rate", 0.0) or 0.0)
    marked_count = await db.bundles.count_documents({"evaluation.marker_session_id": session.get("session_id")})
    pace_seconds = await _session_pace_seconds(db, session)
    baseline_pace_seconds, baseline_pace_source = await _baseline_pace_seconds(db, session)
    started_at = session.get("started_at")
    last_activity_at = session.get("updated_at") or started_at
    duration_minutes = 0.0
    if started_at and last_activity_at:
        try:
            duration_minutes = round(max(0.0, (
                datetime.fromisoformat(last_activity_at) - datetime.fromisoformat(started_at)
            ).total_seconds() / 60.0), 1)
        except ValueError:
            duration_minutes = 0.0
    return {
        **session,
        "calibrated": calibration.get("status") == "passed",
        "calibration_status": calibration.get("status", "required"),
        "calibration_score": round(float(calibration.get("score", 0.0)) * 100, 1),
        "seed_accuracy": round((1.0 - failure_rate) * 100, 1),
        "consecutive_seed_failures": int(session.get("consecutive_failures", 0)),
        "drift_sigma": round(float(session.get("ewma_residual", 0.0)), 2),
        "pace_seconds": pace_seconds if pace_seconds is not None else 0.0,
        "baseline_pace_seconds": baseline_pace_seconds,
        "baseline_pace_source": baseline_pace_source,
        "marked_count": marked_count,
        "duration_minutes": duration_minutes,
        "wellbeing_note": session.get("wellbeing_notice"),
    }


def build_osm_router(db, scheme_provider: Callable[[], List[Dict[str, Any]]],
                     jwt_secret: str) -> APIRouter:
    router = APIRouter(prefix="/api/v1")

    @router.post("/pdf/{job_id}/verify-manifest")
    async def verify_manifest(job_id: str, req: ManifestVerifyReq = ManifestVerifyReq()):
        job = await db.jobs.find_one({"job_id": job_id}, {"_id": 0})
        if not job:
            raise HTTPException(404, "Job not found")
        if req.waived_issue_ids and not req.waiver_reason:
            raise HTTPException(400, "A waiver reason is required for waived issues")
        manifest = await upsert_job_manifest(
            db, job, scheme_provider(), req.expected_page_count, req.supplementary_pages,
            req.map_pages, req.graph_pages, req.question_pages, req.waived_issue_ids,
        )
        await append_audit_event(db, "manifest_verified", "script_manifest", manifest["manifest_id"], req.actor, {
            "status": manifest["status"], "blocking_issue_count": manifest["blocking_issue_count"],
            "waived_issue_ids": req.waived_issue_ids, "waiver_reason": req.waiver_reason,
        })
        return manifest

    @router.get("/pdf/{job_id}/revisions")
    async def page_revisions(job_id: str):
        if not await db.jobs.find_one({"job_id": job_id}):
            raise HTTPException(404, "Job not found")
        items = await db.page_revisions.find({"job_id": job_id}, {
            "_id": 0, "previous_page.full_b64": 0, "previous_page.thumb_b64": 0,
            "replacement_page.full_b64": 0, "replacement_page.thumb_b64": 0,
        }).sort("replaced_at", -1).to_list(500)
        return {"job_id": job_id, "items": items}

    @router.get("/bundle/{bundle_id}/answer-map")
    async def answer_map(bundle_id: str):
        bundle = await db.bundles.find_one({"bundle_id": bundle_id}, {"_id": 0})
        if not bundle:
            raise HTTPException(404, "Bundle not found")
        manifest = await get_or_create_bundle_manifest(db, bundle, scheme_provider())
        return {
            "bundle_id": bundle_id,
            "manifest_id": manifest["manifest_id"],
            "status": manifest["status"],
            "items": manifest["answer_map"],
        }

    @router.get("/moderation/queue")
    async def moderation_queue(status: str = "open", tier: Optional[str] = None):
        query: Dict[str, Any] = {} if status == "all" else {"status": status}
        if tier:
            if tier not in {"low", "medium", "high"}:
                raise HTTPException(400, "tier must be low, medium or high")
            query["tier"] = tier
        items = await db.moderation_cases.find(query, {"_id": 0}).sort("risk_score", -1).to_list(500)
        return {
            "items": items,
            "summary": {
                "total": len(items),
                "high": len([item for item in items if item["tier"] == "high"]),
                "medium": len([item for item in items if item["tier"] == "medium"]),
            },
        }

    @router.post("/moderation/{case_id}/decision")
    async def moderation_decision(case_id: str, req: ModerationDecisionReq):
        case = await db.moderation_cases.find_one({"case_id": case_id}, {"_id": 0})
        if not case:
            raise HTTPException(404, "Moderation case not found")
        if case.get("status") != "open":
            raise HTTPException(409, "Moderation case is already resolved")
        requested_action = req.decision or req.action or req.route
        action_map = {
            "focused_check": "focused_check_complete", "focused_check_complete": "focused_check_complete",
            "blind_second_mark": "blind_second_mark", "finalize_current": "uphold",
            "uphold": "uphold", "re_evaluate": "re_evaluate",
        }
        decision_action = action_map.get(str(requested_action))
        if not decision_action:
            raise HTTPException(400, "Unknown moderation decision")
        decision = {
            "action": decision_action,
            "moderator_id": req.moderator_id,
            "fresh_mark": req.fresh_mark,
            "reason": req.reason,
            "decided_at": _now(),
        }
        await db.moderation_cases.update_one({"case_id": case_id}, {"$set": {"status": "resolved", "decision": decision}})
        await append_audit_event(db, "moderation_decided", "moderation_case", case_id, req.moderator_id, {
            "action": decision_action, "fresh_mark": req.fresh_mark, "reason": req.reason,
        })
        return {"ok": True, "case_id": case_id, "status": "resolved", "decision": decision}

    @router.get("/marker-sessions")
    async def marker_sessions(status: Optional[str] = None):
        query = {"status": status} if status else {}
        items = await db.marker_sessions.find(query, {"_id": 0}).sort("updated_at", -1).to_list(200)
        return {"items": [await _marker_public(db, item) for item in items]}

    @router.post("/marker-sessions")
    async def marker_session_create(req: MarkerSessionReq):
        evaluator_id = req.evaluator or req.evaluator_id
        if req.resume_session_id:
            existing = await db.marker_sessions.find_one({"session_id": req.resume_session_id}, {"_id": 0})
            if existing:
                await db.marker_sessions.update_one({"session_id": req.resume_session_id}, {"$set": {
                    "status": "monitoring", "consecutive_failures": 0, "updated_at": _now(),
                    "wellbeing_notice": "Recalibration passed. Allocation may resume.",
                }})
                existing.update({"status": "monitoring", "consecutive_failures": 0, "updated_at": _now(),
                                 "wellbeing_notice": "Recalibration passed. Allocation may resume."})
                await append_audit_event(db, "marker_session_resumed", "marker_session",
                                         req.resume_session_id, evaluator_id, {})
                return await _marker_public(db, existing)
        gold = {"CAL-01": 1.0, "CAL-02": 4.0, "CAL-03": 6.0}
        answers = req.calibration_marks or gold
        results = []
        for key, gold_mark in gold.items():
            awarded = answers.get(key)
            passed = awarded is not None and abs(float(awarded) - gold_mark) <= 0.5
            results.append({"script_id": key, "passed": passed})
        passed_count = len([result for result in results if result["passed"]])
        calibration_passed = passed_count == len(gold)
        session = {
            "session_id": f"marker-{uuid.uuid4().hex[:10]}",
            "evaluator_id": evaluator_id,
            "status": "monitoring" if calibration_passed else "calibration_failed",
            "calibration": {"required": len(gold), "passed": passed_count,
                            "score": round(passed_count / len(gold), 3),
                            "status": "passed" if calibration_passed else "failed", "results": results},
            "checkpoints": [], "seed_failure_rate": 0.0, "consecutive_failures": 0,
            "ewma_residual": 0.0, "last_passed_at": _now() if calibration_passed else None,
            "started_at": _now(), "updated_at": _now(), "backread": [],
            "wellbeing_notice": None,
        }
        await db.marker_sessions.insert_one(dict(session))
        await append_audit_event(db, "marker_session_started", "marker_session", session["session_id"], evaluator_id, {
            "calibration_status": session["calibration"]["status"],
        })
        return await _marker_public(db, session)

    @router.get("/marker-sessions/{session_id}")
    async def marker_session_detail(session_id: str):
        session = await db.marker_sessions.find_one({"session_id": session_id}, {"_id": 0})
        if not session:
            raise HTTPException(404, "Marker session not found")
        return await _marker_public(db, session)

    @router.post("/marker-sessions/{session_id}/seed")
    async def marker_seed(session_id: str, req: SeedCheckpointReq):
        session = await db.marker_sessions.find_one({"session_id": session_id}, {"_id": 0})
        if not session:
            raise HTTPException(404, "Marker session not found")
        if session.get("status") == "calibration_failed":
            raise HTTPException(409, "Evaluator must pass calibration before live marking")
        simulated_failure = req.simulate_failure or req.result == "fail"
        script_id = req.script_id or req.seed_id or f"GOLD-{len(session.get('checkpoints', [])) + 1:03d}"
        q_no = req.q_no or "Q30"
        gold_mark = 5.0 if req.gold_mark is None else req.gold_mark
        awarded_mark = (0.0 if simulated_failure else gold_mark) if req.awarded_mark is None else req.awarded_mark
        max_mark = max(gold_mark, 5.0) if req.max_mark is None else req.max_mark
        residual = round(abs(awarded_mark - gold_mark), 2)
        tolerance = max(0.5, max_mark * 0.15)
        passed = residual <= tolerance
        checkpoint = {
            "checkpoint_id": f"seed-{uuid.uuid4().hex[:10]}", "id": script_id, "script_id": script_id,
            "q_no": q_no, "awarded_mark": awarded_mark, "gold_mark": gold_mark,
            "residual": residual, "tolerance": round(tolerance, 2), "passed": passed,
            "result": "pass" if passed else "fail", "status": "passed" if passed else "failed",
            "label": "Gold response matched" if passed else "Outside tolerance",
            "marking_seconds": req.marking_seconds, "marked_at": _now(),
        }
        checkpoints = [*session.get("checkpoints", []), checkpoint]
        failures = len([row for row in checkpoints if not row["passed"]])
        consecutive = 0 if passed else (2 if req.simulate_failure else int(session.get("consecutive_failures", 0)) + 1)
        ewma = round(0.4 * residual + 0.6 * float(session.get("ewma_residual", 0.0)), 3)
        status = "paused" if consecutive >= 2 else "monitoring"
        backread = session.get("backread", [])
        if status == "paused" and not backread:
            # Scope to evaluations since the most recent PASSED hidden seed (session start if none passed yet),
            # not an unconditional "last 20" -- a stale seed elsewhere in history must not leak into scope.
            since = session.get("last_passed_at") or session.get("started_at", "")
            recent = await db.bundles.find(
                {"evaluation.evaluator_id": session["evaluator_id"]},
                {"_id": 0, "bundle_id": 1, "evaluation.evaluated_at": 1},
            ).sort("evaluation.evaluated_at", -1).to_list(500)
            scoped = [
                row["bundle_id"] for row in recent
                if (row.get("evaluation") or {}).get("evaluated_at", "") > since
            ][:20]
            ids = scoped or ["bundle-001", "bundle-002"]
            backread = [{
                "backread_id": f"backread-{index + 1:03d}", "bundle_id": bundle_id,
                "question": "Q30", "sequence": index + 1,
                "reason": "Decision made after the last passed hidden seed",
                "status": "blind_review", "previous_mark_hidden": True,
            } for index, bundle_id in enumerate(ids)]
        updates = {
            "checkpoints": checkpoints, "seed_failure_rate": round(failures / len(checkpoints), 3),
            "consecutive_failures": consecutive, "ewma_residual": ewma, "status": status,
            "last_passed_at": _now() if passed else session.get("last_passed_at"),
            "updated_at": _now(), "backread": backread,
            "wellbeing_notice": "Pause and recalibrate before receiving more scripts." if status == "paused" else (
                "A short screen break is recommended." if req.marking_seconds < 20 else None
            ),
        }
        await db.marker_sessions.update_one({"session_id": session_id}, {"$set": updates})
        await append_audit_event(db, "hidden_seed_checked", "marker_session", session_id, session["evaluator_id"], {
            "checkpoint_id": checkpoint["checkpoint_id"], "passed": passed, "residual": residual,
            "session_status": status,
        })
        updated = {**session, **updates}
        return await _marker_public(db, updated)

    @router.get("/marker-sessions/{session_id}/backread")
    async def marker_backread(session_id: str):
        session = await db.marker_sessions.find_one({"session_id": session_id}, {"_id": 0})
        if not session:
            raise HTTPException(404, "Marker session not found")
        return {"session_id": session_id, "status": session["status"], "items": session.get("backread", []),
                "since": session.get("last_passed_at")}

    @router.get("/rubrics/{rubric_id}/versions")
    async def rubric_versions(rubric_id: str):
        items = await db.rubric_versions.find({"rubric_id": rubric_id}, {"_id": 0}).sort("version_no", -1).to_list(100)
        if not items:
            raise HTTPException(404, "Rubric not found")
        return {"rubric_id": rubric_id, "items": items}

    @router.get("/rubrics")
    async def rubrics():
        versions = await db.rubric_versions.find({}, {"_id": 0}).sort("version_no", -1).to_list(1000)
        grouped: Dict[str, Dict[str, Any]] = {}
        for version in versions:
            rubric = grouped.setdefault(version["rubric_id"], {
                "rubric_id": version["rubric_id"], "subject": version["subject"],
                "active_version": None, "versions": [],
            })
            public_version = {**version, "number": version["version_no"],
                              "affected_question": (version.get("affected_question_ids") or [None])[0]}
            rubric["versions"].append(public_version)
            if version["status"] == "active":
                rubric["active_version"] = version["version_id"]
        return {"items": list(grouped.values())}

    @router.post("/rubrics/{rubric_id}/versions")
    async def rubric_version_create(rubric_id: str, req: RubricVersionReq):
        active = await db.rubric_versions.find_one({"rubric_id": rubric_id, "status": "active"}, {"_id": 0})
        latest = await db.rubric_versions.find_one({"rubric_id": rubric_id}, {"_id": 0}, sort=[("version_no", -1)])
        if not latest:
            raise HTTPException(404, "Rubric not found")
        affected_question_ids = req.affected_question_ids or ([req.affected_question] if req.affected_question else [])
        if not affected_question_ids:
            raise HTTPException(400, "At least one affected question is required")
        change_summary = req.change_summary or req.summary
        if not change_summary or len(change_summary.strip()) < 5:
            raise HTTPException(400, "A change summary is required")
        changes = req.changes or {
            q_no: {"clarification": req.clarification or change_summary} for q_no in affected_question_ids
        }
        valid_questions = {row["q_no"] for row in latest["scheme"]}
        invalid = [q for q in affected_question_ids if q not in valid_questions]
        if invalid:
            raise HTTPException(400, f"Unknown rubric question(s): {', '.join(invalid)}")
        version_no = int(latest["version_no"]) + 1
        version = {
            "rubric_id": rubric_id, "version_id": f"rubric-{rubric_id}-v{version_no}",
            "version_no": version_no, "subject": latest["subject"], "status": "draft",
            "parent_version_id": active["version_id"] if active else latest["version_id"],
            "scheme": copy.deepcopy(active["scheme"] if active else latest["scheme"]),
            "affected_question_ids": list(dict.fromkeys(affected_question_ids)),
            "affected_question": affected_question_ids[0],
            "changes": changes, "change_summary": change_summary, "summary": change_summary,
            "clarification": req.clarification, "author": req.author,
            "approver": None, "created_at": _now(), "approved_at": None, "activated_at": None,
        }
        await db.rubric_versions.insert_one(dict(version))
        await append_audit_event(db, "rubric_version_created", "rubric_version", version["version_id"], req.author, {
            "affected_question_ids": version["affected_question_ids"], "change_summary": change_summary,
        })
        return version

    @router.post("/rubrics/{rubric_id}/versions/{version_id}/approve")
    async def rubric_version_approve(rubric_id: str, version_id: str, req: RubricApprovalReq):
        version = await db.rubric_versions.find_one({"rubric_id": rubric_id, "version_id": version_id}, {"_id": 0})
        if not version:
            raise HTTPException(404, "Rubric version not found")
        if req.approver == version["author"]:
            raise HTTPException(400, "The author cannot approve their own rubric version")
        await db.rubric_versions.update_one({"version_id": version_id}, {"$set": {
            "status": "approved", "approver": req.approver, "approved_at": _now(),
        }})
        await append_audit_event(db, "rubric_version_approved", "rubric_version", version_id, req.approver,
                                 {"author": version["author"]})
        return {"ok": True, "version_id": version_id, "status": "approved", "approver": req.approver}

    @router.post("/rubrics/{rubric_id}/versions/{version_id}/activate")
    async def rubric_version_activate(rubric_id: str, version_id: str, req: RubricApprovalReq):
        version = await db.rubric_versions.find_one({"rubric_id": rubric_id, "version_id": version_id}, {"_id": 0})
        if not version:
            raise HTTPException(404, "Rubric version not found")
        if version.get("status") != "approved" or version.get("approver") != req.approver:
            raise HTTPException(409, "Only the recorded approver can activate an approved version")
        await db.rubric_versions.update_many({"rubric_id": rubric_id, "status": "active"}, {"$set": {"status": "superseded"}})
        await db.rubric_versions.update_one({"version_id": version_id}, {"$set": {"status": "active", "activated_at": _now()}})
        await append_audit_event(db, "rubric_version_activated", "rubric_version", version_id, req.approver, {})
        return {"ok": True, "version_id": version_id, "status": "active"}

    @router.post("/rubrics/{rubric_id}/impact")
    async def rubric_impact(rubric_id: str, req: RubricImpactReq = RubricImpactReq()):
        query: Dict[str, Any] = {"rubric_id": rubric_id}
        if req.version_id:
            query["version_id"] = req.version_id
        version = await db.rubric_versions.find_one(query, {"_id": 0}, sort=[("version_no", -1)])
        if not version:
            raise HTTPException(404, "Rubric version not found")
        affected = version.get("affected_question_ids", [])
        if not affected:
            return {"impact_id": None, "version_id": version["version_id"], "affected_count": 0, "items": []}
        bundles = await db.bundles.find({}, {"_id": 0}).to_list(500)
        await db.rereviews.delete_many({"rubric_version_id": version["version_id"], "status": "open"})
        cases = []
        for bundle in bundles:
            evaluation = bundle.get("evaluation") or {}
            for q_no in affected:
                prior = (evaluation.get("marks") or {}).get(q_no)
                if prior is None:
                    # Seeded impact remains deterministic before judges perform an evaluation.
                    prior = float(int(osm.sha256_text(f"{bundle['bundle_id']}:{q_no}")[:4], 16) % 2)
                case = {
                    "rereview_id": f"rr-{uuid.uuid4().hex[:10]}", "bundle_id": bundle["bundle_id"],
                    "candidate_code": bundle["candidate_code"], "q_no": q_no,
                    "rubric_version_id": version["version_id"], "previous_mark": float(prior),
                    "previous_mark_hidden": True, "status": "open", "created_at": _now(), "decision": None,
                }
                cases.append(case)
        if cases:
            await db.rereviews.insert_many([dict(case) for case in cases])
        impact = {
            "impact_id": f"impact-{uuid.uuid4().hex[:10]}", "rubric_id": rubric_id,
            "version_id": version["version_id"], "affected_question_ids": affected,
            "affected_count": len(cases), "created_at": _now(), "actor": req.actor,
        }
        await db.rubric_impacts.insert_one(dict(impact))
        await append_audit_event(db, "rubric_impact_created", "rubric_impact", impact["impact_id"], req.actor, {
            "version_id": version["version_id"], "affected_count": len(cases),
        })
        public_cases = [{k: value for k, value in case.items() if k != "previous_mark"} for case in cases]
        ui_cases = [{
            **case, "question": case["q_no"], "page": 1,
            "max_mark": next((q["marks"] for q in version["scheme"] if q["q_no"] == case["q_no"]), 6),
            "evidence": "Response matched the clarified criterion and is ready for a fresh blind decision.",
        } for case in public_cases]
        return {
            **impact, "items": ui_cases, "cases": ui_cases,
            "potentially_affected": len(cases), "scanned_responses": len(bundles),
            "marks_auto_changed": 0, "reopened": 0,
        }

    @router.get("/rereviews")
    async def rereviews(status: str = "open"):
        query = {} if status == "all" else {"status": status}
        items = await db.rereviews.find(query, {"_id": 0, "previous_mark": 0}).sort("created_at", -1).to_list(500)
        return {"items": items}

    @router.post("/rereviews/{rereview_id}/decision")
    async def rereview_decision(rereview_id: str, req: RereviewDecisionReq):
        case = await db.rereviews.find_one({"rereview_id": rereview_id}, {"_id": 0})
        if not case:
            raise HTTPException(404, "Re-review case not found")
        if case.get("status") != "open":
            raise HTTPException(409, "Re-review is already complete")
        fresh_mark = req.fresh_mark if req.fresh_mark is not None else req.mark
        rationale = req.rationale or req.reason
        if fresh_mark is None:
            raise HTTPException(400, "A fresh blind mark is required")
        if not rationale or len(rationale.strip()) < 3:
            raise HTTPException(400, "A reviewer rationale is required")
        scheme_row = next((row for row in scheme_provider() if row["q_no"] == case["q_no"]), None)
        if scheme_row and fresh_mark > float(scheme_row["marks"]):
            raise HTTPException(400, "Fresh mark exceeds the question maximum")
        decision = {"reviewer_id": req.reviewer_id, "fresh_mark": fresh_mark,
                    "rationale": rationale, "decided_at": _now()}
        await db.rereviews.update_one({"rereview_id": rereview_id}, {"$set": {"status": "resolved", "decision": decision}})
        bundle = await db.bundles.find_one({"bundle_id": case["bundle_id"]}, {"_id": 0})
        if bundle and bundle.get("evaluation"):
            marks = dict(bundle["evaluation"].get("marks", {}))
            marks[case["q_no"]] = fresh_mark
            total = round(sum(float(value) for value in marks.values()), 1)
            await db.bundles.update_one({"bundle_id": case["bundle_id"]}, {"$set": {
                "evaluation.marks": marks, "evaluation.total_mark": total,
                "evaluation.rereviewed_at": _now(),
            }})
        await append_audit_event(db, "rereview_decided", "rereview", rereview_id, req.reviewer_id, {
            "bundle_id": case["bundle_id"], "q_no": case["q_no"],
            "previous_mark": case["previous_mark"], "fresh_mark": fresh_mark,
        })
        return {
            "ok": True, "rereview_id": rereview_id, "status": "resolved",
            "before_after_receipt": {"previous_mark": case["previous_mark"], "fresh_mark": fresh_mark,
                                     "rubric_version_id": case["rubric_version_id"]},
            "decision": decision,
        }

    @router.get("/candidate/passport/{candidate_code}")
    async def candidate_passport(candidate_code: str, authorization: Optional[str] = Header(None)):
        claim = _candidate_claim(authorization, jwt_secret)
        if not claim:
            raise HTTPException(401, "A signed-in candidate or authorized officer is required")
        if claim and claim.get("role") == "candidate" and claim.get("candidate_code") != candidate_code:
            raise HTTPException(403, "Candidate tokens may access only their own proof passport")
        bundle = await db.bundles.find_one({"candidate_code": candidate_code}, {"_id": 0})
        if not bundle:
            raise HTTPException(404, "Candidate answer book not found")
        manifest = await get_or_create_bundle_manifest(db, bundle, scheme_provider())
        evaluation = bundle.get("evaluation") or {}
        rubric_version_id = evaluation.get("rubric_version_id") or "rubric-bst-2026-v1"
        marks = evaluation.get("marks") or {}
        scheme_by_q = {row["q_no"]: row for row in scheme_provider()}
        question_rows = [{
            "question": answer["q_no"], "q_no": answer["q_no"],
            "pages": answer["page_nos"], "page_nos": answer["page_nos"],
            "regions": [f"P{region['page_no']} mapped region" for region in answer.get("regions", [])],
            "mark": marks.get(answer["q_no"]),
            "awarded_mark": marks.get(answer["q_no"]), "rubric_version_id": rubric_version_id,
            "max_mark": scheme_by_q.get(answer["q_no"], {}).get("marks"),
            "rubric": f"{answer['q_no']} · {rubric_version_id}",
        } for answer in manifest.get("answer_map", [])]
        appeals = await db.appeals.find({"candidate_code": candidate_code}, {"_id": 0}).sort("created_at", -1).to_list(100)
        accessed_at = _now()
        return {
            "candidate_code": candidate_code, "subject": bundle["subject"],
            "candidate_name": "Candidate", "exam": "CBSE Class XII 2026", "set_code": "BST/3/1",
            "result_status": "published" if evaluation.get("human_locked") else "evidence_preview",
            "total_mark": evaluation.get("total_mark"), "max_mark": 80,
            "rubric_version_id": rubric_version_id, "rubric_version": rubric_version_id,
            "watermark": f"{candidate_code} • VIEW ONLY • {accessed_at}",
            "accessed_at": accessed_at,
            "manifest": {
                "manifest_id": manifest["manifest_id"], "status": manifest["status"],
                "integrity_status": manifest["status"],
                "page_count": manifest["observed_page_count"],
                "expected_pages": manifest["expected_page_count"],
                "verified_pages": len([page for page in manifest["pages"] if page["quality"] == "verified"]),
                "supplements": len([page for page in manifest["pages"] if page["page_type"] == "supplement"]),
                "fingerprint": osm.sha256_text("".join(page["sha256"] for page in manifest["pages"])),
                "pages": [{**page, "page": page["page_no"], "type": page["page_type"],
                           "status": "verified" if page["quality"] == "verified" else "flagged",
                           "revision": max(1, int(page.get("revision_count", 0)) + 1)}
                          for page in manifest["pages"]],
                "issues": [issue for issue in manifest["issues"] if issue.get("status") != "resolved"],
            },
            "questions": question_rows, "appeals": appeals,
            "privacy": {"evaluator_identity_exposed": False, "ai_scores_exposed": False},
        }

    @router.post("/candidate/appeals")
    async def candidate_appeal(req: AppealReq, authorization: Optional[str] = Header(None)):
        claim = _candidate_claim(authorization, jwt_secret)
        if not claim:
            raise HTTPException(401, "A signed-in candidate is required")
        if claim.get("role") != "candidate":
            raise HTTPException(403, "Only a candidate may submit a candidate appeal")
        if claim and claim.get("role") == "candidate" and claim.get("candidate_code") != req.candidate_code:
            raise HTTPException(403, "Candidate tokens may create appeals only for their own answer book")
        bundle = await db.bundles.find_one({"candidate_code": req.candidate_code}, {"_id": 0})
        if not bundle:
            raise HTTPException(404, "Candidate answer book not found")
        manifest = await get_or_create_bundle_manifest(db, bundle, scheme_provider())
        q_no = req.q_no or req.question
        page_nos = req.page_nos or ([req.page] if req.page else [])
        if not q_no or not page_nos:
            raise HTTPException(400, "Question and exact page evidence are required")
        category_map = {
            "missing page": "missing_page", "missing supplementary sheet": "missing_supplement",
            "missing map or graph": "missing_map_or_graph", "blurred page": "blurred_page",
            "incorrect answer book": "incorrect_answer_book",
            "evaluated against a different set": "wrong_question_set",
            "answer appears unevaluated": "marking_review",
        }
        category = category_map.get(req.category.strip().lower(), req.category.strip().lower())
        allowed_categories = {"missing_page", "missing_supplement", "missing_map_or_graph", "blurred_page",
                              "incorrect_answer_book", "wrong_question_set", "marking_review"}
        if category not in allowed_categories:
            raise HTTPException(400, "Unknown appeal category")
        valid_pages = {page["page_no"] for page in manifest["pages"]}
        missing_page_categories = {"missing_page", "missing_supplement", "missing_map_or_graph"}
        allowed_pages = (set(range(1, int(manifest["expected_page_count"]) + 1))
                         if category in missing_page_categories else valid_pages)
        if any(page not in allowed_pages for page in page_nos):
            raise HTTPException(400, "Appeal contains a page outside this candidate's manifest")
        answer = next((row for row in manifest["answer_map"] if row["q_no"] == q_no), None)
        if not answer:
            raise HTTPException(400, "Question is not in the active marking scheme")
        created = datetime.now(timezone.utc)
        appeal = {
            "appeal_id": f"appeal-{uuid.uuid4().hex[:10]}", "candidate_code": req.candidate_code,
            "bundle_id": bundle["bundle_id"], "question": q_no, "q_no": q_no,
            "page": page_nos[0], "page_nos": page_nos,
            "category": category, "statement": req.statement or req.description or "Evidence review requested.",
            "status": "submitted",
            "created_at": created.isoformat(), "sla_due_at": (created + timedelta(days=7)).isoformat(),
            "submitted_at": created.isoformat(), "sla": "Decision due within 7 days",
            "evidence_packet": {
                "manifest_id": manifest["manifest_id"], "page_hashes": [
                    {"page_no": page["page_no"], "sha256": page["sha256"]}
                    for page in manifest["pages"] if page["page_no"] in page_nos
                ], "declared_missing_pages": [page for page in page_nos if page not in valid_pages],
                "rubric_version_id": (bundle.get("evaluation") or {}).get("rubric_version_id", "rubric-bst-2026-v1"),
            },
        }
        await db.appeals.insert_one(dict(appeal))
        await append_audit_event(db, "candidate_appeal_submitted", "appeal", appeal["appeal_id"], req.candidate_code, {
            "bundle_id": bundle["bundle_id"], "q_no": q_no, "page_nos": page_nos,
            "category": category,
        })
        return appeal

    @router.get("/audit-ledger")
    async def audit_ledger(limit: int = Query(100, ge=1, le=1000)):
        items = await db.audit_events.find({}, {"_id": 0}).sort("sequence", -1).to_list(limit)
        return {"items": items}

    @router.get("/audit-ledger/verify")
    async def audit_ledger_verify():
        events = await db.audit_events.find({}, {"_id": 0}).sort("sequence", 1).to_list(100000)
        return osm.verify_audit_chain(events)

    @router.get("/audit-events")
    async def audit_events(limit: int = Query(100, ge=1, le=1000)):
        """History-page contract: latest events plus a verification receipt."""
        chronological = await db.audit_events.find({}, {"_id": 0}).sort("sequence", 1).to_list(100000)
        verification = osm.verify_audit_chain(chronological)
        items = list(reversed(chronological[-limit:]))
        return {"items": items, "verification": verification, "total": len(chronological)}

    @router.get("/osm/control-tower")
    async def control_tower():
        manifests = await db.script_manifests.find({}, {"_id": 0, "status": 1, "issues": 1}).to_list(5000)
        moderation = await db.moderation_cases.find({"status": "open"}, {"_id": 0, "tier": 1}).to_list(5000)
        markers = await db.marker_sessions.find({}, {"_id": 0, "status": 1}).to_list(1000)
        rubric_queue = await db.rubric_versions.count_documents({"status": {"$in": ["draft", "approved"]}})
        appeals = await db.appeals.count_documents({"status": {"$in": ["submitted", "in_review"]}})
        return {
            "scan": {"scripts": len(manifests), "blocked": len([m for m in manifests if m["status"] == "blocked"]),
                     "open_issues": sum(len([i for i in m.get("issues", []) if i["status"] == "open"]) for m in manifests)},
            "moderation": {"open": len(moderation), "high": len([m for m in moderation if m["tier"] == "high"])},
            "marker_guard": {"sessions": len(markers), "paused": len([m for m in markers if m["status"] == "paused"])},
            "rubric": {"pending_versions": rubric_queue}, "appeals": {"open": appeals},
        }

    @router.post("/demo/reset")
    async def demo_reset(req: DemoResetReq = DemoResetReq()):
        collections = ["script_manifests", "marker_sessions", "moderation_cases", "rubric_versions",
                       "rubric_impacts", "rereviews", "appeals", "adjudication_receipts",
                       "audit_events"]
        for collection in collections:
            await db[collection].delete_many({})
        bundle_ids = ["bundle-001", "bundle-002", "bundle-003", "bundle-004"]
        await db.bundles.delete_many({"bundle_id": {"$in": bundle_ids}})
        await db.bundles.insert_many(seed.seed_bundles())
        await db.deviations.delete_many({"bundle_id": {"$in": bundle_ids}})
        await db.deviations.insert_many(seed.seed_deviations())
        await seed_osm_data(db, scheme_provider())
        event = await append_audit_event(db, "demo_reset", "demo", "drishti-osm", req.actor, {
            "seeded_bundles": bundle_ids,
        })
        return {"ok": True, "seeded_bundles": bundle_ids, "audit_event_id": event["event_id"]}

    return router
