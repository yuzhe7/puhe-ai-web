# -*- coding: utf-8 -*-
"""Persistent Python worker for Puhe Chengchanjiao.

Reads one JSON request per line on stdin and writes one JSON response per line on stdout:
  request : {"id": str, "op": "docx" | "xlsx", "data"?: object, "b64"?: str}
  response: {"id": str, "ok": true, "b64"?: str, "result"?: object} | {"id": str, "ok": false, "error": str}

Pre-imports python-docx and openpyxl once, eliminating per-request interpreter cold start.
Runs with UTF-8 stdin/stdout regardless of the Windows system locale.
"""
import base64
import contextlib
import io
import json
import os
import sys
import traceback

sys.stdin.reconfigure(encoding="utf-8")
sys.stdout.reconfigure(encoding="utf-8")

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from make_prescription_docx import build_docx  # noqa: E402
from parse_jobs_xlsx import parse_xlsx  # noqa: E402


def handle(req):
    op = req.get("op")
    if op == "docx":
        buf = io.BytesIO()
        # python-docx / openpyxl must never write noise into the stdout JSONL protocol.
        with contextlib.redirect_stdout(io.StringIO()):
            build_docx(req["data"], buf)
        return {"id": req["id"], "ok": True, "b64": base64.b64encode(buf.getvalue()).decode("ascii")}
    if op == "xlsx":
        raw = base64.b64decode(req["b64"])
        with contextlib.redirect_stdout(io.StringIO()):
            result = parse_xlsx(io.BytesIO(raw))
        return {"id": req["id"], "ok": True, "result": result}
    raise ValueError(f"unsupported op: {op!r}")


def main():
    # Ready handshake line lets the parent know pre-imports succeeded.
    sys.stdout.write(json.dumps({"ready": True}) + "\n")
    sys.stdout.flush()
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req_id = None
        try:
            req = json.loads(line)
            req_id = req.get("id")
            res = handle(req)
        except Exception as exc:  # keep worker alive across bad requests
            res = {"id": req_id, "ok": False, "error": str(exc), "trace": traceback.format_exc(limit=4)}
        sys.stdout.write(json.dumps(res, ensure_ascii=False) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
