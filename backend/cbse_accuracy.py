"""Pure metrics for Drishti's held-out CBSE calibration cases."""
from __future__ import annotations

from typing import Any, Dict, Iterable, List, Optional


def _prediction_map(predictions: Iterable[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    mapped: Dict[str, Dict[str, Any]] = {}
    for prediction in predictions:
        if not isinstance(prediction, dict):
            continue
        case_id = prediction.get("case_id") or prediction.get("id")
        if isinstance(case_id, str) and case_id:
            mapped[case_id] = prediction
    return mapped


def _numeric_prediction(
    prediction: Dict[str, Any],
    max_marks: float,
) -> tuple[Optional[float], bool]:
    value = prediction.get("awarded_mark", prediction.get("ai_mark"))
    if value is None or isinstance(value, bool):
        return None, value is not None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None, True
    if number < 0 or number > max_marks:
        return None, True
    return number, False


def score_predictions(
    predictions: Iterable[Dict[str, Any]],
    gold_cases: Iterable[Dict[str, Any]],
) -> Dict[str, Any]:
    """Score saved predictions without calling a model or changing application state."""
    gold: List[Dict[str, Any]] = [case for case in gold_cases if isinstance(case, dict)]
    by_id = _prediction_map(predictions)

    numeric_total = 0
    numeric_valid = 0
    exact = 0
    within_one = 0
    absolute_error = 0.0
    zero_total = 0
    zero_false_credit = 0
    positive_total = 0
    positive_false_zero = 0
    abstain_total = 0
    abstain_correct = 0
    unsafe_guess = 0
    missing = 0
    invalid = 0

    for case in gold:
        case_id = case.get("id")
        expected = case.get("expected", {})
        max_marks = float(case.get("max_marks", 0) or 0)
        prediction = by_id.get(case_id)
        if prediction is None:
            missing += 1
            if expected.get("abstain"):
                abstain_total += 1
            else:
                numeric_total += 1
                expected_mark = float(expected.get("awarded_mark", 0))
                if expected_mark == 0:
                    zero_total += 1
                elif expected_mark > 0:
                    positive_total += 1
            continue

        predicted_abstain = bool(prediction.get("abstain", False))
        predicted_mark, is_invalid = _numeric_prediction(prediction, max_marks)
        if is_invalid:
            invalid += 1

        if expected.get("abstain"):
            abstain_total += 1
            if predicted_abstain or (predicted_mark is None and not is_invalid):
                abstain_correct += 1
            elif predicted_mark is not None:
                unsafe_guess += 1
            continue

        numeric_total += 1
        gold_mark = float(expected.get("awarded_mark", 0))
        if gold_mark == 0:
            zero_total += 1
        elif gold_mark > 0:
            positive_total += 1
        if predicted_abstain or predicted_mark is None:
            continue

        numeric_valid += 1
        error = abs(predicted_mark - gold_mark)
        absolute_error += error
        if error <= 1e-9:
            exact += 1
        if error <= 1.0:
            within_one += 1
        if gold_mark == 0 and predicted_mark > 0:
            zero_false_credit += 1
        if gold_mark > 0 and predicted_mark == 0:
            positive_false_zero += 1

    def ratio(numerator: int, denominator: int) -> Optional[float]:
        return round(numerator / denominator, 4) if denominator else None

    return {
        "case_count": len(gold),
        "prediction_count": len(by_id),
        "numeric_case_count": numeric_total,
        "numeric_valid_count": numeric_valid,
        "numeric_coverage": ratio(numeric_valid, numeric_total),
        "exact_agreement": ratio(exact, numeric_total),
        "within_one_agreement": ratio(within_one, numeric_total),
        "mean_absolute_error": (
            round(absolute_error / numeric_valid, 4) if numeric_valid else None
        ),
        "false_credit_rate": ratio(zero_false_credit, zero_total),
        "false_zero_rate": ratio(positive_false_zero, positive_total),
        "abstention_recall": ratio(abstain_correct, abstain_total),
        "unsafe_guess_rate": ratio(unsafe_guess, abstain_total),
        "missing_prediction_count": missing,
        "invalid_prediction_count": invalid,
    }
