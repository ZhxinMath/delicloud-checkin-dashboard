#!/usr/bin/env python3
from pathlib import Path
from datetime import datetime, timedelta
import json
import os
import re
import sys
import threading
from urllib.parse import urlsplit
from flask import Flask, Response, abort, jsonify, request, send_from_directory
from achievement_eggs import current_eggs
from web_auth import AuthManager

BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR.parent))
from attendance_scope import EXCLUDED_NAMES, filter_report
sys.path.insert(0, str(BASE_DIR.parent / "monthly-review"))
from render_month_review import render_review
REPORT_DIR = Path(os.environ.get("DELICLOUD_OUTPUT_DIR", Path.home() / "delicloud-reports")).resolve()
app = Flask(__name__, static_folder=None)
auth = AuthManager()
refresh_lock = threading.Lock()

def achievement_source(entry):
    source = entry.get("source")
    if not isinstance(source, dict):
        return None
    game = source.get("game")
    if not isinstance(game, str) or not game.strip():
        return None
    result = {"game": game}
    for field in ("achievement_url", "image_url"):
        value = source.get(field)
        if not isinstance(value, str):
            continue
        try:
            url = urlsplit(value)
            if url.scheme == "https" and url.hostname:
                result[field] = value
        except ValueError:
            continue
    return result


def load_achievement_pack(directory):
    """Read local names and images. A missing or incomplete catalog uses the built-in theme."""
    try:
        directory = directory.resolve()
        catalog = json.loads((directory / "catalog.json").read_text(encoding="utf-8"))
        if not isinstance(catalog, dict):
            return {}
        pack = {}
        for key, entry in catalog.items():
            name = entry["name"]
            image = (directory / entry["image"]).resolve()
            if (
                not isinstance(name, str)
                or not name.strip()
                or not image.is_relative_to(directory)
                or image.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}
                or not image.is_file()
            ):
                return {}
            pack[key] = (name, image, achievement_source(entry))
        return pack
    except (OSError, ValueError, RuntimeError, TypeError, KeyError):
        return {}


pack_directory = Path(os.environ.get(
    "DELICLOUD_ACHIEVEMENT_PACK", BASE_DIR.parent / "private-assets" / "achievement-artwork"
)).expanduser()
achievement_pack = load_achievement_pack(pack_directory)
achievement_images = tuple(image for _, image, _ in achievement_pack.values())
achievement_theme = {
    key: {"name": name, "image": f"/achievements/local/{number}", "source": source}
    for number, (key, (name, _, source)) in enumerate(achievement_pack.items(), start=1)
}
ACHIEVEMENT_LIBRARY = BASE_DIR.parent / "private-assets" / "achievement-library"


def latest_report():
    reports = sorted(REPORT_DIR.glob("month-report-*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
    return reports[0] if reports else None

@app.get("/")
def index():
    encoded = json.dumps(sorted(EXCLUDED_NAMES), ensure_ascii=True).replace("<", r"\u003c")
    html = (BASE_DIR / "index.html").read_text(encoding="utf-8")
    if (ACHIEVEMENT_LIBRARY / "index.html").is_file():
        link = '<a class="manual-refresh review-entry" href="/achievement-library/">成就库 ↗</a>'
        html = html.replace("<!-- ACHIEVEMENT_LIBRARY_LINK -->", link)
    return html.replace("/* EXCLUDED_NAMES */ []", encoded), 200, {"Cache-Control": "no-store, must-revalidate"}


@app.get("/achievement-library/")
def achievement_library_page():
    response = send_from_directory(ACHIEVEMENT_LIBRARY, "index.html")
    response.headers["Cache-Control"] = "private, no-store"
    return response


@app.get("/achievement-library/icons/<filename>")
def achievement_library_icon(filename):
    if not re.fullmatch(r"[0-9]+-[0-9a-f]{40}\.jpg", filename):
        abort(404)
    response = send_from_directory(ACHIEVEMENT_LIBRARY / "icons", filename)
    response.headers["Cache-Control"] = "private, no-store"
    return response


@app.get("/achievements/<filename>")
def achievement_asset(filename):
    if filename not in {"achievements.css", "achievements.js"}:
        abort(404)
    if filename == "achievements.js" and achievement_theme:
        theme = json.dumps(achievement_theme, ensure_ascii=True)
        script = (BASE_DIR / "achievements" / filename).read_text(encoding="utf-8")
        return Response(
            f"window.checkinAchievementTheme = {theme};\n{script}",
            mimetype="text/javascript",
            headers={"Cache-Control": "private, no-store"},
        )
    return send_from_directory(BASE_DIR / "achievements", filename, max_age=0)


@app.get("/achievements/local/<int:image_id>")
def local_achievement_image(image_id):
    if not 1 <= image_id <= len(achievement_images):
        abort(404)
    image = achievement_images[image_id - 1]
    response = send_from_directory(image.parent, image.name)
    response.headers["Cache-Control"] = "private, no-store"
    return response

@app.get("/pi")
@app.get("/pi.html")
def pi_dashboard():
    response = send_from_directory(BASE_DIR, "pi.html")
    response.headers["Cache-Control"] = "no-store, must-revalidate"
    return response

def include_all():
    return request.args.get("include_all") == "1"


def archived_months():
    return sorted((REPORT_DIR / "monthly-archive").glob("[0-9][0-9][0-9][0-9]-[0-9][0-9].json"))


@app.get("/api/achievement-history")
def achievement_history():
    reports = []
    for path in archived_months():
        report = json.loads(path.read_text(encoding="utf-8"))
        if not include_all():
            report = filter_report(report)
        rows = []
        for member in report["rows"]:
            row = {field: member[field] for field in (
                "member_name", "name", "working_time", "workday_hours"
            ) if field in member}
            if member.get("member_id") is not None:
                row["member_id"] = str(member["member_id"])
            if "events" in member:
                row["events"] = [{field: event[field] for field in ("day", "hour", "ts") if field in event}
                                 for event in member["events"]]
            row["month_days"] = [
                {**{field: day[field] for field in ("checkin_date", "date", "workday", "punches") if field in day},
                 "month_day_data": [{"checkin_time": punch.get("checkin_time")} for punch in day.get("month_day_data", [])]}
                for day in member.get("month_days", [])
            ]
            rows.append(row)
        reports.append({"start": path.stem + "-01", "fetched_at": report["fetched_at"],
                        "workdays": report.get("workdays", {}), "rows": rows})
    response = jsonify(reports)
    response.headers["Cache-Control"] = "private, no-store"
    return response


def report_response(path, *, baseline=False):
    report = json.loads(path.read_text(encoding="utf-8"))
    filtered = filter_report(report)
    if baseline and include_all() and EXCLUDED_NAMES and filtered is report:
        response = jsonify({"error": "基准快照缺少全部成员的数据"})
        response.status_code = 404
    else:
        payload = report if include_all() else filtered
        if not baseline:
            payload = {**payload, 'achievement_eggs': current_eggs(payload)}
        response = jsonify(payload)
    response.headers["Cache-Control"] = "no-store, must-revalidate"
    return response


@app.get("/monthly-review.html")
def monthly_review():
    path = max(archived_months(), default=None)
    if path is None:
        return "暂无月度回顾。", 404, {"Cache-Control": "no-store"}
    report = json.loads(path.read_text(encoding="utf-8"))
    html = render_review(report if include_all() else filter_report(report))
    return html, 200, {"Cache-Control": "no-store, must-revalidate"}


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
    response = report_response(path, baseline=True)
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
