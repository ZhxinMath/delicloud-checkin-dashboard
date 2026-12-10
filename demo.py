"""Generate fictional attendance data for the leaderboard and monthly review."""
from datetime import datetime, timedelta
import json
import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).parent / "monthly-review"))
from render_month_review import CHINA


def report(first, last):
    rows = []
    for member, offset in [("示例成员甲", 0), ("示例成员乙", 1), ("示例成员丙", 2)]:
        month_days = []
        hours = 0
        day = first
        while day <= last:
            records = []
            workday = day.weekday() < 5
            if workday and (day.day + offset) % 7:
                start = datetime(day.year, day.month, day.day, 9, (day.day * 7) % 50, tzinfo=CHINA)
                duration = 7 + (day.day + offset) % 4
                if (day.day + offset) % 13 == 0:
                    duration = 17
                records.append({"checkin_time": int(start.timestamp() * 1000)})
                if (day.day + offset) % 9:
                    records.append({"checkin_time": int((start + timedelta(hours=duration)).timestamp() * 1000)})
                    hours += duration
            month_days.append({"checkin_date": day.strftime("%Y%m%d"), "workday": workday, "month_day_data": records})
            day += timedelta(days=1)
        rows.append({"member_name": member, "working_time": hours, "month_days": month_days})
    return {
        "start": first.strftime("%Y%m%d"), "end": last.strftime("%Y%m%d"),
        "fetched_at": datetime.combine(last, datetime.min.time(), CHINA).replace(hour=23).isoformat(timespec="seconds"),
        "rows": rows,
    }


if __name__ == "__main__":
    folder = Path(os.environ.get("DELICLOUD_OUTPUT_DIR", ".demo-reports"))
    folder.mkdir(parents=True, exist_ok=True)
    today = datetime.now(CHINA).date()
    previous = today.replace(day=1) - timedelta(days=1)
    archive = folder / "monthly-archive"
    archive.mkdir(exist_ok=True)
    closed = report(previous.replace(day=1), previous)
    closed["fetched_at"] = datetime.combine(today.replace(day=1), datetime.min.time(), CHINA).replace(hour=6, minute=5).isoformat()
    (archive / f"{previous:%Y-%m}.json").write_text(json.dumps(closed, ensure_ascii=False), encoding="utf-8")
    (folder / f"month-report-{today.isoformat()}.json").write_text(
        json.dumps(report(today.replace(day=1), today), ensure_ascii=False), encoding="utf-8"
    )
    print(f"Fictional reports written to {folder}")
