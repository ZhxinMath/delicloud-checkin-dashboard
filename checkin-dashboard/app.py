#!/usr/bin/env python3
from pathlib import Path
from datetime import datetime, timedelta
import json
import os
import sys
import threading
from flask import Flask, jsonify, request, send_from_directory
from web_auth import AuthManager

BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR.parent))
from attendance_scope import filter_report
REPORT_DIR = Path(os.environ.get("DELICLOUD_OUTPUT_DIR", Path.home() / "delicloud-reports")).resolve()
app = Flask(__name__, static_folder=None)
auth = AuthManager()
refresh_lock = threading.Lock()

def latest_report():
    reports = sorted(REPORT_DIR.glob("month-report-*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
    return reports[0] if reports else None

@app.get("/")
def index():
    response = send_from_directory(BASE_DIR, "index.html")
    response.headers["Cache-Control"] = "no-store, must-revalidate"
    return response

@app.get("/monthly-review.html")
def monthly_review():
    if not (REPORT_DIR / "monthly-review.html").is_file():
        return "月度回顾将在生成后可用。", 404, {"Cache-Control": "no-store"}
    response = send_from_directory(REPORT_DIR, "monthly-review.html")
    response.headers["Cache-Control"] = "no-store, must-revalidate"
    return response

@app.get("/pi")
@app.get("/pi.html")
def pi_dashboard():
    response = send_from_directory(BASE_DIR, "pi.html")
    response.headers["Cache-Control"] = "no-store, must-revalidate"
    return response

def report_response(path):
    response = jsonify(filter_report(json.loads(path.read_text(encoding="utf-8"))))
    response.headers["Cache-Control"] = "no-store, must-revalidate"
    return response

@app.get("/api/report")
def report():
    path = latest_report()
    if path is None:
        return jsonify({"error": "暂无月报数据"}), 503
    response = report_response(path)
    return response

@app.get("/api/report/previous")
def previous_report():
    current = latest_report()
    if current is None:
        return jsonify({"error": "暂无当前月报数据"}), 404
    try:
        current_day = datetime.strptime(current.stem.removeprefix("month-report-"), "%Y-%m-%d").date()
    except ValueError:
        return jsonify({"error": "当前月报文件名无法解析日期"}), 500
    baseline_day = current_day - timedelta(days=1)
    path = REPORT_DIR / "history" / f"month-report-{baseline_day.isoformat()}-1000.json"
    if not path.exists():
        return jsonify({"error": f"暂无 {baseline_day.isoformat()} 10:00 的基准快照"}), 404
    response = report_response(path)
    response.headers["X-Rank-Baseline"] = f"{baseline_day.isoformat()} 10:00"
    return response

@app.get("/api/auth/status")
def auth_status():
    return jsonify(auth.snapshot())

@app.post("/api/auth/start")
def auth_start():
    if not auth.start():
        return jsonify(auth.snapshot()), 409
    return jsonify(auth.snapshot()), 202

@app.post("/api/auth/verify")
def auth_verify():
    payload = request.get_json(silent=True) or {}
    try:
        accepted = auth.verify(payload.get("code", ""))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    if not accepted:
        return jsonify(auth.snapshot()), 409
    return jsonify(auth.snapshot()), 202

@app.post("/api/refresh")
def refresh():
    if not refresh_lock.acquire(blocking=False):
        return jsonify({"ok": False, "message": "刷新任务正在运行", **auth.snapshot()}), 409
    try:
        ok, message = auth.refresh_report()
        status = 200 if ok else (401 if auth.snapshot().get("status") == "auth_required" else 500)
        return jsonify({"ok": ok, "message": message, **auth.snapshot()}), status
    finally:
        refresh_lock.release()

@app.get("/healthz")
def healthz():
    path = latest_report()
    return jsonify({"status": "ok", "report": path.name if path else None, **auth.snapshot()})

if __name__ == "__main__":
    app.run(host=os.environ.get("DELICLOUD_BIND", "127.0.0.1"), port=1075, debug=False, threaded=True)
