"""Render the dashboard template from a full, explicitly dated Delicloud report."""
from calendar import monthrange
from datetime import date, datetime, timedelta, timezone
import json
from pathlib import Path

CHINA = timezone(timedelta(hours=8))
TEMPLATE = Path(__file__).with_name("monthly-review-template.html")


def summarize(raw):
    first = datetime.strptime(raw["start"], "%Y%m%d").date()
    length = monthrange(first.year, first.month)[1]
    last = first.replace(day=length)
    if first.day != 1 or raw["end"] != last.strftime("%Y%m%d"):
        raise ValueError("Expected a complete calendar month")

    days = [date(first.year, first.month, number) for number in range(1, length + 1)]
    calendar = {
        day.strftime("%Y%m%d"): {
            "key": day.strftime("%Y%m%d"), "date": day.strftime("%m/%d"),
            "day": "一二三四五六日"[day.weekday()], "workday": True,
            "records": 0, "active": 0, "complete": 0, "minuteTotal": 0,
            "histogram": [0] * 24,
        }
        for day in days
    }
    members = raw["rows"]
    if not members:
        raise ValueError("Monthly report has no members")
    for member in members:
        reported = {day["checkin_date"]: day for day in member["month_days"]}
        if not calendar.keys() <= reported.keys():
            raise ValueError("The report is missing days in the requested month")
        for key, day in calendar.items():
            day["workday"] = day["workday"] and reported[key]["workday"] is not False

    ranking = []
    team_workday_minutes = 0
    for member in members:
        groups = {key: [] for key in calendar}
        for source_day in member["month_days"]:
            for punch in source_day["month_day_data"]:
                stamp = datetime.fromtimestamp(int(punch["checkin_time"]) / 1000, CHINA)
                shifted = stamp - timedelta(hours=6)
                key = shifted.strftime("%Y%m%d")
                if key in groups:
                    midnight = shifted.replace(hour=0, minute=0, second=0, microsecond=0)
                    groups[key].append((stamp - midnight).total_seconds() / 60)

        clock = []
        valid_days = 0
        workday_minutes = 0
        for key, minutes in groups.items():
            day = calendar[key]
            count = len(minutes)
            day["records"] += count
            day["active"] += count > 0
            day["complete"] += count >= 2
            for minute in minutes:
                day["minuteTotal"] += minute
                day["histogram"][int(minute // 60) - 6] += 1
            if count >= 2:
                start, end = min(minutes), max(minutes)
                clock.append([round(start, 4), round(end, 4)])
                if day["workday"] and day["day"] not in ("六", "日"):
                    valid_days += 1
                    workday_minutes += end - start
            else:
                clock.append([round(minutes[0], 4)] if minutes else None)

        team_workday_minutes += workday_minutes
        ranking.append({
            "name": member["member_name"], "member_id": str(member["member_id"]) if member.get("member_id") is not None else None,
            "hours": float(member["working_time"] or 0),
            "days": {key: len(minutes) for key, minutes in groups.items()},
            "validDays": valid_days, "average": workday_minutes / 60 / valid_days if valid_days else 0,
            "clock": clock,
        })

    ranking.sort(key=lambda row: (-row["hours"], -row["validDays"]))
    valid_days = sum(row["validDays"] for row in ranking)
    return {
        "fetched_at": raw["fetched_at"],
        "month": first.month,
        "members": len(ranking),
        "active_members": sum(any(row["days"].values()) for row in ranking),
        "total_hours": round(sum(row["hours"] for row in ranking), 2),
        "valid_days": valid_days,
        "workday_average": team_workday_minutes / 60 / valid_days if valid_days else 0,
        "calendar": list(calendar.values()),
        "ranking": ranking,
    }


def render_review(raw):
    report = summarize(raw)
    first = datetime.strptime(raw["start"], "%Y%m%d").date()
    end = len(report["calendar"])
    encoded = json.dumps(report, ensure_ascii=False, separators=(",", ":"), allow_nan=False).replace("<", r"\u003c")
    template = TEMPLATE.read_text(encoding="utf-8")
    for token, value in {
        "@YEAR@": str(first.year), "@MONTH@": str(first.month), "@MM@": f"{first.month:02}",
        "@LAST_DAY@": str(end),
    }.items():
        template = template.replace(token, value)
    return template.replace("/* REPORT_DATA */", encoded)
