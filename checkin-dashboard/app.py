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


VALID_SKINS = {
    "editorial", "nordic", "matcha", "sakura", "latte", "mint", "lavender", "eink", "porcelain", "apricot", "stardew", "animal", "hairline", "shinchan", "apex-bone",
    "tactical", "classic", "cyberpunk", "forest", "sunset", "dracula", "obsidian", "aurora", "matrix", "tokyo", "persona5", "blueprint", "zelda", "apex",
}
LIGHT_SKINS = {"editorial", "nordic", "matcha", "sakura", "latte", "mint", "lavender", "eink", "porcelain", "apricot", "stardew", "animal", "hairline", "shinchan", "apex-bone"}
DARK_SKINS = VALID_SKINS - LIGHT_SKINS
SKIN_ARCH = {
    "editorial": "editorial", "matcha": "editorial", "porcelain": "editorial",
    "sakura": "editorial", "latte": "editorial", "apricot": "editorial",
    "eink": "eink",
    "stardew": "pixel",
    "animal": "island",
    "shinchan": "crayon",
    "hairline": "hairline", "blueprint": "hairline",
    "nordic": "glass", "mint": "glass", "lavender": "glass", "aurora": "glass", "classic": "glass",
    "tactical": "tactical", "cyberpunk": "tactical",
    "matrix": "matrix",
    "obsidian": "obsidian", "sunset": "obsidian", "dracula": "obsidian", "tokyo": "obsidian", "forest": "obsidian",
    "persona5": "phantom",
    "zelda": "hyrule",
    "apex": "apex", "apex-bone": "apex",
}
DEFAULT_SKIN = "editorial"


def current_skin():
    if request.cookies.get("checkin_skin_auto") == "1":
        bj_hour = (datetime.utcnow() + timedelta(hours=8)).hour
        if 7 <= bj_hour < 19:
            day_skin = request.cookies.get("checkin_skin_day", "editorial")
            return day_skin if day_skin in LIGHT_SKINS else "editorial"
        night_skin = request.cookies.get("checkin_skin_night", "tactical")
        return night_skin if night_skin in DARK_SKINS else "tactical"
    skin = request.cookies.get("checkin_skin", DEFAULT_SKIN)
    return skin if skin in VALID_SKINS else DEFAULT_SKIN


def inject_skin_assets(html):
    skin = current_skin()
    mode = "light" if skin in LIGHT_SKINS else "dark"
    arch = SKIN_ARCH.get(skin, "glass")
    html = re.sub(
        r"<html\b([^>]*)>",
        lambda m: f'<html{m.group(1)} data-skin="{skin}" data-skin-mode="{mode}" data-skin-arch="{arch}">' if "data-skin=" not in m.group(1) else m.group(0),
        html,
        count=1,
    )
    head_tags = (
        '<link rel="stylesheet" href="/skins/skins.css?v=37">\n'
        '<script src="/skins/skins.js?v=37"></script>'
    )
    if "</head>" in html and "/skins/skins.css" not in html:
        html = html.replace("</head>", head_tags + "\n</head>", 1)
    return html


def enhance_achievement_library(html):
    html = re.sub(r'\s*<a href="/" class="back">[^<]*</a>', "", html, count=1)
    reset_btn = '<button type="button" id="libResetFilters" class="lib-reset-btn" hidden>重置筛选</button>'
    if 'id="search"' in html and 'id="libResetFilters"' not in html:
        html = re.sub(
            r'(<input[^>]*id="search"[^>]*>)',
            r'\1\n    ' + reset_btn,
            html,
            count=1,
        )
    reset_js = """<script>
(function(){
  const btn = document.getElementById('libResetFilters');
  if (!btn) return;
  const ids = ['status', 'category', 'difficulty', 'game', 'search'];
  const scopeBtns = Array.from(document.querySelectorAll('button[data-scope]'));
  function isFiltered() {
    const activeScope = document.querySelector('button[data-scope][aria-pressed="true"]');
    if (activeScope && activeScope.getAttribute('data-scope')) return true;
    return ids.some(id => { const el = document.getElementById(id); return el && el.value.trim() !== ''; });
  }
  function sync() { btn.hidden = !isFiltered(); }
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.addEventListener('change', sync); el.addEventListener('input', sync); }
  });
  scopeBtns.forEach(b => b.addEventListener('click', () => setTimeout(sync, 0)));
  btn.addEventListener('click', () => {
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.value = ''; el.dispatchEvent(new Event(id === 'search' ? 'input' : 'change', { bubbles: true })); }
    });
    const allBtn = document.querySelector('button[data-scope=""]');
    if (allBtn) allBtn.click();
    sync();
  });
  sync();
})();
</script>"""
    if "</body>" in html and "libResetFilters" in html:
        html = html.replace("</body>", reset_js + "\n</body>", 1)
    return html


def patch_review_canvas_theme(html):
    # Wrap Hero + KPIs into .review-top-band and Team Timing + Activity/Highlights/Half-Month into .review-analytics-band for widescreen fit
    html = html.replace('<section class="hero" aria-live="polite">', '<div class="review-top-band"><section class="hero" aria-live="polite">', 1)
    html = html.replace('<section class="panel timing-panel" id="team-timing"', '</div>\n  <div class="review-analytics-band"><section class="panel timing-panel" id="team-timing"', 1)
    html = html.replace('<section class="grid-2">', '<div class="review-side-analytics"><section class="grid-2">', 1)
    html = html.replace('<section class="panel ranking" id="members">', '</div></div>\n  <section class="panel ranking" id="members">', 1)
    # Hide duplicate "← 返回本月榜单" anchor from .jump-links while keeping #dashboardLink in DOM for JS
    html = re.sub(r'<a\b([^>]*>←\s*返回本月榜单</a>)', r'<a hidden\1', html, count=1)
    # Add 1..30 date ticks to monthly heatmap column header
    html = re.sub(
        r'<th>(\d+\s*月每日打卡)</th>',
        r'<th><div>\1</div><div class="heat-th-ticks is-30"><span>1</span><span>5</span><span>10</span><span>15</span><span>20</span><span>25</span><span>30</span></div></th>',
        html,
        count=1,
    )
    # Add 0-hour collapse bar below ranking table
    html = html.replace(
        '<tbody id="rankingBody"></tbody></table></div>',
        '<tbody id="rankingBody"></tbody></table></div><div class="collapse-zero-bar" id="revCollapseZeroBar" hidden><span id="revCollapseZeroText"></span><button id="revCollapseZeroBtn" type="button"></button></div>',
        1,
    )
    html = html.replace(
        "const INK = {start:'#56dcff', end:'#b08fff', single:'#ffcc68', bar:'#7083f5'};",
        "const INK = Object.assign({start:'#56dcff', end:'#b08fff', single:'#ffcc68', bar:'#7083f5'}, window.getCheckinCanvasPalette ? window.getCheckinCanvasPalette() : {});",
        1,
    )
    html = html.replace(
        "ctx.fillStyle = 'rgba(143,166,202,.07)';",
        "const _pal = window.getCheckinCanvasPalette ? window.getCheckinCanvasPalette() : {}; ctx.fillStyle = _pal.shade || 'rgba(143,166,202,.07)';",
        1,
    )
    html = html.replace(
        "ctx.fillStyle = 'rgba(86,220,255,.12)';",
        "ctx.fillStyle = _pal.select || 'rgba(86,220,255,.12)';",
        1,
    )
    html = html.replace(
        "ctx.strokeStyle = 'rgba(157,188,229,.17)';",
        "ctx.strokeStyle = _pal.grid || 'rgba(157,188,229,.17)';",
        1,
    )
    html = html.replace(
        "ctx.fillStyle = '#a3b6d3';",
        "ctx.fillStyle = _pal.text || '#a3b6d3';",
    )
    redraw_hook = r"""renderTeamTiming();
window.addEventListener('checkin-skin-change', () => {
  if (window.getCheckinCanvasPalette) Object.assign(INK, window.getCheckinCanvasPalette());
  renderTeamTiming();
  for (const canvas of charts.keys()) drawTimeChart(canvas);
});
(function(){
  let revHideZero = true;
  const m = document.cookie.match(/(?:^|;\s*)checkin_me=([^;]+)/);
  const meName = m ? decodeURIComponent(m[1]) : '';
  const origRenderRanking = renderRanking;
  function postProcessReviewRows() {
    const tbody = $('rankingBody');
    const bar = $('revCollapseZeroBar');
    if (!tbody || !bar) return;
    const q = (state.query || '').trim();
    const trs = Array.from(tbody.querySelectorAll('tr'));
    let zeroCount = 0;
    trs.forEach(tr => {
      const btn = tr.querySelector('[data-member]');
      const name = btn ? btn.textContent.trim() : '';
      const isMe = !!meName && name === meName;
      tr.classList.toggle('is-me-row', isMe);
      const hoursText = tr.children[2] ? tr.children[2].textContent.trim() : '';
      const hoursVal = parseFloat(hoursText.replace(/,/g, ''));
      const isZero = !isNaN(hoursVal) && hoursVal <= 0;
      if (isZero) zeroCount++;
      tr.hidden = !q && revHideZero && isZero && !isMe;
    });
    if (!q && zeroCount > 0) {
      bar.hidden = false;
      $('revCollapseZeroText').textContent = revHideZero
        ? `已默认折叠 ${zeroCount} 位 0 工时成员`
        : `当前显示全部 ${trs.length} 位成员（含 ${zeroCount} 位 0 工时成员）`;
      $('revCollapseZeroBtn').textContent = revHideZero ? `展开全部 ${zeroCount} 位成员` : '折叠 0 工时成员';
    } else {
      bar.hidden = true;
    }
  }
  renderRanking = function() {
    origRenderRanking();
    postProcessReviewRows();
  };
  $('revCollapseZeroBtn')?.addEventListener('click', () => {
    revHideZero = !revHideZero;
    postProcessReviewRows();
  });
  postProcessReviewRows();
})();"""
    html = html.replace("renderTeamTiming();", redraw_hook, 1)
    return html


@app.get("/skins/<filename>")
def skin_asset(filename):
    allowed = {
        "skins.css", "skins.js",
        "stardew-bg.jpg", "stardew-parchment.jpg",
        "stardew-pixel.woff2", "animal-round.ttf",
        "smiley-sans.woff2", "jetbrains-mono.woff2", "lxgw-wenkai.ttf", "noto-serif-sc.otf",
        "sheikah-bg-dark.png", "HyliaSerif.ttf", "sheikah-symbol.svg",
        "shinchan-bg.jpg", "shinchan-stamp.png", "shinchan-duo.jpg",
        "apex-hero.jpg", "apex-logo.png", "barlow-condensed.woff2",
    }
    if filename not in allowed:
        abort(404)
    cache_age = 604800 if filename.endswith((".jpg", ".png", ".svg", ".woff2", ".ttf", ".otf")) else 0
    return send_from_directory(BASE_DIR / "skins", filename, max_age=cache_age)



@app.get("/me")
@app.get("/me.html")
def me_page():
    html = (BASE_DIR / "me.html").read_text(encoding="utf-8")
    return inject_skin_assets(html), 200, {"Cache-Control": "no-store, must-revalidate"}


@app.get("/")
def index():
    encoded = json.dumps(sorted(EXCLUDED_NAMES), ensure_ascii=True).replace("<", r"\u003c")
    html = (BASE_DIR / "index.html").read_text(encoding="utf-8")
    if (ACHIEVEMENT_LIBRARY / "index.html").is_file():
        link = '<a class="manual-refresh review-entry" href="/achievement-library/">成就库 ↗</a>'
        html = html.replace("<!-- ACHIEVEMENT_LIBRARY_LINK -->", link)
    html = html.replace("/* EXCLUDED_NAMES */ []", encoded)
    return inject_skin_assets(html), 200, {"Cache-Control": "no-store, must-revalidate"}


@app.get("/achievement-library/")
def achievement_library_page():
    html = (ACHIEVEMENT_LIBRARY / "index.html").read_text(encoding="utf-8")
    html = enhance_achievement_library(html)
    return inject_skin_assets(html), 200, {"Cache-Control": "private, no-store"}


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


def inject_month_switcher(html, months, selected_stem):
    options = []
    for p in reversed(months):
        stem = p.stem
        parts = stem.split("-")
        label = f"{parts[0]} 年 {int(parts[1])} 月" if len(parts) == 2 else stem
        sel = ' selected' if stem == selected_stem else ''
        options.append(f'<option value="{stem}"{sel}>📅 {label}</option>')
    switcher = (
        '<select id="monthArchiveSelect" class="month-select" aria-label="切换归档月份">'
        + "".join(options)
        + "</select>"
    )
    html = re.sub(
        r'<span class="period">.*?</span>',
        switcher,
        html,
        count=1,
    )
    js = """<script>
(function(){
  const sel = document.getElementById('monthArchiveSelect');
  if (!sel) return;
  sel.addEventListener('change', () => {
    const params = new URLSearchParams(location.search);
    params.set('month', sel.value);
    location.href = '/monthly-review.html?' + params.toString();
  });
})();
</script>"""
    if "</body>" in html:
        html = html.replace("</body>", js + "\n</body>", 1)
    return html


@app.get("/monthly-review.html")
def monthly_review():
    months = archived_months()
    if not months:
        return "暂无月度回顾。", 404, {"Cache-Control": "no-store"}
    req_month = request.args.get("month", "").strip()
    by_stem = {p.stem: p for p in months}
    path = by_stem.get(req_month) or months[-1]
    report = json.loads(path.read_text(encoding="utf-8"))
    html = render_review(report if include_all() else filter_report(report))
    html = patch_review_canvas_theme(html)
    html = inject_month_switcher(html, months, path.stem)
    return inject_skin_assets(html), 200, {"Cache-Control": "no-store, must-revalidate"}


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

NOTES_FILE = BASE_DIR / "day_notes.json"
NOTES_LOCK = threading.Lock()
VALID_NOTE_STATUSES = {"", "trip", "leave", "remote"}
VALID_NOTE_MOODS = {"", "good", "focus", "tired", "chill"}


def load_day_notes():
    try:
        if NOTES_FILE.is_file():
            data = json.loads(NOTES_FILE.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
    except (OSError, ValueError):
        pass
    return {}


def save_day_notes(data):
    tmp = NOTES_FILE.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(NOTES_FILE)


@app.get("/api/day-notes")
def get_day_notes():
    with NOTES_LOCK:
        data = load_day_notes()
    response = jsonify(data)
    response.headers["Cache-Control"] = "no-store, must-revalidate"
    return response


@app.post("/api/day-notes")
def post_day_notes():
    payload = request.get_json(silent=True) or {}
    member = str(payload.get("member", "")).strip()[:40]
    day = str(payload.get("date", "")).strip()
    status = str(payload.get("status", "")).strip()
    mood = str(payload.get("mood", "")).strip()
    note = str(payload.get("note", "")).strip()[:200]
    if (
        not member
        or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", day)
        or status not in VALID_NOTE_STATUSES
        or mood not in VALID_NOTE_MOODS
    ):
        return jsonify({"error": "参数无效"}), 400
    with NOTES_LOCK:
        data = load_day_notes()
        member_map = data.get(member)
        if not isinstance(member_map, dict):
            member_map = {}
        if not status and not mood and not note:
            member_map.pop(day, None)
        else:
            member_map[day] = {"status": status, "mood": mood, "note": note}
        if member_map:
            data[member] = member_map
        else:
            data.pop(member, None)
        save_day_notes(data)
    return jsonify({"ok": True, "member": member, "date": day, "entry": member_map.get(day)})


@app.get("/healthz")
def healthz():
    path = latest_report()
    return jsonify({"status": "ok", "report": path.name if path else None, **auth.snapshot()})

if __name__ == "__main__":
    app.run(host=os.environ.get("DELICLOUD_BIND", "0.0.0.0"), port=1075, debug=False, threaded=True)
