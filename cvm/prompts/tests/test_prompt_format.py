"""Test that the system prompt and example outputs are well-formed."""

import json
import sys
from pathlib import Path

import pytest

# Add the prompts directory to sys.path so legal_analysis is importable
sys.path.insert(0, str(Path(__file__).parent.parent))


def test_system_prompt_is_not_empty():
    from legal_analysis import build_system_prompt

    prompt = build_system_prompt()
    assert len(prompt) > 1000, "System prompt should be substantial"


def test_system_prompt_contains_required_sections():
    from legal_analysis import build_system_prompt

    prompt = build_system_prompt()
    assert "Document Type Detection" in prompt
    assert "Clause Extraction" in prompt
    assert "Risk Scoring" in prompt
    assert "Redline Generation" in prompt
    assert "Executive Summary" in prompt
    assert "CLAUSE BENCHMARK DATABASE" in prompt
    assert "CRITICAL RULES" in prompt


def test_system_prompt_contains_benchmarks():
    from legal_analysis import build_system_prompt

    prompt = build_system_prompt()
    assert "confidential_information_definition" in prompt
    assert "non_compete" in prompt
    assert "commercial_lease" in prompt


def test_user_prompt_wraps_document():
    from legal_analysis import build_user_prompt

    text = "This is a test document."
    prompt = build_user_prompt(text)
    assert "<document>" in prompt
    assert text in prompt
    assert "</document>" in prompt


def test_user_prompt_with_override():
    from legal_analysis import build_user_prompt

    text = "This is a test document."
    prompt = build_user_prompt(text, document_type_override="commercial_lease")
    assert "commercial_lease" in prompt


def test_example_output_is_valid_json():
    example_path = Path(__file__).parent.parent / "examples" / "nda_example_output.json"
    with open(example_path) as f:
        data = json.load(f)

    assert data["documentType"] in [
        "nda",
        "vendor_agreement",
        "employment_agreement",
        "commercial_lease",
        "consulting_agreement",
        "licensing_agreement",
        "other",
    ]
    assert data["overallRisk"] in ["LOW", "MEDIUM", "HIGH", "CRITICAL"]
    assert isinstance(data["clauses"], list)
    assert len(data["clauses"]) > 0
    assert isinstance(data["summary"], str)

    for clause in data["clauses"]:
        assert "id" in clause
        assert "name" in clause
        assert "section" in clause
        assert "originalText" in clause
        assert "category" in clause
        assert clause["riskLevel"] in ["LOW", "MEDIUM", "HIGH", "CRITICAL"]
        assert "explanation" in clause
        assert "impact" in clause
        assert "benchmark" in clause

        if clause["riskLevel"] in ["HIGH", "CRITICAL"]:
            assert clause["redline"] is not None
            assert "suggestedText" in clause["redline"]
            assert "rationale" in clause["redline"]
            assert "negotiationNote" in clause["redline"]
        else:
            assert clause["redline"] is None
