"""Save the previous month's 05:58 and post-cutoff Delicloud reports."""
import argparse
import asyncio
from datetime import datetime, timedelta
import fcntl
import json
import os
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile

from render_month_review import CHINA, render_review

JOB = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(JOB))
from attendance_scope import filter_report
from delicloud_month_report import (  # noqa: E402
    API_URL, PAGE_KEYS, SIZE_KEYS, as_int, async_playwright, find_key,
    load_session, make_page_body, parse_response, rows_from,
)

ARCHIVE = Path(os.environ.get("DELICLOUD_OUTPUT_DIR", Path.home() / "delicloud-reports")) / "monthly-archive"
PAGE = ARCHIVE.parent / "monthly-review.html"


async def fetch_month(first, last):
    session = load_session(JOB / "browser-profile")
    if session is None:
        raise RuntimeError("Delicloud saved session unavailable")
    template, headers = session
    start_key = next(key for key in ("start_date", "startDate") if key in template)
    end_key = next(key for key in ("end_date", "endDate") if key in template)
    start, end = first.strftime("%Y%m%d"), last.strftime("%Y%m%d")
    template.update({start_key: start, end_key: end})
    page_key = find_key(template, PAGE_KEYS) or "page"
    size_key = find_key(template, SIZE_KEYS)
    page = 0 if as_int(template.get(page_key)) == 0 else 1
    rows = []
    ids = set()
    async with async_playwright() as playwright:
        api = await playwright.request.new_context(extra_http_headers=headers, timeout=15000)
        try:
            total = None
            while total is None or len(rows) < total:
                response = await api.post(API_URL, data=make_page_body(template, page_key, page, size_key, None))
                if not response.ok:
                    raise RuntimeError(f"Delicloud report request returned HTTP {response.status}")
                batch, reported_total = rows_from(await parse_response(response))
                if total is None:
                    total = reported_total
                if total is None or reported_total != total or not batch:
                    raise RuntimeError("Delicloud report pagination returned an incomplete result")
                for member in batch:
                    member_id = str(member["member_id"])
                    if member_id in ids:
                        raise RuntimeError("Delicloud report repeated a member across pages")
                    ids.add(member_id)
                    rows.append(member)
                page += 1
        finally:
            await api.dispose()
    if not rows or len(rows) != total:
        raise RuntimeError("Delicloud report row count did not match")
    return {"fetched_at": datetime.now(CHINA).isoformat(timespec="seconds"), "start": start, "end": end, "rows": rows}


def write_atomic(path, content):
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as file:
        temporary = Path(file.name)
        try:
            file.write(content)
            file.flush()
            os.fsync(file.fileno())
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


def run(stage):
    ARCHIVE.mkdir(mode=0o700, exist_ok=True)
    with (ARCHIVE / ".lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        now = datetime.now(CHINA)
        month_start = now.replace(day=1, hour=6, minute=0, second=0, microsecond=0)
        if stage == "snapshot" and (now.day != 1 or now >= month_start):
            print("05:58 snapshot window has closed")
            return
        if stage == "final" and now < month_start:
            print("The last attendance day closes at 06:00")
            return
        last = month_start.date() - timedelta(days=1)
        first = last.replace(day=1)
        month = first.strftime("%Y-%m")
        suffix = ".0558.json" if stage == "snapshot" else ".json"
        destination = ARCHIVE / (month + suffix)
        exists = destination.exists()
        if exists:
            source = json.loads(destination.read_text(encoding="utf-8"))
        else:
            source = asyncio.run(fetch_month(first, last))
        raw = filter_report(source)
        html = render_review(raw)
        if not exists or raw is not source:
            write_atomic(destination, json.dumps(raw, ensure_ascii=False, separators=(",", ":")))
        if stage == "final":
            write_atomic(PAGE, html)
        print(f"Monthly review {month} {stage}: {len(raw['rows'])} members, captured {raw['fetched_at']}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=("snapshot", "final"))
    run(parser.parse_args().stage)
