"""Project a completed official journal and frozen score onto aggregate fields."""

import hashlib
import json
import math
import sys
from collections import Counter
from pathlib import Path


def timing(values):
    values = sorted(values)
    if not values:
        return {"observed": 0, "p50": None, "p95": None}
    return {
        "observed": len(values),
        "p50": values[math.ceil(len(values) * 0.50) - 1],
        "p95": values[math.ceil(len(values) * 0.95) - 1],
    }


def fraction(numerator, denominator):
    return numerator / denominator if denominator else None


def wilson(successes, total):
    if not total:
        return None
    z = 1.959963984540054
    p = successes / total
    midpoint = p + z * z / (2 * total)
    half = z * math.sqrt((p * (1 - p) + z * z / (4 * total)) / total)
    scale = 1 + z * z / total
    lower = (midpoint - half) / scale if successes else 0
    upper = (midpoint + half) / scale if successes < total else 1
    return [lower, upper]


def summarize(journal_bytes, score):
    lines = [json.loads(line) for line in journal_bytes.splitlines()]
    dispatches = [row for row in lines if row["kind"] == "dispatch"]
    outcomes = [row for row in lines if row["kind"] == "outcome"]
    preflight_failures = sum(row["kind"] == "not-admitted" for row in lines)
    attempts = [
        attempt
        for row in outcomes
        for attempt in row["outcome"]["trace"]["attempts"]
    ]
    counts = Counter(
        row["outcome"].get("decision", {}).get("label", "FAILED")
        for row in outcomes
    )
    counts["FAILED"] += preflight_failures + len(dispatches) - len(outcomes)
    matrix = score["matrix"]
    fraud = matrix["fraud"]
    legitimate = matrix["legitimate"]
    total = score["denominator"]
    if (
        total != 400
        or len(dispatches) != score["dispatched"]
        or sum(counts.values()) != total
        or any(counts[key] != fraud[key] + legitimate[key] for key in fraud)
        or sum(row["reservedNano"] for row in dispatches) / 1e9 != score["reservedUsd"]
    ):
        raise ValueError("Frozen score and checkpoint totals differ")

    errors = Counter(attempt["error"] for attempt in attempts if "error" in attempt)
    validated = sum(attempt["outcome"] == "validated" for attempt in attempts)
    # These codes follow successful JSON parsing and contract/schema validation.
    schema_passes = validated + sum(
        errors[code]
        for code in (
            "IDENTITY_MISMATCH",
            "UNKNOWN_POLICY_SECTION",
            "LABEL_POLICY_CONFLICT",
            "FABRICATED_EVIDENCE",
        )
    )
    evidence_checked = validated + errors["FABRICATED_EVIDENCE"]
    if errors["FABRICATED_EVIDENCE"] != score["evidenceValidationFailures"]:
        raise ValueError("Frozen score and checkpoint evidence counts differ")
    combined = timing(
        row["externalWaitMs"] + row["outcome"]["trace"]["latencyMs"]
        for row in outcomes
    )
    tp = fraud["VIOLATING"]
    fp = legitimate["VIOLATING"]
    triaged = tp + fraud["NEEDS_REVIEW"]
    review = counts["NEEDS_REVIEW"]
    failures = counts["FAILED"]
    report = {
        "id": "official-v1",
        "title": "Official 400-posting benchmark",
        "kind": "official",
        "partition": "Assignment holdout · 100 historical fraud / 300 legitimate",
        "models": "OpenAI · gpt-6.2-sol · low reasoning",
        "policy": "v1",
        "prompt": "recruitment-labeling-2",
        "sampleSize": total,
        "note": "Only Violating counts as fraud for the primary metrics. Review and failures remain in the denominator.",
        "reportUrl": "https://github.com/JackyLN/ip-alice-gatekeeper/blob/main/RESULTS.md",
        **{key: score[key] for key in ("precision", "recall", "f1")},
        "coverage": score["definitiveCoverage"],
        "triageRecall": score["triageRecall"],
        "legitimateReviewRate": fraction(legitimate["NEEDS_REVIEW"], 300),
        "review": review,
        "failed": failures,
        "evidence": fraction(validated, evidence_checked),
        "structuredOutputPassRate": fraction(schema_passes, len(dispatches)),
        "escalations": 0,
        "input": score["tokens"]["inputTokens"]["total"],
        "output": score["tokens"]["outputTokens"]["total"],
        "reasoning": score["tokens"]["reasoningTokens"]["total"],
        "reports": score["tokens"]["inputTokens"]["reports"],
        "p50": score["latency"]["endToEnd"]["p50"],
        "p95": score["latency"]["endToEnd"]["p95"],
        "providerP50": score["latency"]["provider"]["p50"],
        "providerP95": score["latency"]["provider"]["p95"],
        "admissionP50": score["latency"]["scheduling"]["p50"],
        "admissionP95": score["latency"]["scheduling"]["p95"],
        "totalCostUsd": score["usagePricedUsd"],
        "costPerThousand": score["usdPerThousand"],
        "matrix": matrix,
    }
    return {
        "report": report,
        "journalSha256": hashlib.sha256(journal_bytes).hexdigest(),
        "binary": {"tp": tp, "fp": fp, "tn": 300 - fp, "fn": 100 - tp},
        "wilson95": {
            "precision": wilson(tp, tp + fp),
            "recall": wilson(tp, 100),
            "triageRecall": wilson(triaged, 100),
            "reviewRate": wilson(review, total),
            "legitimateReviewRate": wilson(legitimate["NEEDS_REVIEW"], 300),
            "failureRate": wilson(failures, total),
        },
        "structuredOutput": {"passes": schema_passes, "dispatches": len(dispatches)},
        "exactEvidence": {"passes": validated, "checked": evidence_checked},
        "attemptErrors": dict(sorted(errors.items())),
        "notAdmitted": preflight_failures,
        "combinedMs": combined,
        "harnessAdmissionMs": timing(
            attempt["admissionWaitMs"]
            for attempt in attempts
            if "admissionWaitMs" in attempt
        ),
    }


if __name__ == "__main__":
    journal_path, score_path = map(Path, sys.argv[1:])
    result = summarize(journal_path.read_bytes(), json.loads(score_path.read_text()))
    print(json.dumps(result, indent=2))
