"""End-to-end API checks against the built-in offline database."""
import unittest

from fastapi.testclient import TestClient

import server


class OfflineOSMApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client_context = TestClient(server.app)
        cls.client = cls.client_context.__enter__()

    @classmethod
    def tearDownClass(cls):
        cls.client_context.__exit__(None, None, None)

    def setUp(self):
        response = self.client.post("/api/v1/demo/reset", json={})
        self.assertEqual(response.status_code, 200, response.text)

    def test_human_first_evaluation_and_mutation_lock(self):
        sealed = self.client.post("/api/v1/ai-read/bundle-001")
        self.assertEqual(sealed.status_code, 200)
        self.assertFalse(sealed.json()["revealed"])
        self.assertNotIn("marks", sealed.json())

        scheme = self.client.get("/api/v1/scheme").json()["scheme"]
        marks = {question["q_no"]: 0 for question in scheme}
        payload = {
            "marks": marks, "pages_viewed": list(range(1, 25)), "final": True,
            "human_locked": True, "rubric_version_id": "rubric-bst-2026-v1",
            "evaluator_id": "EVAL-TEST", "marking_seconds": {q: 45 for q in marks},
        }
        evaluated = self.client.post("/api/v1/evaluate/bundle-001", json=payload)
        self.assertEqual(evaluated.status_code, 200, evaluated.text)
        self.assertTrue(evaluated.json()["human_locked"])
        self.assertIn("risk_summary", evaluated.json())

        revealed = self.client.post("/api/v1/ai-read/bundle-001")
        self.assertEqual(revealed.status_code, 200, revealed.text)
        self.assertTrue(revealed.json()["revealed"])
        self.assertEqual(len(revealed.json()["marks"]), len(scheme))
        scored = next(mark for mark in revealed.json()["marks"] if mark["reading_status"] == "scored")
        self.assertTrue(scored["evidence_citations"])

        mutation = self.client.post("/api/v1/evaluate/bundle-001", json=payload)
        self.assertEqual(mutation.status_code, 409)

    def test_dual_read_requires_evaluator_adjudication_before_upload(self):
        scheme = self.client.get("/api/v1/scheme").json()["scheme"]
        human_marks = {question["q_no"]: 0 for question in scheme}
        lock = self.client.post("/api/v1/evaluate/bundle-001", json={
            "marks": human_marks,
            "pages_viewed": list(range(1, 25)),
            "final": True,
            "human_locked": True,
            "rubric_version_id": "rubric-bst-2026-v1",
            "evaluator_id": "EVAL-DUAL",
        })
        self.assertEqual(lock.status_code, 200, lock.text)
        self.assertFalse(lock.json()["authorized_for_upload"])

        read = self.client.post("/api/v1/ai-read/bundle-001")
        self.assertEqual(read.status_code, 200, read.text)
        evidence = read.json()
        self.assertEqual(evidence["protocol"], "independent_dual_read_v1")
        self.assertEqual(evidence["checker"]["role"], "checker")
        self.assertEqual(evidence["verifier"]["role"], "verifier")
        self.assertTrue(evidence["checker"]["independent"])
        self.assertTrue(evidence["verifier"]["independent"])
        self.assertEqual(len(evidence["marks"]), len(scheme))  # backward-compatible alias
        self.assertEqual(len(evidence["consensus"]["marks"]), len(scheme))
        self.assertFalse(evidence["consensus"]["auto_upload"])
        required = evidence["consensus"]["unresolved_questions"]
        self.assertTrue(required)

        incomplete = self.client.post("/api/v1/evaluations/bundle-001/adjudicate", json={
            "evaluator_id": "EVAL-DUAL",
            "decisions": [],
            "authorize_upload": True,
        })
        self.assertEqual(incomplete.status_code, 400, incomplete.text)

        no_reasons = self.client.post("/api/v1/evaluations/bundle-001/adjudicate", json={
            "evaluator_id": "EVAL-DUAL",
            "decisions": [
                {"q_no": q_no, "official_mark": 0, "reason": ""} for q_no in required
            ],
            "authorize_upload": True,
        })
        self.assertEqual(no_reasons.status_code, 400, no_reasons.text)

        authorized = self.client.post("/api/v1/evaluations/bundle-001/adjudicate", json={
            "evaluator_id": "EVAL-DUAL",
            "decisions": [
                {
                    "q_no": q_no,
                    "official_mark": 0,
                    "reason": "Evaluator inspected the original script and retained the locked mark.",
                }
                for q_no in required
            ],
            "authorize_upload": True,
        })
        self.assertEqual(authorized.status_code, 200, authorized.text)
        receipt = authorized.json()["receipt"]
        self.assertTrue(receipt["human_marks_preserved"])
        self.assertEqual(receipt["human_marks"], human_marks)
        self.assertEqual(receipt["official_marks"], human_marks)
        self.assertTrue(receipt["receipt_hash"])
        self.assertTrue(receipt["audit_event_id"])

        bundle = self.client.get("/api/v1/bundle/bundle-001").json()
        self.assertEqual(bundle["evaluation"]["marks"], human_marks)
        self.assertTrue(bundle["authorized_for_upload"])
        self.assertEqual(bundle["official_result"]["marks"], human_marks)
        audit = self.client.get("/api/v1/audit-events").json()
        self.assertTrue(audit["verification"]["valid"])
        self.assertTrue(any(
            event["action"] == "official_marks_authorized" and event["entity_id"] == "bundle-001"
            for event in audit["items"]
        ))

        duplicate = self.client.post("/api/v1/evaluations/bundle-001/adjudicate", json={
            "evaluator_id": "EVAL-DUAL",
            "decisions": [],
            "authorize_upload": True,
        })
        self.assertEqual(duplicate.status_code, 409)

    def test_candidate_token_is_scoped_to_one_passport(self):
        candidate = "CBSE2026|CAND-0001|BusinessStudies"
        login = self.client.post("/api/v1/auth/login", json={"role": "candidate", "candidate_code": candidate})
        self.assertEqual(login.status_code, 200, login.text)
        headers = {"Authorization": f"Bearer {login.json()['token']}"}
        own = self.client.get(f"/api/v1/candidate/passport/{candidate}", headers=headers)
        self.assertEqual(own.status_code, 200, own.text)
        self.assertFalse(own.json()["privacy"]["ai_scores_exposed"])
        other = self.client.get(
            "/api/v1/candidate/passport/CBSE2026|CAND-0002|BusinessStudies", headers=headers
        )
        self.assertEqual(other.status_code, 403)
        unauthenticated = self.client.get(f"/api/v1/candidate/passport/{candidate}")
        self.assertEqual(unauthenticated.status_code, 401)

    def test_missing_supplement_appeal_carries_manifest_evidence(self):
        candidate = "CBSE2026|CAND-0002|BusinessStudies"
        login = self.client.post("/api/v1/auth/login", json={"role": "candidate", "candidate_code": candidate})
        headers = {"Authorization": f"Bearer {login.json()['token']}"}
        appeal = self.client.post("/api/v1/candidate/appeals", headers=headers, json={
            "candidate_code": candidate, "q_no": "Q27", "page_nos": [19],
            "category": "missing_supplement", "statement": "Supplement page 19 is absent from my copy.",
        })
        self.assertEqual(appeal.status_code, 200, appeal.text)
        self.assertEqual(appeal.json()["evidence_packet"]["declared_missing_pages"], [19])

    def test_marker_guard_pauses_and_targets_backread_after_two_failures(self):
        created = self.client.post("/api/v1/marker-sessions", json={"evaluator_id": "EVAL-TEST"})
        self.assertEqual(created.status_code, 200, created.text)
        session_id = created.json()["session_id"]
        for index in range(2):
            response = self.client.post(f"/api/v1/marker-sessions/{session_id}/seed", json={
                "script_id": f"GOLD-X{index}", "q_no": "Q30", "awarded_mark": 0,
                "gold_mark": 5, "max_mark": 5, "marking_seconds": 12,
            })
            self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["status"], "paused")
        backread = self.client.get(f"/api/v1/marker-sessions/{session_id}/backread")
        self.assertTrue(backread.json()["items"])
        self.assertTrue(all(row["previous_mark_hidden"] for row in backread.json()["items"]))

    def test_rubric_impact_hides_prior_mark_until_human_rereview(self):
        impact = self.client.post("/api/v1/rubrics/bst-2026/impact", json={
            "version_id": "rubric-bst-2026-v2", "actor": "SCHEME-TEST",
        })
        self.assertEqual(impact.status_code, 200, impact.text)
        self.assertGreater(impact.json()["affected_count"], 0)
        case = impact.json()["items"][0]
        self.assertNotIn("previous_mark", case)
        decision = self.client.post(f"/api/v1/rereviews/{case['rereview_id']}/decision", json={
            "reviewer_id": "REVIEWER-2", "fresh_mark": 1, "rationale": "Equivalent wording is valid.",
        })
        self.assertEqual(decision.status_code, 200, decision.text)
        self.assertIn("previous_mark", decision.json()["before_after_receipt"])

    def test_audit_events_include_valid_chain_receipt(self):
        response = self.client.get("/api/v1/audit-events")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertTrue(response.json()["verification"]["valid"])
        self.assertGreaterEqual(response.json()["total"], 1)


if __name__ == "__main__":
    unittest.main()
