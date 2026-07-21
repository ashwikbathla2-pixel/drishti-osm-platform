"""Unit tests for the safety contract; no database or model key required."""
import gemini_grader as grader


SCHEME = [
    {"q_no": "Q1", "type": "mcq", "marks": 1, "answer": "b"},
    {"q_no": "Q2", "type": "long", "marks": 5, "key_points": ["A", "B"]},
]


def test_clamps_marks_and_routes_medium_confidence_to_human():
    raw = {"questions": [{
        "q_no": "Q2", "ai_mark": 99, "confidence": .72,
        "pages": [2], "transcription": "answer",
        "rubric_breakdown": [{"criterion": "A", "awarded": 3, "possible": 2, "evidence": "visible"}],
        "visual_evidence": {"present": True, "type": "flowchart", "checks": ["arrows"], "summary": "Correct flow"},
    }]}
    result = grader._clamp_result(raw, SCHEME)
    q2 = next(m for m in result["marks"] if m["q_no"] == "Q2")
    assert q2["ai_mark"] == 5
    assert q2["rubric_breakdown"][0]["awarded"] == 2
    assert q2["confidence_label"] == "medium"
    assert q2["needs_human_review"] is True
    assert q2["visual_evidence"]["present"] is True


def test_missing_question_is_never_guessed():
    result = grader._clamp_result({"questions": []}, SCHEME)
    assert len(result["marks"]) == 2
    assert all(m["ai_mark"] is None for m in result["marks"])
    assert result["review_summary"]["needs_human_review"] == 2


def test_clear_wrong_answer_may_be_high_confidence():
    raw = {"questions": [{"q_no": "Q1", "ai_mark": 0, "confidence": .96,
                          "justification": "Clearly selected c."}]}
    q1 = grader._clamp_result(raw, SCHEME)["marks"][0]
    assert q1["ai_mark"] == 0
    assert q1["confidence_label"] == "high"
    assert q1["needs_human_review"] is False


def test_prompt_contains_visual_and_human_review_rules():
    prompt = grader.build_grader_prompt(SCHEME)
    assert "diagrams, graphs, flowcharts" in prompt
    assert "needs_human_review=true" in prompt
    assert "Accept correct equivalent wording" in prompt
