"""Seed demo data + simple stats helpers. Persisted in MongoDB (idempotent seed)."""
from datetime import datetime, timezone, timedelta

SUBJECTS = [
    "Business Studies", "Accountancy", "Economics", "Political Science", "History",
]

# Lighter "answer generation + evaluation" research surface seed
DRI_HISTORY = [
    {
        "id": "gen-001",
        "prompt": "Explain the importance of the planning function of management.",
        "subject": "Business Studies",
        "accuracy": 94, "reasoning": 91, "hallucination": 6,
        "created_at": "2026-06-02T10:15:00Z",
    },
    {
        "id": "gen-002",
        "prompt": "Distinguish between capital market and money market.",
        "subject": "Business Studies",
        "accuracy": 88, "reasoning": 84, "hallucination": 11,
        "created_at": "2026-06-03T14:40:00Z",
    },
    {
        "id": "gen-003",
        "prompt": "Describe the protective functions of SEBI.",
        "subject": "Business Studies",
        "accuracy": 90, "reasoning": 87, "hallucination": 9,
        "created_at": "2026-06-04T09:05:00Z",
    },
]


def _iso(dt):
    return dt.astimezone(timezone.utc).isoformat()


def seed_bundles():
    now = datetime.now(timezone.utc)
    base = [
        ("CBSE2026|CAND-0001|BusinessStudies", "Business Studies", "ready"),
        ("CBSE2026|CAND-0002|BusinessStudies", "Business Studies", "ready"),
        ("CBSE2026|CAND-0003|BusinessStudies", "Business Studies", "in_review"),
        ("DL12-BST-09482", "Business Studies", "finalized"),
    ]
    bundles = []
    for i, (code, subject, status) in enumerate(base):
        evaluation = None
        if code == "DL12-BST-09482":
            evaluation = {
                "marks": {"Q1": 1, "Q6": 1, "Q12": 1, "Q18": 1, "Q23": 1, "Q28": 3,
                          "Q30": 5, "Q31": 5, "Q32": 5, "Q33": 6, "Q34": 6},
                "total_mark": 61.0, "pages_viewed": list(range(1, 25)),
                "final": True, "human_locked": True,
                "rubric_version_id": "rubric-bst-2026-v1", "evaluator_id": "EVAL-SEALED",
                "evaluated_at": _iso(now - timedelta(hours=5)),
            }
        bundles.append({
            "bundle_id": f"bundle-{i+1:03d}",
            "candidate_code": code,
            "subject": subject,
            "page_count": 24,
            "ingested_at": _iso(now - timedelta(days=2 - i, hours=i)),
            "status": status,
            "synthetic_pages": True,
            "evaluation": evaluation,
            "ai_reading": None,
        })
    return bundles


def seed_deviations():
    return [
        {
            "dev_id": "dev-001", "bundle_id": "bundle-003",
            "candidate_code": "CBSE2026|CAND-0003|BusinessStudies",
            "subject": "Business Studies", "q_no": "Q30",
            "teacher_mark": 5, "ai_mark": 2, "gap": 3, "status": "open",
            "justification": "Only 2 of the 5 organising steps were clearly legible; departmentalisation and coordination steps were missing from the script.",
        },
        {
            "dev_id": "dev-002", "bundle_id": "bundle-003",
            "candidate_code": "CBSE2026|CAND-0003|BusinessStudies",
            "subject": "Business Studies", "q_no": "Q33",
            "teacher_mark": 6, "ai_mark": None, "gap": 6, "status": "open",
            "justification": "The case-study answer page was illegible — no marks were awarded rather than guessing.",
        },
    ]


def seed_devices():
    now = datetime.now(timezone.utc)
    return [
        {"device_id": "scan-01", "name": "Scanner Station 01", "type": "scanner",
         "status": "online", "last_heartbeat": _iso(now)},
        {"device_id": "scan-02", "name": "Scanner Station 02", "type": "scanner",
         "status": "online", "last_heartbeat": _iso(now - timedelta(minutes=3))},
        {"device_id": "eval-01", "name": "Evaluator Terminal 01", "type": "terminal",
         "status": "idle", "last_heartbeat": _iso(now - timedelta(minutes=12))},
    ]


def seed_rubric_versions(scheme):
    """Versioned Business Studies rubric used by the offline OSM demo."""
    now = datetime.now(timezone.utc)
    return [
        {
            "rubric_id": "bst-2026",
            "version_id": "rubric-bst-2026-v1",
            "version_no": 1,
            "subject": "Business Studies",
            "status": "active",
            "parent_version_id": None,
            "scheme": scheme,
            "affected_question_ids": [],
            "changes": {},
            "change_summary": "Board-issued baseline marking scheme.",
            "author": "CBSE Scheme Cell",
            "approver": "Chief Examiner",
            "created_at": _iso(now - timedelta(days=12)),
            "approved_at": _iso(now - timedelta(days=11, hours=20)),
            "activated_at": _iso(now - timedelta(days=11, hours=18)),
        },
        {
            "rubric_id": "bst-2026",
            "version_id": "rubric-bst-2026-v2",
            "version_no": 2,
            "subject": "Business Studies",
            "status": "draft",
            "parent_version_id": "rubric-bst-2026-v1",
            "scheme": scheme,
            "affected_question_ids": ["Q19"],
            "changes": {
                "Q19": {
                    "clarification": "Accept 'coordination integrates group efforts' as equivalent wording.",
                    "reason": "Valid NCERT-equivalent expression approved by the chief examiner.",
                }
            },
            "change_summary": "Accept an equivalent NCERT expression for Q19.",
            "author": "Subject Expert 04",
            "approver": None,
            "created_at": _iso(now - timedelta(hours=2)),
            "approved_at": None,
            "activated_at": None,
        },
    ]


def seed_marker_sessions():
    now = datetime.now(timezone.utc)
    return [{
        "session_id": "marker-session-demo",
        "evaluator_id": "EVAL-042",
        "status": "monitoring",
        "calibration": {
            "required": 3,
            "passed": 3,
            "score": 1.0,
            "status": "passed",
        },
        "checkpoints": [
            {"checkpoint_id": "seed-demo-1", "script_id": "GOLD-001", "q_no": "Q30", "awarded_mark": 5, "gold_mark": 5, "residual": 0, "passed": True, "marked_at": _iso(now - timedelta(minutes=48))},
            {"checkpoint_id": "seed-demo-2", "script_id": "GOLD-002", "q_no": "Q33", "awarded_mark": 5, "gold_mark": 6, "residual": 1, "passed": True, "marked_at": _iso(now - timedelta(minutes=29))},
            {"checkpoint_id": "seed-demo-3", "script_id": "GOLD-003", "q_no": "Q34", "awarded_mark": 3, "gold_mark": 6, "residual": 3, "passed": False, "marked_at": _iso(now - timedelta(minutes=8))},
        ],
        "seed_failure_rate": round(1 / 3, 3),
        "consecutive_failures": 1,
        "ewma_residual": 1.58,
        "last_passed_at": _iso(now - timedelta(minutes=29)),
        "started_at": _iso(now - timedelta(hours=1, minutes=12)),
        "updated_at": _iso(now - timedelta(minutes=8)),
        "backread": [],
        "wellbeing_notice": "A short screen break is recommended after the current response.",
    }]


def seed_moderation_cases():
    now = datetime.now(timezone.utc)
    return [{
        "case_id": "mod-demo-001",
        "bundle_id": "bundle-003",
        "candidate_code": "CBSE2026|CAND-0003|BusinessStudies",
        "subject": "Business Studies",
        "q_no": "Q33",
        "status": "open",
        "tier": "high",
        "risk_score": 78.0,
        "route": "blind_second_mark",
        "components": [
            {"code": "scan_uncertainty", "label": "Scan uncertainty", "score": 20.0, "explanation": "The answer page is not reliably legible."},
            {"code": "ai_abstention", "label": "AI abstention", "score": 24.0, "explanation": "The evidence reader abstained instead of guessing."},
            {"code": "ai_uncertainty", "label": "Evidence uncertainty", "score": 15.0, "explanation": "Evidence confidence is 0%."},
            {"code": "marker_drift", "label": "Evaluator drift", "score": 15.0, "explanation": "Recent hidden-seed residuals are elevated."},
            {"code": "extreme_mark", "label": "Boundary mark", "score": 4.0, "explanation": "A full mark receives a boundary check."},
        ],
        "teacher_mark": 6.0,
        "ai_mark": None,
        "rubric_version_id": "rubric-bst-2026-v1",
        "previous_mark_hidden": True,
        "created_at": _iso(now - timedelta(minutes=6)),
        "decision": None,
    }]


def compute_stats(generations, deviations, bundles):
    gens = generations or DRI_HISTORY
    n = len(gens)
    avg_acc = round(sum(g["accuracy"] for g in gens) / n, 1) if n else 0
    avg_hall = round(sum(g["hallucination"] for g in gens) / n, 1) if n else 0
    open_dev = len([d for d in deviations if d.get("status") == "open"])
    return {
        "generations": n,
        "avg_accuracy": avg_acc,
        "avg_hallucination": avg_hall,
        "open_deviations": open_dev,
        "booklets_in_queue": len([b for b in bundles if b.get("status") in ("ready", "in_review")]),
        "grounding_ratio": 0.92,
        "verification_latency_ms": 740,
    }
