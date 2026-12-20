"""Project the Phase 2B score file onto the workspace's aggregate-only report."""
import json
import sys
from pathlib import Path

score = json.loads(Path(sys.argv[1]).read_text())
prompt = score["selected"]
openai = "OpenAI · gpt-6.2-sol"
groq = "Groq · openai/gpt-oss-20b"
pair = groq + " → " + openai
groq_run = score["available"]["groq"]
paired_size = score["comparable"]["B"]["observed"]
paired_partition = f"Common {paired_size}-posting selection cohort"
groq_pending = groq_run["notStarted"]
groq_note = (
    f"The saved quota checkpoint stopped at {groq_run['observed']} of "
    f"{groq_run['observed'] + groq_pending}; {groq_pending} comparisons remain pending."
    if groq_pending else "Measured live first attempts on the full frozen selection cohort."
)


def summary(run, identifier, title, kind, partition, models, note=None):
    timings = run.get("latency") or {}
    latency = timings.get("schedulingToOutcome", timings.get("endToEnd", {}))
    tokens = run["tokens"]
    return {
        "id": identifier, "title": title, "kind": kind, "partition": partition,
        "models": models, "policy": "v1", "prompt": prompt,
        "sampleSize": run["observed"], "pending": run["notStarted"],
        **({"note": note} if note else {}),
        **{key: run[key] for key in ("precision", "recall", "f1", "coverage")},
        "review": run["labels"]["NEEDS_REVIEW"], "failed": run["labels"]["FAILED"],
        "evidence": run["evidenceValidity"], "escalations": run["escalationsRate"],
        **{key: tokens[key]["total"] for key in ("input", "output", "reasoning")},
        "reports": tokens["input"]["reported"],
        "p50": latency.get("p50"), "p95": latency.get("p95"),
        "costPerThousand": run["usdPerThousand"], "matrix": run["matrix"],
    }


reports = [
    summary(score["available"]["openai"], "openai-selection", "OpenAI selection cohort",
            "development", "Development model selection", openai),
    summary(groq_run, "groq-partial", "Groq selection cohort",
            "development", "Development model selection", groq, groq_note),
]
if paired_size < score["available"]["openai"]["observed"]:
    reports.append(summary(score["comparable"]["B"], "openai-paired", "OpenAI paired subset",
                           "development", paired_partition, openai))
for identifier, label in [
    ("C", "Review routing"), ("D", "Review and validation fallback"),
    ("E", "Risk-aware routing"),
]:
    reports.append(summary(score["comparable"][identifier], "replay-" + identifier.lower(),
                           label, "replay", paired_partition, pair,
                           "Offline routing replay. No measured hybrid latency. One source call had unavailable usage."))
reports.append(summary(score["validation"], "openai-validation", "Frozen OpenAI validation",
                       "validation", "Untouched development validation", openai,
                       "The 20-posting sample contained zero historical fraud positives. Both false positives cited §2 and exactly quoted CV-by-email instructions. The quotes do not establish a personal address or a sensitive-data request."))
for provider, runs in score["promptComparison"].items():
    for version, measurements in runs.items():
        control = measurements["controls"]
        count = control["count"]
        is_openai = provider == "openai-only"
        reports.append({
            "id": provider + "-" + version, "title": ("OpenAI" if is_openai else "Groq") + " synthetic controls · " + version.rsplit("-", 1)[-1],
            "kind": "synthetic", "partition": "Fresh synthetic policy controls", "models": openai if is_openai else groq,
            "policy": "v1", "prompt": version, "sampleSize": count,
            "agreement": control["correct"] / count, "evidence": (count - control["evidenceFailures"]) / count,
            "input": control["tokens"]["input"], "output": control["tokens"]["output"],
            "costPerThousand": control["cost"] / count * 1000,
            "note": "Measured provider calls on written policy expectations. Historical fraud scoring does not apply.",
        })
hybrid = score["hybrid"]
reports.append({
    "id": "live-routing-checks", "title": "Measured hybrid routing checks", "kind": "live-hybrid",
    "partition": "Reused development selection postings", "policy": "v1", "prompt": prompt, "models": pair,
    "sampleSize": len(hybrid), "review": sum(item["label"] == "NEEDS_REVIEW" for item in hybrid),
    "escalations": 1, "costPerThousand": sum(item["cost"] for item in hybrid) / len(hybrid) * 1000,
    "note": "Two targeted live checks took 61.209 s and 3.466 s end to end. One escalated from an allowed result on a risk cue and one from review. Both ended in review.",
})
print(json.dumps({
    "source": "https://github.com/JackyLN/ip-alice-gatekeeper/blob/main/docs/plans/phase-2b-development-benchmark.md",
    "reports": reports,
}, ensure_ascii=False, indent=2))
