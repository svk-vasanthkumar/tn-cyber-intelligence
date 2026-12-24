"""Opt-in, sequential Windows evaluation on repository synthetic fixtures only."""

import argparse
import ctypes
import json
import os
import re
from collections import Counter
from pathlib import Path
from time import perf_counter, sleep

from app.agents.context import Text, fallback, health, infer, request
from app.agents.extraction_agent import ExtractionAgent

FIXTURES = Path(__file__).parent / "tests" / "multilingual.json"
TYPES = {"url", "email", "phone", "upi"}


def ram_mib() -> int:
    # MEMORYSTATUSEX: size, load, total physical, available physical, ...
    stats = (ctypes.c_ulonglong * 8)()
    stats[0] = ctypes.sizeof(stats)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stats)):
        raise ctypes.WinError()
    return stats[2] // 1048576


def loaded(model: str) -> bool:
    return any(m["name"] == model for m in request("ps")["models"])


def metrics(
    row: dict, indicators: set[str], category: str, flags: list[str], summary: str
) -> dict:
    gold = set(row["expected"].values())
    tags = set(flags)
    truth = set(row["flags"])
    return dict(
        tp=len(gold & indicators),
        fp=len(indicators - gold),
        fn=len(gold - indicators),
        category=int(category == row["category"]),
        concept=int(bool(re.search(row["concept"], summary, re.I))),
        flag_tp=len(tags & truth),
        flag_fp=len(tags - truth),
        flag_fn=len(truth - tags),
    )


def run(live: bool) -> None:
    stats = {k: Counter() for k in ("rules", "hybrid", "accepted_model", "raw_model")}
    if live:
        if (
            os.getenv("TN_OLLAMA_ENABLED") != "1"
            or os.getenv("TN_OLLAMA_KEEP_ALIVE", "0") != "0"
        ):
            raise SystemExit("Explicit enablement and zero keep-alive required")
        provider = health()
        if not provider.available:
            raise SystemExit(provider.reason)
    for index, row in enumerate(
        json.loads(FIXTURES.read_text(encoding="utf-8-sig")), 1
    ):
        start = perf_counter()
        rules = fallback(row["text"])
        found = {
            x["value"]
            for x in ExtractionAgent().extract(row["text"])
            if x["indicator_type"] in TYPES
        }
        baseline_ms = round((perf_counter() - start) * 1000, 2)
        record = {"id": index, "lang": row["lang"], "rules_ms": baseline_ms}

        def measure(key, s, ids):
            m = metrics(row, ids, s.category, s.flags, s.summary)
            stats[key].update(m)
            record[key] = m

        measure("rules", rules, found)
        if live:
            before = ram_mib()
            if before < 900:
                raise SystemExit("Low free RAM, stopping")
            cold = not loaded(provider.model)

            def observe(s):
                measure("raw_model", s, set(s.indicators))
                record["unsupported"] = sum(
                    i not in row["text"] for i in set(s.indicators)
                )
                record["summary_unsupported"] = sum(
                    i["value"] not in row["text"]
                    for i in ExtractionAgent().extract(s.summary)
                )

            result = infer(Text(text=row["text"]), observe=observe)
            for _ in range(20):
                if not loaded(provider.model):
                    break
                sleep(0.25)
            unloaded = not loaded(provider.model)
            s = result.suggestion
            record.update(
                cold=cold,
                model=result.model,
                mode=result.mode,
                reason=result.fallback_reason,
                json_valid=result.json_valid,
                ms=result.inference_ms,
                ram_before=before,
                ram_after=ram_mib(),
                unloaded=unloaded,
                category=s.category,
                flags=s.flags,
            )
            ids = set(s.indicators)
            if result.mode == "ollama":
                measure("accepted_model", s, ids)
            measure("hybrid", s, found | (ids if result.mode == "ollama" else set()))
        print(json.dumps(record), flush=True)
        if live and not unloaded:
            raise SystemExit("Model still loaded, stopping")
    print(json.dumps(stats))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true")
    run(parser.parse_args().live)
