import unittest

import gemini_grader as grader


def _reading(marks, model):
    return {
        "marks": [
            {
                "q_no": q_no,
                "ai_mark": mark,
                "max_mark": 1,
                "confidence": 0.9 if mark is not None else 0.0,
                "needs_human_review": mark is None,
                "review_reasons": [],
            }
            for q_no, mark in marks
        ],
        "total_ai_mark": sum(mark for _, mark in marks if mark is not None),
        "overall_confidence": 0.8,
        "review_summary": {},
        "model": model,
        "engine_version": "test",
    }


class DualModelGraderTests(unittest.TestCase):
    def test_gemini_verifier_is_reported_as_a_distinct_blind_model(self):
        checker = _reading([("Q1", 1)], "gemini-3.6-flash")
        verifier = _reading([("Q1", 1)], "gemini-3.1-pro-preview")
        result = grader._compute_consensus(checker, verifier, "gemini+gemini", threshold=3)

        self.assertEqual(result["checker"]["vendor"], "gemini")
        self.assertEqual(result["verifier"]["vendor"], "gemini")
        self.assertNotEqual(result["checker"]["model"], result["verifier"]["model"])
        self.assertEqual(result["verifier"]["input_scope"], "original_script_and_rubric_only")

    def test_contract_exposes_independent_roles_and_explicit_states(self):
        checker = _reading([("Q1", 1), ("Q2", None), ("Q3", 1)], "checker-model")
        verifier = _reading([("Q1", 1), ("Q2", None), ("Q3", 0)], "verifier-model")
        result = grader._compute_consensus(checker, verifier, "gemini+openai", threshold=3)

        self.assertEqual(result["checker"]["role"], "checker")
        self.assertEqual(result["verifier"]["role"], "verifier")
        self.assertEqual(result["checker"]["input_scope"], "original_script_and_rubric_only")
        self.assertEqual(result["verifier"]["input_scope"], "original_script_and_rubric_only")
        self.assertEqual(result["marks"][0]["ai_mark"], 1)  # compatibility alias, never averaged

        by_question = {row["q_no"]: row for row in result["consensus"]["marks"]}
        self.assertEqual(by_question["Q1"]["status"], "agree")
        self.assertEqual(by_question["Q2"]["status"], "abstain")
        self.assertTrue(by_question["Q2"]["requires_human_decision"])
        self.assertEqual(by_question["Q3"]["status"], "conflict")
        self.assertTrue(by_question["Q3"]["requires_human_decision"])
        self.assertEqual(result["consensus"]["status_counts"], {
            "agree": 1, "near": 0, "conflict": 1, "abstain": 1,
        })
        self.assertFalse(result["consensus"]["auto_upload"])

    def test_single_reader_never_claims_quorum(self):
        result = grader._single_reader_result(_reading([("Q1", 1)], "only-model"), "gemini")
        self.assertFalse(result["consensus"]["enabled"])
        self.assertFalse(result["verifier"]["available"])
        self.assertEqual(result["consensus"]["unresolved_questions"], ["Q1"])
        self.assertEqual(result["consensus"]["verdict"], "human_adjudication_required")


if __name__ == "__main__":
    unittest.main()
