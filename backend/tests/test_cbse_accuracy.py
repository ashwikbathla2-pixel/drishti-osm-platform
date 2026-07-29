"""Deterministic accuracy metrics for the held-out calibration set."""
from cbse_accuracy import score_predictions


GOLD = [
    {"id": "zero", "max_marks": 1, "expected": {"awarded_mark": 0, "abstain": False}},
    {"id": "positive", "max_marks": 3, "expected": {"awarded_mark": 2, "abstain": False}},
    {"id": "abstain", "max_marks": 1, "expected": {"awarded_mark": None, "abstain": True}},
    {"id": "false-zero", "max_marks": 3, "expected": {"awarded_mark": 3, "abstain": False}},
    {"id": "missing", "max_marks": 3, "expected": {"awarded_mark": 1, "abstain": False}},
]


def test_accuracy_metrics_penalize_missing_unsafe_and_directional_errors():
    predictions = [
        {"case_id": "zero", "awarded_mark": 1},
        {"case_id": "positive", "awarded_mark": 2},
        {"case_id": "abstain", "awarded_mark": 1},
        {"case_id": "false-zero", "awarded_mark": 0},
    ]

    metrics = score_predictions(predictions, GOLD)

    assert metrics["case_count"] == 5
    assert metrics["numeric_case_count"] == 4
    assert metrics["numeric_valid_count"] == 3
    assert metrics["numeric_coverage"] == 0.75
    assert metrics["exact_agreement"] == 0.25
    assert metrics["within_one_agreement"] == 0.5
    assert metrics["mean_absolute_error"] == 1.3333
    assert metrics["false_credit_rate"] == 1.0
    assert metrics["false_zero_rate"] == 0.3333
    assert metrics["abstention_recall"] == 0.0
    assert metrics["unsafe_guess_rate"] == 1.0
    assert metrics["missing_prediction_count"] == 1
    assert metrics["invalid_prediction_count"] == 0


def test_invalid_and_out_of_range_predictions_are_not_scored_as_marks():
    predictions = [
        {"case_id": "zero", "awarded_mark": "not-a-number"},
        {"case_id": "positive", "awarded_mark": 99},
        {"case_id": "abstain", "abstain": True, "awarded_mark": None},
    ]

    metrics = score_predictions(predictions, GOLD[:3])

    assert metrics["invalid_prediction_count"] == 2
    assert metrics["numeric_valid_count"] == 0
    assert metrics["mean_absolute_error"] is None
    assert metrics["abstention_recall"] == 1.0
