"""Gemini 3.6 + CBSE examiner profile contract tests (network-free)."""
import base64
import sys
import types as python_types

import cbse_examiner_profile as profile
import gemini_grader as grader


SCHEME = [
    {
        "q_no": "Q1",
        "type": "long",
        "marks": 3,
        "key_points": ["Meaning", "Example", "Application"],
    },
]


def test_cbse_profile_is_calibrated_but_never_claims_fine_tuning():
    metadata = profile.public_metadata()
    instruction = profile.system_instruction("checker")

    assert metadata["board"] == "CBSE"
    assert metadata["fine_tuned"] is False
    assert metadata["human_final_authority"] is True
    assert "sole scoring authority" in instruction
    assert "abstain" in instruction.lower()
    assert "cannot finalize" in instruction
    assert len(profile.CALIBRATION_ANCHORS) >= 6


def test_verifier_is_a_subject_head_practice_standard_not_a_fake_biography():
    metadata = profile.public_metadata()
    instruction = profile.system_instruction("verifier")

    assert metadata["verifier_role"] == "Subject Head (HOD)"
    assert metadata["verifier_practice_standard_years"] == 40
    assert metadata["verifier_is_role_calibration"] is True
    assert "40+ years" in instruction
    assert "not a claim" in instruction
    assert "blind" in instruction.lower()


def test_prompt_contains_cbse_calibration_and_evidence_rules():
    prompt = grader.build_grader_prompt(SCHEME, role="checker")

    assert "CALIBRATION ANCHORS" in prompt
    assert "OFFICIAL SOURCE-LINKED EXAMINER MICRO-CASES" in prompt
    assert "current locked marking scheme always wins" in prompt
    assert "Equivalent wording" in prompt
    assert "Point-wise partial credit" in prompt
    assert "set `ai_mark` to null" in prompt
    assert "original answer-book" in profile.system_instruction("verifier")


def test_runtime_config_never_exposes_credentials(monkeypatch):
    secret = "do-not-return-this-value"
    monkeypatch.setattr(grader, "GEMINI_API_KEY", secret)

    config = grader.runtime_config()
    serialized = str(config)

    assert config["configured"] is True
    assert config["provider"] == "google_genai"
    assert config["credentials_exposed"] is False
    assert secret not in serialized
    assert "[REDACTED]" in grader._safe_error(RuntimeError(secret))


def test_direct_sdk_read_uses_structured_schema_and_thinking(monkeypatch):
    calls = {}

    class FakePart:
        @staticmethod
        def from_bytes(*, data, mime_type):
            return {"bytes": data, "mime_type": mime_type}

    class FakeThinkingConfig:
        def __init__(self, **kwargs):
            self.kwargs = kwargs

    class FakeGenerateContentConfig:
        def __init__(self, **kwargs):
            self.kwargs = kwargs

    fake_types = python_types.ModuleType("google.genai.types")
    fake_types.Part = FakePart
    fake_types.ThinkingConfig = FakeThinkingConfig
    fake_types.GenerateContentConfig = FakeGenerateContentConfig
    fake_types.MediaResolution = python_types.SimpleNamespace(
        MEDIA_RESOLUTION_LOW="low",
        MEDIA_RESOLUTION_MEDIUM="medium",
        MEDIA_RESOLUTION_HIGH="high",
    )

    class FakeModels:
        @staticmethod
        def generate_content(**kwargs):
            calls.update(kwargs)
            question = grader._QuestionReading(
                q_no="Q1",
                pages=[1],
                transcription="Visible correct response",
                ai_mark=2,
                max_mark=3,
                justification="Two approved points are visibly present.",
                confidence=0.91,
                needs_human_review=False,
            )
            return python_types.SimpleNamespace(
                parsed=grader._GraderResponse(questions=[question], total_ai_mark=2),
                text="",
            )

    class FakeClient:
        def __init__(self, api_key, http_options):
            calls["api_key_received"] = bool(api_key)
            calls["http_options"] = http_options
            self.models = FakeModels()

    fake_genai = python_types.ModuleType("google.genai")
    fake_genai.Client = FakeClient
    fake_genai.types = fake_types
    fake_google = python_types.ModuleType("google")
    fake_google.genai = fake_genai
    monkeypatch.setitem(sys.modules, "google", fake_google)
    monkeypatch.setitem(sys.modules, "google.genai", fake_genai)
    monkeypatch.setitem(sys.modules, "google.genai.types", fake_types)
    monkeypatch.setattr(grader, "GEMINI_API_KEY", "local-test-key")

    page = base64.b64encode(b"jpeg-bytes").decode("ascii")
    result = grader._direct_gemini_read([page], SCHEME)

    assert result["total_ai_mark"] == 2
    assert result["provider"] == "google_genai"
    assert calls["model"] == grader.CHECKER_MODEL
    assert calls["api_key_received"] is True
    assert calls["http_options"] == {"api_version": "v1"}
    config = calls["config"].kwargs
    assert config["response_schema"] is grader._GraderResponse
    assert config["thinking_config"].kwargs["thinking_level"] == grader.GEMINI_THINKING_LEVEL
    assert config["media_resolution"] == "high"
    assert "temperature" not in config
    assert "top_p" not in config
    assert "top_k" not in config

    verifier = grader._direct_gemini_read(
        [page],
        SCHEME,
        role="verifier",
        model="gemini-3.1-pro-preview",
        api_key="local-verifier-test-key",
    )
    assert verifier["role"] == "verifier"
    assert verifier["model"] == "gemini-3.1-pro-preview"
    assert calls["model"] == "gemini-3.1-pro-preview"
    assert calls["http_options"] == {"api_version": "v1beta"}
    assert "Subject Head (HOD)" in calls["config"].kwargs["system_instruction"]
