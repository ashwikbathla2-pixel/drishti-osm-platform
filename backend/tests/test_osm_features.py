"""Unit coverage for deterministic OSM integrity helpers (no DB/model key)."""
import base64
import copy
import unittest

import osm_features as osm


SCHEME = [
    {"q_no": "Q1", "marks": 1, "answer": "b"},
    {"q_no": "Q2", "marks": 5, "key_points": ["Planning provides direction"]},
]


class ScriptDNATests(unittest.TestCase):
    def test_detects_duplicate_missing_blur_and_wrong_candidate(self):
        duplicate = base64.b64encode(b"same-scanned-content").decode()
        pages = [
            {"page_no": 1, "full_b64": duplicate, "candidate_code": "CAND-1",
             "verdict": "OK", "needs_fix": False},
            {"page_no": 2, "full_b64": duplicate, "candidate_code": "CAND-OTHER",
             "verdict": "BLURRY", "needs_fix": True, "reason": "Unreadable"},
        ]
        manifest = osm.build_manifest("job-1", "CAND-1", pages, SCHEME, expected_page_count=3)
        issue_types = {issue["type"] for issue in manifest["issues"]}
        self.assertTrue({"duplicate_page", "missing_page", "blurred_page", "wrong_candidate"} <= issue_types)
        self.assertEqual(manifest["status"], "blocked")
        self.assertGreaterEqual(manifest["blocking_issue_count"], 4)

    def test_issue_waiver_is_explicit_and_unblocks_only_that_issue(self):
        pages = [{"page_no": 1, "synthetic_key": "a", "verdict": "OK", "needs_fix": False}]
        first = osm.build_manifest("job-2", "CAND-2", pages, SCHEME, expected_page_count=2)
        missing = next(issue for issue in first["issues"] if issue["type"] == "missing_page")
        second = osm.build_manifest("job-2", "CAND-2", pages, SCHEME, expected_page_count=2,
                                    waived_issue_ids=[missing["issue_id"]])
        self.assertEqual(second["status"], "verified")
        self.assertEqual(second["issues"][0]["status"], "waived")


class EvidenceAndRiskTests(unittest.TestCase):
    def test_ai_abstention_is_explicit_and_has_no_fake_citation(self):
        answer_map = osm.build_answer_map(3, SCHEME)
        reading = {"marks": [{"q_no": "Q1", "ai_mark": None, "confidence": 0.0,
                              "review_reasons": ["Illegible"]}]}
        result = osm.enrich_ai_reading(reading, SCHEME, answer_map)
        mark = result["marks"][0]
        self.assertEqual(mark["reading_status"], "unable_to_read")
        self.assertIsNotNone(mark["abstention_reason"])
        self.assertEqual(mark["evidence_citations"], [])

    def test_scored_ai_mark_cites_page_region_and_rubric(self):
        answer_map = osm.build_answer_map(3, SCHEME)
        reading = {"marks": [{"q_no": "Q2", "ai_mark": 4, "confidence": 0.9,
                              "transcription": "Planning provides direction", "pages": []}]}
        mark = osm.enrich_ai_reading(reading, SCHEME, answer_map)["marks"][0]
        self.assertEqual(mark["reading_status"], "scored")
        self.assertTrue(mark["evidence_citations"])
        self.assertEqual(mark["evidence_citations"][0]["rubric_criterion"],
                         "Planning provides direction")

    def test_risk_router_explains_high_risk_without_auto_decision(self):
        risk = osm.calculate_risk(
            teacher_mark=5, max_mark=5, ai_mark=None, ai_confidence=0,
            manifest_issues=[{"status": "open", "page_no": 2, "severity": "high"}],
            answer_pages=[2], marker_session={"seed_failure_rate": 1.0},
            marking_seconds=10, rubric_ambiguous=True, unexpected_continuation=True,
        )
        self.assertEqual(risk["tier"], "high")
        self.assertEqual(risk["route"], "blind_second_mark")
        self.assertGreaterEqual(len(risk["components"]), 6)


class AuditLedgerTests(unittest.TestCase):
    def _events(self):
        events = []
        previous = "GENESIS"
        for sequence, action in enumerate(("uploaded", "evaluated"), start=1):
            timestamp = f"2026-07-21T10:00:0{sequence}+00:00"
            payload = {"step": sequence}
            digest = osm.audit_hash(sequence, timestamp, action, "bundle", "bundle-1",
                                    "tester", payload, previous)
            events.append({
                "event_id": f"event-{sequence}", "sequence": sequence, "timestamp": timestamp,
                "action": action, "entity_type": "bundle", "entity_id": "bundle-1",
                "actor": "tester", "payload": payload, "previous_hash": previous, "hash": digest,
            })
            previous = digest
        return events

    def test_valid_chain_and_tamper_detection(self):
        events = self._events()
        self.assertTrue(osm.verify_audit_chain(events)["valid"])
        tampered = copy.deepcopy(events)
        tampered[0]["payload"]["step"] = 99
        result = osm.verify_audit_chain(tampered)
        self.assertFalse(result["valid"])
        self.assertEqual(result["broken_at"], "event-1")


if __name__ == "__main__":
    unittest.main()
