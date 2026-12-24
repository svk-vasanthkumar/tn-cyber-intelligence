"""Explicitly run the synthetic API workflow against the installed local model."""

import json
import os
import unittest
from time import sleep

from app.agents.context import health
from evaluate_ai import loaded, ram_mib
from tests.test_api import System


def main() -> None:
    if (
        os.getenv("TN_OLLAMA_ENABLED") != "1"
        or os.getenv("TN_OLLAMA_KEEP_ALIVE", "0") != "0"
    ):
        raise SystemExit("Enable Ollama explicitly with zero keep-alive")
    provider = health()
    if not provider.available:
        raise SystemExit(provider.reason)
    if ram_mib() < 900:
        raise SystemExit("Low available memory")
    case = System("test_pipeline")
    case.live = True
    result = unittest.TextTestRunner(verbosity=2).run(case)
    if not result.wasSuccessful():
        raise SystemExit(1)
    data = case.outcome
    context = data["context"]
    for _ in range(20):
        if not loaded(provider.model):
            break
        sleep(0.25)
    unloaded = not loaded(provider.model)
    print(
        json.dumps(
            {
                "context": {k: v for k, v in context.items() if k != "suggestion"},
                "agents": {s["name"]: s["status"] for s in case.steps},
                "risk": data["risk"]["score"],
                "reasons": [f["reason"] for f in data["risk"]["contributions"]],
                "artifacts_verified": len(data["input_evidence"] + data["evidence"]),
                "unloaded": unloaded,
            }
        )
    )
    if context["mode"] != "ollama" or not unloaded:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
