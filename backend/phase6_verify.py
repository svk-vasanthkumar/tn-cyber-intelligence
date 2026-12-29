"""Phase 6 consolidated backend system verification script.

Exercises all 37 OpenAPI operations, 4-role authorization, negative cases,
standalone analysis endpoints, utilities, deterministic fallback & mock-Ollama
contract paths, 12-case multilingual intelligence evaluation (EN/TA/Tanglish),
evidence integrity/tamper/lock enforcement, database restart & backup/restore,
security checks, and latency/memory baseline using an isolated temp SQLite DB.

Does NOT touch backend/tn_cyber.db, backend/evidence/, or download models.
"""

from __future__ import annotations

import argparse
import base64
import ctypes
import hashlib
import json
import os
import secrets
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
from collections import Counter
from datetime import UTC, datetime, timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
SCRATCH_EXPORT: Path | None = None


def ram_mb() -> tuple[float, float, int]:
    class MEMORYSTATUSEX(ctypes.Structure):
        _fields_ = [
            ("dwLength", ctypes.c_ulong),
            ("dwMemoryLoad", ctypes.c_ulong),
            ("ullTotalPhys", ctypes.c_ulonglong),
            ("ullAvailPhys", ctypes.c_ulonglong),
            ("ullTotalPageFile", ctypes.c_ulonglong),
            ("ullAvailPageFile", ctypes.c_ulonglong),
            ("ullTotalVirtual", ctypes.c_ulonglong),
            ("ullAvailVirtual", ctypes.c_ulonglong),
            ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
        ]

    m = MEMORYSTATUSEX()
    m.dwLength = ctypes.sizeof(m)
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
    return (
        round(m.ullTotalPhys / 1048576, 1),
        round(m.ullAvailPhys / 1048576, 1),
        int(m.dwMemoryLoad),
    )


def proc_rss_mb() -> float:
    class PROCESS_MEMORY_COUNTERS(ctypes.Structure):
        _fields_ = [
            ("cb", ctypes.c_ulong),
            ("PageFaultCount", ctypes.c_ulong),
            ("PeakWorkingSetSize", ctypes.c_size_t),
            ("WorkingSetSize", ctypes.c_size_t),
            ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
            ("QuotaPagedPoolUsage", ctypes.c_size_t),
            ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
            ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
            ("PagefileUsage", ctypes.c_size_t),
            ("PeakPagefileUsage", ctypes.c_size_t),
        ]

    pmc = PROCESS_MEMORY_COUNTERS()
    pmc.cb = ctypes.sizeof(pmc)
    k32 = ctypes.windll.kernel32
    k32.GetCurrentProcess.restype = ctypes.c_void_p
    psapi = ctypes.windll.psapi
    psapi.GetProcessMemoryInfo.argtypes = [ctypes.c_void_p, ctypes.POINTER(PROCESS_MEMORY_COUNTERS), ctypes.c_ulong]
    psapi.GetProcessMemoryInfo.restype = ctypes.c_int
    handle = k32.GetCurrentProcess()
    psapi.GetProcessMemoryInfo(handle, ctypes.byref(pmc), pmc.cb)
    return round(pmc.WorkingSetSize / 1048576, 1)


def f1_stats(tp: int, fp: int, fn: int) -> dict[str, float | int]:
    p = tp / (tp + fp) if (tp + fp) else 0.0
    r = tp / (tp + fn) if (tp + fn) else 0.0
    f1 = 2 * p * r / (p + r) if (p + r) else 0.0
    return {
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "precision": round(p, 4),
        "recall": round(r, 4),
        "f1": round(f1, 4),
    }


def make_mock_ollama(mode_ref: dict[str, str]):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            return

        def _send(self, code: int, obj: dict):
            raw = json.dumps(obj).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self):
            if self.path == "/api/tags":
                if mode_ref["mode"] == "down":
                    self._send(503, {"error": "down"})
                    return
                self._send(
                    200,
                    {
                        "models": [
                            {
                                "name": "tn-cyber-ai:latest",
                                "size": 1000000,
                                "details": {"format": "gguf"},
                            }
                        ]
                    },
                )
            elif self.path == "/api/ps":
                self._send(200, {"models": []})
            else:
                self._send(404, {})

        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0"))
            _ = self.rfile.read(length)
            if self.path == "/api/show":
                self._send(
                    200,
                    {
                        "details": {"format": "gguf"},
                        "model_info": {"general.architecture": "qwen2"},
                    },
                )
            elif self.path == "/api/chat":
                m = mode_ref["mode"]
                if m == "timeout":
                    time.sleep(2.5)
                    self._send(200, {})
                    return
                if m == "invalid_json":
                    self._send(200, {"message": {"content": "not json {["}})
                    return
                if m == "invalid_schema":
                    self._send(
                        200,
                        {
                            "message": {
                                "content": json.dumps(
                                    {
                                        "summary": "bad schema",
                                        "category": "not_a_category",
                                        "indicators": [],
                                        "flags": [],
                                    }
                                )
                            }
                        },
                    )
                    return
                if m == "hallucinated":
                    self._send(
                        200,
                        {
                            "message": {
                                "content": json.dumps(
                                    {
                                        "summary": "Neutral summary without identifiers.",
                                        "category": "phishing",
                                        "indicators": ["https://invented.example/fake"],
                                        "flags": ["urgency"],
                                    }
                                )
                            }
                        },
                    )
                    return
                if m == "truncated":
                    self._send(
                        200,
                        {"done_reason": "length", "message": {"content": "{}"}},
                    )
                    return
                self._send(
                    200,
                    {
                        "done_reason": "stop",
                        "message": {
                            "content": json.dumps(
                                {
                                    "summary": "The caller urgently requested a one-time password.",
                                    "category": "phishing",
                                    "indicators": ["https://case1.example/login"],
                                    "flags": ["urgency", "credential_request"],
                                }
                            )
                        },
                    },
                )
            else:
                self._send(404, {})

    server = HTTPServer(("127.0.0.1", 0), Handler)
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    return server


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--export-tamil-pdf", default="")
    args = parser.parse_args()
    export_pdf = Path(args.export_tamil_pdf) if args.export_tamil_pdf else None

    temp = Path(tempfile.mkdtemp(prefix="tnci-p6-sys-"))
    os.environ["TN_DB_PATH"] = str(temp / "isolated.sqlite3")
    os.environ["TN_OLLAMA_ENABLED"] = "0"
    password = secrets.token_hex(16)

    sys.path.insert(0, str(BASE_DIR))
    from fastapi.testclient import TestClient

    from app.agents.context import Text, fallback, infer
    from app.agents.extraction_agent import ExtractionAgent
    from app.core import config
    from app.core.database import SessionLocal, engine
    from app.core.security import NewOfficer, enroll
    from main import app
    from migrate import migrate

    config.UPLOAD_DIR = temp / "uploads"
    config.EVIDENCE_DIR = temp / "evidence"
    migrate(config.DB_PATH)

    with SessionLocal() as db:
        enroll(
            db,
            NewOfficer(username="p6.admin", password=password, role="administrator"),
            "bootstrap",
        )

    ops_verified: dict[str, dict] = {}
    timings_ms: dict[str, float] = {}
    report: dict = {
        "ram_start": dict(zip(("total_mb", "free_mb", "load_pct"), ram_mb())),
        "rss_before_mb": proc_rss_mb(),
    }

    def record_op(method: str, path: str, status: int, ms: float, note: str = ""):
        key = f"{method.upper()} {path}"
        entry = ops_verified.setdefault(key, {"statuses": [], "max_ms": 0.0, "notes": []})
        if status not in entry["statuses"]:
            entry["statuses"].append(status)
        entry["max_ms"] = max(entry["max_ms"], round(ms, 2))
        if note and note not in entry["notes"]:
            entry["notes"].append(note)

    try:
        with TestClient(app) as client:
            # --- 0. OpenAPI count verification ---
            schema = client.get("/openapi.json").json()
            methods_set = {"get", "post", "put", "patch", "delete", "head", "options", "trace"}
            all_ops = [
                f"{m.upper()} {p}"
                for p, item in schema["paths"].items()
                for m in item
                if m in methods_set
            ]
            assert len(all_ops) == 76, f"Expected 76 ops, got {len(all_ops)}"
            report["openapi_operation_count"] = len(all_ops)

            def req(method: str, url: str, op_key: str | None = None, token: str | None = None, note: str = "", **kw):
                headers = dict(kw.pop("headers", {}))
                if token:
                    headers["Authorization"] = f"Bearer {token}"
                t0 = time.perf_counter()
                r = client.request(method, url, headers=headers, **kw)
                dt = (time.perf_counter() - t0) * 1000
                if op_key:
                    m_op, p_op = op_key.split(" ", 1)
                    record_op(m_op, p_op, r.status_code, dt, note)
                return r, dt

            # --- 1. Public utilities & auth ---
            r, dt = req("GET", "/", "GET /", note="public discovery")
            assert r.status_code == 200 and r.json()["status"] == "running"
            timings_ms["root"] = round(dt, 2)

            r, dt = req("GET", "/api/v1/health", "GET /api/v1/health", note="public health")
            assert r.status_code == 200 and r.json()["database"] == "connected"
            timings_ms["health"] = round(dt, 2)

            # Unauth check on representative protected endpoints + bad login
            r, _ = req("POST", "/api/v1/auth/login", "POST /api/v1/auth/login", json={"username": "p6.admin", "password": "wrong"}, note="bad creds 401")
            assert r.status_code == 401
            r, _ = req("GET", "/api/v1/dashboard", "GET /api/v1/dashboard", note="unauth 401")
            assert r.status_code == 401
            r, _ = req("GET", "/api/v1/audit", "GET /api/v1/audit", headers={"Authorization": "Bearer forged.token.value"}, note="forged token 401")
            assert r.status_code == 401

            # Login admin
            r, dt = req("POST", "/api/v1/auth/login", "POST /api/v1/auth/login", json={"username": "p6.admin", "password": password}, note="admin 200")
            assert r.status_code == 200
            admin_tok = r.json()["access_token"]
            timings_ms["login"] = round(dt, 2)

            # Create 3 role accounts + duplicate 409 + invalid role 422
            tokens: dict[str, str] = {"administrator": admin_tok}
            for role in ("investigator", "reviewer", "analyst"):
                u = f"p6.{role}"
                r, _ = req("POST", "/api/v1/auth/officers", "POST /api/v1/auth/officers", token=admin_tok, json={"username": u, "password": password, "role": role}, note=f"create {role}")
                assert r.status_code == 201 and r.json() == {"username": u, "role": role}
                rl, _ = req("POST", "/api/v1/auth/login", "POST /api/v1/auth/login", json={"username": u, "password": password}, note=f"{role} 200")
                assert rl.status_code == 200
                tokens[role] = rl.json()["access_token"]

            r, _ = req("POST", "/api/v1/auth/officers", "POST /api/v1/auth/officers", token=admin_tok, json={"username": "p6.analyst", "password": password, "role": "analyst"}, note="duplicate 409")
            assert r.status_code == 409
            for non_admin in ("investigator", "reviewer", "analyst"):
                r, _ = req("POST", "/api/v1/auth/officers", "POST /api/v1/auth/officers", token=tokens[non_admin], json={"username": "p6.blocked", "password": password, "role": "analyst"}, note=f"{non_admin} 403")
                assert r.status_code == 403
                r, _ = req("GET", "/api/v1/audit", "GET /api/v1/audit", token=tokens[non_admin], note=f"{non_admin} 403")
                assert r.status_code == 403

            # Verify expired token 401 on a throwaway session
            r, _ = req("POST", "/api/v1/auth/login", json={"username": "p6.analyst", "password": password})
            exp_tok = r.json()["access_token"]
            exp_hash = hashlib.sha256(exp_tok.encode()).hexdigest()
            with sqlite3.connect(config.DB_PATH) as conn:
                past = (datetime.now(UTC) - timedelta(hours=2)).replace(tzinfo=None).isoformat(sep=" ")
                cur = conn.execute("UPDATE officer_sessions SET expires_at = ? WHERE digest = ?", (past, exp_hash))
                assert cur.rowcount == 1, f"Expected 1 session row updated, got {cur.rowcount}"
                conn.commit()
            r, _ = req("GET", "/api/v1/dashboard", token=exp_tok)
            assert r.status_code == 401, f"Expected 401 for expired token, got {r.status_code} {r.text}"
            report["expired_token_rejected_401"] = True

            # Verify unauthenticated 401 across ALL 33 bearer-protected operations
            public_ops = {"GET /", "GET /api/v1/health", "POST /api/v1/auth/login"}
            unauth_checked = 0
            for op in all_ops:
                if op in public_ops:
                    continue
                m, p = op.split(" ", 1)
                test_url = p.replace("{complaint_id}", "1").replace("{uid}", "missing").replace("{cid}", "1").replace("{eid}", "missing")
                ru, _ = req(m, test_url, op)
                # Note: POST /api/v1/auth/officers etc. still hit auth check first -> 401
                assert ru.status_code == 401, f"Expected 401 unauth for {op}, got {ru.status_code}"
                unauth_checked += 1
            # Verify docs open or reachable? (Leave standard check.)
            report["unauth_401_ops_checked"] = unauth_checked

            # --- 2. Complaints, bulk upload, indicators, correlation ---
            inv_tok = tokens["investigator"]
            rev_tok = tokens["reviewer"]
            ana_tok = tokens["analyst"]

            # Tamil, English, Tanglish complaints with shared indicators
            c_en = {
                "complaint_ref": "P6-EN-001",
                "description": "Caller demanded OTP immediately via https://p6-phish.example/login and mail alert@p6.example or pay victim1@ybl. Phone 9876543210.",
                "category": "phishing",
                "source": "manual",
            }
            c_ta = {
                "complaint_ref": "P6-TA-001",
                "description": "என் வங்கிக் கணக்கு முடக்கப்படும் என்று கூறி உடனே ஓடிபி கேட்டார்கள். https://p6-phish.example/login மற்றும் victim1@ybl பணம் அனுப்பச் சொன்னார்கள்.",
                "category": "phishing",
                "source": "manual",
            }
            c_tg = {
                "complaint_ref": "P6-TG-001",
                "description": "Investment panna double return nu solli munpanam kettaanga. https://p6-invest.example/plan victim1@ybl 9876543211",
                "category": "investment",
                "source": "manual",
            }

            r, _ = req("POST", "/api/v1/complaints/", "POST /api/v1/complaints/", token=ana_tok, json=c_en, note="analyst 403")
            assert r.status_code == 403
            r, _ = req("POST", "/api/v1/complaints/", "POST /api/v1/complaints/", token=inv_tok, json=c_en, note="EN 201")
            assert r.status_code == 201
            cid_en = r.json()["id"]
            r, _ = req("POST", "/api/v1/complaints/", "POST /api/v1/complaints/", token=inv_tok, json=c_en, note="dup 409")
            assert r.status_code == 409
            r, _ = req("POST", "/api/v1/complaints/", "POST /api/v1/complaints/", token=inv_tok, json=c_ta, note="TA 201")
            assert r.status_code == 201
            cid_ta = r.json()["id"]
            r, _ = req("POST", "/api/v1/complaints/", "POST /api/v1/complaints/", token=inv_tok, json=c_tg, note="TG 201")
            assert r.status_code == 201
            cid_tg = r.json()["id"]
            r, _ = req("POST", "/api/v1/complaints/", "POST /api/v1/complaints/", token=inv_tok, json={"complaint_ref": "", "description": ""}, note="invalid 422")
            assert r.status_code == 422

            r, dt = req("GET", "/api/v1/complaints/?skip=0&limit=50", "GET /api/v1/complaints/", token=ana_tok, note="reader 200")
            assert r.status_code == 200 and r.json()["total"] == 3
            timings_ms["complaints_list"] = round(dt, 2)

            r, _ = req("GET", f"/api/v1/complaints/{cid_ta}", "GET /api/v1/complaints/{complaint_id}", token=ana_tok, note="TA 200")
            assert r.status_code == 200 and "ஓடிபி" in r.json()["description"]
            r, _ = req("GET", "/api/v1/complaints/999999", "GET /api/v1/complaints/{complaint_id}", token=ana_tok, note="missing 404")
            assert r.status_code == 404
            r, _ = req("GET", "/api/v1/complaints/abc", "GET /api/v1/complaints/{complaint_id}", token=ana_tok, note="malformed 422")
            assert r.status_code == 422

            # Bulk upload CSV (valid + duplicate + invalid) + missing column 400 + analyst 403
            csv_bytes = (
                "complaint_ref,description,source,category\n"
                "P6-CSV-001,Suspicious https://p6-phish.example/login link,bulk,phishing\n"
                "P6-EN-001,Duplicate ref,bulk,phishing\n"
                ",Missing ref row,bulk,other\n"
            ).encode("utf-8")
            r, _ = req("POST", "/api/v1/uploads/complaints", "POST /api/v1/uploads/complaints", token=ana_tok, files={"file": ("p6.csv", csv_bytes, "text/csv")}, note="analyst 403")
            assert r.status_code == 403
            r, _ = req("POST", "/api/v1/uploads/complaints", "POST /api/v1/uploads/complaints", token=inv_tok, files={"file": ("p6.csv", csv_bytes, "text/csv")}, note="partial 200")
            assert r.status_code == 200 and r.json()["imported"] == 1 and r.json()["duplicates"] == 1 and r.json()["invalid"] == 1
            r, _ = req("POST", "/api/v1/uploads/complaints", "POST /api/v1/uploads/complaints", token=inv_tok, files={"file": ("bad.csv", b"col1,col2\n1,2\n", "text/csv")}, note="missing cols 400")
            assert r.status_code == 400

            # Indicator extraction single & pending batch
            r, _ = req("POST", f"/api/v1/indicators/extract/{cid_en}", "POST /api/v1/indicators/extract/{complaint_id}", token=ana_tok, note="analyst 403")
            assert r.status_code == 403
            r, _ = req("POST", f"/api/v1/indicators/extract/{cid_en}", "POST /api/v1/indicators/extract/{complaint_id}", token=inv_tok, note="EN 200")
            assert r.status_code == 200 and r.json()["newly_saved"] >= 3
            r, _ = req("POST", "/api/v1/indicators/extract/999999", "POST /api/v1/indicators/extract/{complaint_id}", token=inv_tok, note="missing 404")
            assert r.status_code == 404

            r, _ = req("POST", "/api/v1/correlation/extract-pending?limit=10", "POST /api/v1/correlation/extract-pending", token=ana_tok, note="analyst 403")
            assert r.status_code == 403
            r, _ = req("POST", "/api/v1/correlation/extract-pending?limit=10", "POST /api/v1/correlation/extract-pending", token=inv_tok, note="batch 200")
            assert r.status_code == 200 and r.json()["processed_complaints"] >= 2

            r, _ = req("GET", "/api/v1/indicators/?skip=0&limit=100", "GET /api/v1/indicators/", token=ana_tok, note="list 200")
            assert r.status_code == 200 and r.json()["total"] >= 5

            r, _ = req("GET", "/api/v1/correlation/shared-indicators?min_complaints=2", "GET /api/v1/correlation/shared-indicators", token=ana_tok, note="shared 200")
            assert r.status_code == 200 and r.json()["total_correlations"] >= 1
            r, _ = req("GET", "/api/v1/correlation/clusters?min_complaints=2", "GET /api/v1/correlation/clusters", token=ana_tok, note="clusters 200")
            assert r.status_code == 200 and r.json()["total_clusters"] >= 1
            r, _ = req("GET", "/api/v1/correlation/graph?min_complaints=2&limit=50", "GET /api/v1/correlation/graph", token=ana_tok, note="graph 200")
            assert r.status_code == 200 and r.json()["total_nodes"] >= 2 and r.json()["total_edges"] >= 2

            # --- 3. Five standalone analysis operations + llm/health utility ---
            r, _ = req("POST", "/api/v1/analysis/website", "POST /api/v1/analysis/website", token=ana_tok, json={"url": "https://p6-phish.example/login"}, note="analyst 403")
            assert r.status_code == 403
            r, _ = req("POST", "/api/v1/analysis/website", "POST /api/v1/analysis/website", token=inv_tok, json={"url": "https://p6-phish.example/login", "html": "<html><title>Verify KYC</title><form action='https://other.example'><input type='password' name='pwd'></form><script>alert(1)</script></html>"}, note="HTML 200")
            assert r.status_code == 200 and "password_field" in r.json()["flags"] and r.json()["tls_verified"] is None
            r, _ = req("POST", "/api/v1/analysis/website", "POST /api/v1/analysis/website", token=inv_tok, json={"url": "javascript:alert(1)"}, note="bad URL 422")
            assert r.status_code == 422

            recent_reg = (datetime.now(UTC) - timedelta(days=5)).isoformat()
            r, _ = req("POST", "/api/v1/analysis/domain", "POST /api/v1/analysis/domain", token=inv_tok, json={"host": "sub.p6-phish.example", "verified_date": True, "rdap": {"ldhName": "p6-phish.example", "events": [{"eventAction": "registration", "eventDate": recent_reg}], "nameservers": [{"ldhName": "ns1.p6-phish.example"}]}, "dns": {"A": ["192.0.2.10"]}, "asn": 64500, "hosting": "Example Host"}, note="RDAP/DNS 200")
            assert r.status_code == 200 and "recent_registration" in r.json()["flags"] and r.json()["addresses"].get("192.0.2.10") == "documentation"
            report["domain_rfc5737_classification"] = r.json()["addresses"]
            r, _ = req("POST", "/api/v1/analysis/domain", "POST /api/v1/analysis/domain", token=inv_tok, json={"host": "12345"}, note="bad host 422")
            assert r.status_code == 422

            r, _ = req("POST", "/api/v1/analysis/infrastructure", "POST /api/v1/analysis/infrastructure", token=inv_tok, json=[{"host": "a.p6.example", "dns": {"A": ["192.0.2.10"]}, "asn": 64500}, {"host": "b.p6.example", "dns": {"A": ["192.0.2.10"]}, "asn": 64500}], note="shared infra 200")
            assert r.status_code == 200 and "192.0.2.10" in r.json() and "AS64500" in r.json()

            r, _ = req("POST", "/api/v1/analysis/payment", "POST /api/v1/analysis/payment", token=inv_tok, json={"text": "Send advance fee to upi://pay?pa=victim1@ybl or victim1@ybl btc 1BoatSLRHtKNngkdXEeobR76b53LETtpyT"}, note="payment 200")
            pjson = r.json()
            assert r.status_code == 200 and pjson["account_verified"] is None and pjson["identifiers"]["victim1@ybl"] == "ybl" and pjson["wallet_checks"]["1BoatSLRHtKNngkdXEeobR76b53LETtpyT"] == "valid Base58Check"
            r, _ = req("POST", "/api/v1/analysis/payment", "POST /api/v1/analysis/payment", token=inv_tok, json={"text": "x", "qr_png": "not-base64"}, note="bad QR 422")
            assert r.status_code == 422

            r, _ = req("GET", "/api/v1/llm/health", "GET /api/v1/llm/health", token=ana_tok, note="disabled fallback 200")
            assert r.status_code == 200 and r.json()["available"] is False and r.json()["reason"] == "disabled"

            r, _ = req("POST", "/api/v1/llm/analyze", "POST /api/v1/llm/analyze", token=ana_tok, json={"text": "test"}, note="analyst 403")
            assert r.status_code == 403
            r, _ = req("POST", "/api/v1/llm/analyze", "POST /api/v1/llm/analyze", token=inv_tok, json={"text": c_ta["description"]}, note="TA fallback 200")
            assert r.status_code == 200 and r.json()["mode"] == "fallback" and r.json()["fallback_reason"] == "disabled" and r.json()["language_hint"] == "Tamil/mixed"

            # --- 4. Investigations, LangGraph workflow, specialists, risk, cancel ---
            r, _ = req("POST", "/api/v1/investigations", "POST /api/v1/investigations", token=ana_tok, json={"complaint_id": cid_ta}, note="analyst 403")
            assert r.status_code == 403
            r, _ = req("POST", "/api/v1/investigations", "POST /api/v1/investigations", token=inv_tok, json={"complaint_id": 999999}, note="missing cid 404")
            assert r.status_code == 404

            inv_t0 = time.perf_counter()
            r, _ = req("POST", "/api/v1/investigations", "POST /api/v1/investigations", token=inv_tok, json={"complaint_id": cid_ta, "request_key": "p6-ta-run-1"}, note="start 202")
            assert r.status_code == 202
            uid_ta = r.json()["id"]
            # Idempotent replay
            r2, _ = req("POST", "/api/v1/investigations", "POST /api/v1/investigations", token=inv_tok, json={"complaint_id": cid_ta, "request_key": "p6-ta-run-1"}, note="idempotent replay")
            assert r2.status_code == 202 and r2.json()["id"] == uid_ta

            for _ in range(80):
                st, _ = req("GET", f"/api/v1/investigations/{uid_ta}", "GET /api/v1/investigations/{uid}", token=rev_tok, note="status 200")
                if st.json()["status"] in ("completed", "partial", "failed"):
                    break
                time.sleep(0.1)
            timings_ms["investigation_ta_total"] = round((time.perf_counter() - inv_t0) * 1000, 2)
            assert st.json()["status"] in ("completed", "partial")

            r, _ = req("GET", "/api/v1/investigations/missing-uid", "GET /api/v1/investigations/{uid}", token=rev_tok, note="missing 404")
            assert r.status_code == 404

            r, _ = req("GET", f"/api/v1/investigations/{uid_ta}/agents", "GET /api/v1/investigations/{uid}/agents", token=ana_tok, note="agents 200")
            assert r.status_code == 200 and len(r.json()) >= 8
            r, _ = req("GET", f"/api/v1/investigations/{uid_ta}/results", "GET /api/v1/investigations/{uid}/results", token=ana_tok, note="results 200")
            assert r.status_code == 200 and r.json()["risk"]["score"] >= 0
            r, _ = req("POST", f"/api/v1/investigations/{uid_ta}/cancel", "POST /api/v1/investigations/{uid}/cancel", token=ana_tok, note="analyst 403")
            assert r.status_code == 403
            r, _ = req("POST", f"/api/v1/investigations/{uid_ta}/cancel", "POST /api/v1/investigations/{uid}/cancel", token=inv_tok, note="completed 409")
            assert r.status_code == 409

            r, _ = req("GET", f"/api/v1/complaints/{cid_ta}/risk-history", "GET /api/v1/complaints/{cid}/risk-history", token=ana_tok, note="history 200")
            assert r.status_code == 200 and len(r.json()) >= 1
            r, _ = req("GET", "/api/v1/complaints/999999/risk-history", "GET /api/v1/complaints/{cid}/risk-history", token=ana_tok, note="missing 404")
            report["risk_history_missing_cid"] = {"status": r.status_code, "body": r.json()}
            assert r.status_code == 404
            # Existing complaint with no investigations returns 200 []
            c_empty = req("POST", "/api/v1/complaints/", token=inv_tok, json={"complaint_ref": "P7-EMPTY-RISK", "description": "Normal inquiry without investigation.", "category": "other", "source": "manual"})[0]
            assert c_empty.status_code == 201
            cid_empty = c_empty.json()["id"]
            r_empty, _ = req("GET", f"/api/v1/complaints/{cid_empty}/risk-history", "GET /api/v1/complaints/{cid}/risk-history", token=ana_tok, note="existing empty 200 []")
            assert r_empty.status_code == 200 and r_empty.json() == []
            # Clean up reference count check on dashboard (total_complaints becomes 5)

            # --- 5. Evidence upload, size boundary, verify, download, tamper, review locks ---
            ev_bytes = b'{"phase6":"synthetic-evidence-payload","lang":"ta"}\n'
            ev_payload = {"kind": "json", "source": "Phase 6 verification", "content_base64": base64.b64encode(ev_bytes).decode()}
            r, _ = req("POST", f"/api/v1/investigations/{uid_ta}/evidence", "POST /api/v1/investigations/{uid}/evidence", token=ana_tok, json=ev_payload, note="analyst 403")
            assert r.status_code == 403
            r, _ = req("POST", f"/api/v1/investigations/{uid_ta}/evidence", "POST /api/v1/investigations/{uid}/evidence", token=rev_tok, json=ev_payload, note="reviewer 403")
            assert r.status_code == 403
            for bad in ({"kind": "exe"}, {"source": ""}, {"content_base64": "!!!"}):
                rb, _ = req("POST", f"/api/v1/investigations/{uid_ta}/evidence", "POST /api/v1/investigations/{uid}/evidence", token=inv_tok, json={**ev_payload, **bad}, note="invalid 422")
                assert rb.status_code == 422
            # 4 MiB exact ok, 4 MiB + 1 rejected 422
            r, _ = req("POST", f"/api/v1/investigations/{uid_ta}/evidence", "POST /api/v1/investigations/{uid}/evidence", token=inv_tok, json={"kind": "synthetic_html", "source": "4MiB boundary", "content_base64": base64.b64encode(b"x" * 4_194_304).decode()}, note="4MiB 201")
            assert r.status_code == 201
            r, _ = req("POST", f"/api/v1/investigations/{uid_ta}/evidence", "POST /api/v1/investigations/{uid}/evidence", token=inv_tok, json={"kind": "synthetic_html", "source": "4MiB+1", "content_base64": base64.b64encode(b"x" * 4_194_305).decode()}, note="4MiB+1 422")
            assert r.status_code == 422

            r, _ = req("POST", f"/api/v1/investigations/{uid_ta}/evidence", "POST /api/v1/investigations/{uid}/evidence", token=inv_tok, json=ev_payload, note="valid 201")
            assert r.status_code == 201
            eid = r.json()["id"]
            r, _ = req("GET", f"/api/v1/investigations/{uid_ta}/evidence", "GET /api/v1/investigations/{uid}/evidence", token=ana_tok, note="manifest 200")
            assert r.status_code == 200 and any(x["id"] == eid for x in r.json())
            r, _ = req("GET", f"/api/v1/evidence/{eid}/verify", "GET /api/v1/evidence/{eid}/verify", token=ana_tok, note="intact 200")
            assert r.status_code == 200 and r.json() == {"intact": True}
            r, _ = req("GET", f"/api/v1/evidence/{eid}/download", "GET /api/v1/evidence/{eid}/download", token=ana_tok, note="exact bytes 200")
            assert r.status_code == 200 and r.content == ev_bytes
            r, _ = req("GET", "/api/v1/evidence/missing/verify", "GET /api/v1/evidence/{eid}/verify", token=ana_tok, note="missing 404")
            assert r.status_code == 404
            r, _ = req("GET", "/api/v1/evidence/missing/download", "GET /api/v1/evidence/{eid}/download", token=ana_tok, note="missing 404")
            assert r.status_code == 404

            # Preliminary JSON & Tamil PDF reports before review
            r, dt_json = req("GET", f"/api/v1/investigations/{uid_ta}/report", "GET /api/v1/investigations/{uid}/report", token=ana_tok, note="preliminary 200")
            assert r.status_code == 200 and r.json()["classification"] == "preliminary"
            timings_ms["report_json"] = round(dt_json, 2)
            r, dt_pdf = req("GET", f"/api/v1/investigations/{uid_ta}/report.pdf", "GET /api/v1/investigations/{uid}/report.pdf", token=ana_tok, note="tamil pdf 200")
            assert r.status_code == 200 and r.content.startswith(b"%PDF-")
            timings_ms["report_pdf"] = round(dt_pdf, 2)
            if export_pdf:
                export_pdf.parent.mkdir(parents=True, exist_ok=True)
                export_pdf.write_bytes(r.content)
                report["exported_tamil_pdf"] = str(export_pdf)
                report["exported_tamil_pdf_bytes"] = len(r.content)

            # Negative tamper test on isolated DB BLOB -> verify false, download 409, approve 409
            with sqlite3.connect(config.DB_PATH) as conn:
                orig_blob = conn.execute("SELECT content FROM artifacts WHERE id = ?", (eid,)).fetchone()[0]
                tampered = bytearray(orig_blob)
                tampered[0] ^= 0xFF
                conn.execute("UPDATE artifacts SET content = ? WHERE id = ?", (bytes(tampered), eid))
                conn.commit()
            rtv, _ = req("GET", f"/api/v1/evidence/{eid}/verify", "GET /api/v1/evidence/{eid}/verify", token=rev_tok, note="tampered false")
            assert rtv.status_code == 200 and rtv.json() == {"intact": False}
            rtd, _ = req("GET", f"/api/v1/evidence/{eid}/download", "GET /api/v1/evidence/{eid}/download", token=rev_tok, note="tampered 409")
            assert rtd.status_code == 409
            rta, _ = req("POST", f"/api/v1/investigations/{uid_ta}/review", "POST /api/v1/investigations/{uid}/review", token=rev_tok, json={"decision": "approved", "comment": "Should fail tamper check"}, note="tamper block 409")
            assert rta.status_code == 409
            # Restore original bytes
            with sqlite3.connect(config.DB_PATH) as conn:
                conn.execute("UPDATE artifacts SET content = ? WHERE id = ?", (orig_blob, eid))
                conn.commit()
            report["tamper_rejection_verified"] = True

            # RBAC on review + real approval + post-approval lock + officer-reviewed report
            r, _ = req("POST", f"/api/v1/investigations/{uid_ta}/review", "POST /api/v1/investigations/{uid}/review", token=ana_tok, json={"decision": "approved", "comment": "nope"}, note="analyst 403")
            assert r.status_code == 403
            r, _ = req("POST", f"/api/v1/investigations/{uid_ta}/review", "POST /api/v1/investigations/{uid}/review", token=inv_tok, json={"decision": "approved", "comment": "nope"}, note="investigator 403")
            assert r.status_code == 403
            r, _ = req("POST", f"/api/v1/investigations/{uid_ta}/review", "POST /api/v1/investigations/{uid}/review", token=rev_tok, json={"decision": "approved", "comment": "Verified Phase 6 Tamil evidence intact."}, note="approved 200")
            assert r.status_code == 200 and r.json()["decision"] == "approved"
            r, _ = req("POST", f"/api/v1/investigations/{uid_ta}/review", "POST /api/v1/investigations/{uid}/review", token=rev_tok, json={"decision": "returned", "comment": "duplicate"}, note="duplicate 409")
            assert r.status_code == 409
            r, _ = req("POST", f"/api/v1/investigations/{uid_ta}/evidence", "POST /api/v1/investigations/{uid}/evidence", token=inv_tok, json=ev_payload, note="post-approval 409")
            assert r.status_code == 409
            r, _ = req("GET", f"/api/v1/investigations/{uid_ta}/report", "GET /api/v1/investigations/{uid}/report", token=ana_tok, note="reviewed 200")
            assert r.status_code == 200 and r.json()["classification"] == "officer-reviewed"

            # Returned case lock verification
            rr = req("POST", "/api/v1/investigations", token=inv_tok, json={"complaint_id": cid_en})[0]
            assert rr.status_code == 202
            uid_en = rr.json()["id"]
            for _ in range(80):
                st = req("GET", f"/api/v1/investigations/{uid_en}", token=rev_tok)[0].json()
                if st["status"] in ("completed", "partial", "failed"):
                    break
                time.sleep(0.1)
            rret = req("POST", f"/api/v1/investigations/{uid_en}/review", token=rev_tok, json={"decision": "returned", "comment": "Returned for clarification."})[0]
            assert rret.status_code == 200 and rret.json()["decision"] == "returned"
            rlock = req("POST", f"/api/v1/investigations/{uid_en}/evidence", token=inv_tok, json=ev_payload)[0]
            assert rlock.status_code == 409
            report["returned_case_lock_verified"] = True

            # Dashboard, investigations listing, audit & credential-leak check
            r, dt_dash = req("GET", "/api/v1/dashboard", "GET /api/v1/dashboard", token=admin_tok, note="admin 200")
            assert r.status_code == 200 and r.json()["total_complaints"] == 5 and r.json()["database"] == "connected"
            timings_ms["dashboard"] = round(dt_dash, 2)
            r, _ = req("GET", "/api/v1/dashboard/investigations?skip=0&limit=25", "GET /api/v1/dashboard/investigations", token=ana_tok, note="page 200")
            assert r.status_code == 200 and r.json()["total"] == 2
            r, _ = req("GET", "/api/v1/audit?skip=0&limit=200", "GET /api/v1/audit", token=admin_tok, note="admin 200")
            assert r.status_code == 200
            audit_rows = r.json()
            assert any(x["action"] == "approval_integrity_failure" for x in audit_rows)
            assert any(x["action"] == "evidence_added" for x in audit_rows)
            r, _ = req("GET", "/api/v1/audit?limit=201", "GET /api/v1/audit", token=admin_tok, note="limit>200 422")
            assert r.status_code == 422
            # Credential non-exposure check
            dump = json.dumps(audit_rows) + json.dumps(req("GET", f"/api/v1/investigations/{uid_ta}/report", token=ana_tok)[0].json())
            assert password not in dump and admin_tok not in dump and inv_tok not in dump
            report["no_credential_exposure_in_audit_report"] = True

            # Logout & revocation
            r, _ = req("POST", "/api/v1/auth/logout", "POST /api/v1/auth/logout", token=admin_tok, note="logout 200")
            assert r.status_code == 200 and r.json()["revoked"] is True
            r, _ = req("GET", "/api/v1/audit", "GET /api/v1/audit", token=admin_tok, note="revoked 401")
            assert r.status_code == 401

        # Verify all 37 baseline ops hit (Step 2/3 ops verified in test_step2.py / test_step3.py)
        baseline_missing = [
            op
            for op in sorted(set(all_ops) - set(ops_verified.keys()))
            if not op.startswith(
                (
                    "GET /api/v1/intelligence/",
                    "POST /api/v1/intelligence/",
                    "PUT /api/v1/intelligence/",
                    "GET /api/v1/collection/",
                    "POST /api/v1/collection/",
                    "GET /api/v1/processing/",
                    "POST /api/v1/processing/",
                    "GET /api/v1/monitoring/",
                    "POST /api/v1/monitoring/",
                    "PATCH /api/v1/monitoring/",
                )
            )
        ]
        assert not baseline_missing, f"Unverified baseline OpenAPI operations: {baseline_missing}"
        report["ops_verified_count"] = len(ops_verified)
        report["ops_matrix"] = ops_verified
        report["timings_ms"] = timings_ms
        report["rss_after_api_mb"] = proc_rss_mb()

        # --- 6. Database restart, reconnect, backup & restore ---
        engine.dispose()
        with sqlite3.connect(config.DB_PATH) as conn:
            counts_before = {
                t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
                for t in ("complaints", "indicators", "cases", "artifacts", "officer_reviews", "audit_events")
            }
        # Fresh subprocess reconnect check
        sub = subprocess.run(
            [
                sys.executable,
                "-c",
                "import os, sqlite3, json; "
                "c=sqlite3.connect(os.environ['TN_DB_PATH']); "
                "print(json.dumps({'user_version': c.execute('PRAGMA user_version').fetchone()[0], "
                "'complaints': c.execute('SELECT COUNT(*) FROM complaints').fetchone()[0], "
                "'artifacts': c.execute('SELECT COUNT(*) FROM artifacts').fetchone()[0], "
                "'officer_reviews': c.execute('SELECT COUNT(*) FROM officer_reviews').fetchone()[0], "
                "'audit_events': c.execute('SELECT COUNT(*) FROM audit_events').fetchone()[0]}))",
            ],
            env=os.environ.copy(),
            capture_output=True,
            text=True,
            check=True,
        )
        restarted = json.loads(sub.stdout)
        assert restarted["user_version"] == 3
        assert restarted["complaints"] == counts_before["complaints"]
        assert restarted["artifacts"] == counts_before["artifacts"]
        assert restarted["officer_reviews"] == counts_before["officer_reviews"]
        assert restarted["audit_events"] == counts_before["audit_events"]

        # Backup copy -> mutate live temp DB -> restore backup to third DB
        backup_path = temp / "backup.sqlite3"
        shutil.copy2(config.DB_PATH, backup_path)
        backup_sha = hashlib.sha256(backup_path.read_bytes()).hexdigest()
        with sqlite3.connect(config.DB_PATH) as conn:
            conn.execute(
                "INSERT INTO complaints (complaint_ref, description, source, status, created_at) VALUES ('MUTATE-1', 'x', 'manual', 'pending', ?)",
                (datetime.now(UTC).replace(tzinfo=None).isoformat(sep=" "),),
            )
            conn.commit()
        restored_path = temp / "restored.sqlite3"
        shutil.copy2(backup_path, restored_path)
        assert hashlib.sha256(restored_path.read_bytes()).hexdigest() == backup_sha
        with sqlite3.connect(restored_path) as conn:
            restored_complaints = conn.execute("SELECT COUNT(*) FROM complaints").fetchone()[0]
        assert restored_complaints == counts_before["complaints"]
        report["db_reliability"] = {
            "counts_before": counts_before,
            "subprocess_restart_match": True,
            "backup_restore_sha_match": True,
            "restored_complaints": restored_complaints,
        }

        # --- 7. Mock-Ollama contract & resilience checks (NOT live tn-cyber-ai) ---
        mode_ref = {"mode": "ok"}
        mock_srv = make_mock_ollama(mode_ref)
        mock_port = mock_srv.server_address[1]
        prev_env = {k: os.environ.get(k) for k in ("TN_OLLAMA_ENABLED", "TN_OLLAMA_PORT", "TN_OLLAMA_MODEL", "TN_OLLAMA_TIMEOUT", "TN_OLLAMA_KEEP_ALIVE")}
        ollama_contracts = {}
        try:
            os.environ["TN_OLLAMA_ENABLED"] = "1"
            os.environ["TN_OLLAMA_PORT"] = str(mock_port)
            os.environ["TN_OLLAMA_MODEL"] = "tn-cyber-ai"
            os.environ["TN_OLLAMA_KEEP_ALIVE"] = "0"
            os.environ["TN_OLLAMA_TIMEOUT"] = "1"
            sample_text = Text(text="Urgent! Share OTP now at https://case1.example/login")
            for case_name, expected_mode, expected_reason in (
                ("ok", "ollama", None),
                ("down", "fallback", "unavailable"),
                ("timeout", "fallback", "timeout"),
                ("invalid_json", "fallback", "invalid_json"),
                ("invalid_schema", "fallback", "invalid_schema"),
                ("hallucinated", "fallback", "ungrounded_indicator"),
                ("truncated", "fallback", "truncated_response"),
            ):
                mode_ref["mode"] = case_name
                res = infer(sample_text)
                assert res.mode == expected_mode and res.fallback_reason == expected_reason, (case_name, res.mode, res.fallback_reason)
                ollama_contracts[case_name] = {"mode": res.mode, "reason": res.fallback_reason, "json_valid": res.json_valid}
        finally:
            mock_srv.shutdown()
            mock_srv.server_close()
            for k, v in prev_env.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v
        report["mock_ollama_contracts"] = ollama_contracts

        # --- 8. 12-case multilingual intelligence accuracy evaluation (4 EN / 4 TA / 4 Tanglish) ---
        base_fixtures = json.loads((BASE_DIR / "tests" / "multilingual.json").read_text(encoding="utf-8-sig"))
        extra_fixtures = [
            {
                "lang": "English",
                "text": "Urgent refund link https://dup.example/pay and https://dup.example/pay email support@dup.example ip 192.0.2.44",
                "expected": {"url": "https://dup.example/pay", "email": "support@dup.example"},
                "category": "payment",
                "flags": ["urgency"],
                "concept": "refund|payment",
            },
            {
                "lang": "English",
                "text": "Please verify your bank account login password immediately at http://verify.example/auth.",
                "expected": {"url": "http://verify.example/auth"},
                "category": "phishing",
                "flags": ["urgency"],
                "concept": "verify|password|login",
            },
            {
                "lang": "Tamil",
                "text": "முதலீடு செய்தால் இரட்டிப்பு பணம் தருவதாகக் கூறி https://invest-ta.example/join மற்றும் pay1@oksbi கொடுத்தனர்.",
                "expected": {"url": "https://invest-ta.example/join", "upi": "pay1@oksbi"},
                "category": "investment",
                "flags": [],
                "concept": "முதலீடு|invest",
            },
            {
                "lang": "Tamil",
                "text": "கடவுச்சொல் உடனே அனுப்பவும் இல்லையெனில் கணக்கு மூடப்படும். help-ta@example.test 9000000099",
                "expected": {"email": "help-ta@example.test", "phone": "9000000099"},
                "category": "phishing",
                "flags": ["urgency", "credential_request"],
                "concept": "கடவுச்சொல்|password",
            },
            {
                "lang": "Tanglish",
                "text": "Udane OTP share pannunga ilana account block. https://tg-bank.example/otp demo9@axl",
                "expected": {"url": "https://tg-bank.example/otp", "upi": "demo9@axl"},
                "category": "phishing",
                "flags": ["urgency", "credential_request"],
                "concept": "OTP",
            },
            {
                "lang": "Tanglish",
                "text": "Part time job ku munpanam payment anupunga. 9000000088 tgpay@paytm",
                "expected": {"phone": "9000000088", "upi": "tgpay@paytm"},
                "category": "payment",
                "flags": ["advance_fee"],
                "concept": "munpanam|payment",
            },
        ]
        dataset = base_fixtures + extra_fixtures
        extractor = ExtractionAgent()
        eval_types = {"url", "email", "phone", "upi"}
        ind_c = Counter()
        flag_c = Counter()
        cat_ok = 0
        per_lang: dict[str, dict] = {}

        for item in dataset:
            extracted = {x["value"] for x in extractor.extract(item["text"]) if x["indicator_type"] in eval_types}
            gold = set(item["expected"].values())
            s = fallback(item["text"])
            tp = len(gold & extracted)
            fp = len(extracted - gold)
            fn = len(gold - extracted)
            ftp = len(set(s.flags) & set(item["flags"]))
            ffp = len(set(s.flags) - set(item["flags"]))
            ffn = len(set(item["flags"]) - set(s.flags))
            ck = int(s.category == item["category"])
            ind_c.update(tp=tp, fp=fp, fn=fn)
            flag_c.update(tp=ftp, fp=ffp, fn=ffn)
            cat_ok += ck
            lg = per_lang.setdefault(item["lang"], {"n": 0, "tp": 0, "fp": 0, "fn": 0, "cat_ok": 0})
            lg["n"] += 1
            lg["tp"] += tp
            lg["fp"] += fp
            lg["fn"] += fn
            lg["cat_ok"] += ck

        # Duplicate & normalization check
        dup_out = extractor.extract("Visit HTTPS://DUP.EXAMPLE/pay and https://dup.example/pay")
        dup_urls = [x for x in dup_out if x["indicator_type"] == "url"]
        report["intelligence_eval"] = {
            "sample_size": len(dataset),
            "indicator_extraction": f1_stats(ind_c["tp"], ind_c["fp"], ind_c["fn"]),
            "deterministic_flags": f1_stats(flag_c["tp"], flag_c["fp"], flag_c["fn"]),
            "deterministic_category_accuracy": round(cat_ok / len(dataset), 4),
            "per_language": {
                k: {**f1_stats(v["tp"], v["fp"], v["fn"]), "n": v["n"], "cat_ok": v["cat_ok"]}
                for k, v in per_lang.items()
            },
            "duplicate_url_count_after_dedupe": len(dup_urls),
        }

        report["ram_end"] = dict(zip(("total_mb", "free_mb", "load_pct"), ram_mb()))
        print(json.dumps(report, indent=2))
        return 0
    finally:
        engine.dispose()
        shutil.rmtree(temp, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
