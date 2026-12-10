from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Callable


BEIJING = timezone(timedelta(hours=8))
DAY_BOUNDARY = timedelta(hours=6)
FIRST_ROTATION = date(2026, 12, 1)


@dataclass(frozen=True)
class Punches:
    name: str
    count: int
    times: tuple[datetime, ...]

    @property
    def complete(self):
        return self.count >= 2

    @property
    def timed_pair(self):
        return len(self.times) >= 2

    @property
    def duration(self):
        return self.times[-1] - self.times[0]


@dataclass(frozen=True)
class Day:
    key: str
    weekday: int
    workday: bool
    closed: bool
    punches: tuple[Punches, ...]


@dataclass(frozen=True)
class Egg:
    title: str
    clue: str
    hint: str
    match: Callable[[Day], list[list[Punches]]]
    time_index: int | None = None


def date_key(value):
    value = str(value or '')
    if len(value) == 8 and value.isascii() and value.isdigit():
        return f'{value[:4]}-{value[4:6]}-{value[6:]}'
    return value


def attendance_day(moment):
    return (moment - DAY_BOUNDARY).date().isoformat()


def punch_time(value):
    try:
        milliseconds = float(value)
        if milliseconds > 0:
            return datetime.fromtimestamp(milliseconds / 1000, BEIJING)
    except (TypeError, ValueError, OverflowError, OSError):
        pass
    return None


def report_snapshot(report, now):
    value = report.get('fetched_at', '')
    try:
        snapshot = datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return now
    if snapshot.tzinfo is None:
        snapshot = snapshot.replace(tzinfo=BEIJING)
    if len(value) == 10:
        snapshot += timedelta(days=1) + DAY_BOUNDARY - timedelta(microseconds=1)
    return min(now, snapshot.astimezone(BEIJING))


def month_days(report, month, now):
    snapshot = report_snapshot(report, now)
    members_by_day = defaultdict(list)
    workdays = {date_key(key): value for key, value in (report.get('workdays') or {}).items()}
    latest_day = attendance_day(snapshot)
    for row in report.get('rows', []):
        name = row.get('member_name') or row.get('name') or '未命名成员'
        by_day = defaultdict(list)

        def record(key, time):
            if key.startswith(month + '-') and key <= latest_day and (time is None or time <= snapshot):
                by_day[key].append(time)

        for event in row.get('events') or []:
            time = punch_time(event.get('ts'))
            key = date_key(event.get('day')) or (attendance_day(time) if time else '')
            record(key, time)
        for day in row.get('month_days') or []:
            key = date_key(day.get('checkin_date') or day.get('date'))
            if day.get('workday') is False or key not in workdays:
                workdays[key] = day.get('workday') is not False
            raw_punches = day.get('month_day_data') or []
            for punch in raw_punches:
                time = punch_time(punch.get('checkin_time'))
                record(attendance_day(time) if time else key, time)
            if not raw_punches:
                try:
                    count = min(2, int(day.get('punches') or 0))
                except (TypeError, ValueError, OverflowError):
                    count = 0
                for _ in range(count):
                    record(key, None)

        for key, times in by_day.items():
            members_by_day[key].append(Punches(name, len(times), tuple(sorted(time for time in times if time is not None))))

    for key, punches in sorted(members_by_day.items()):
        try:
            weekday = date.fromisoformat(key).weekday()
        except ValueError:
            continue
        yield Day(key, weekday, weekday < 5 and workdays.get(key) is not False, key < latest_day, tuple(punches))


def minute_of_day(moment):
    return moment.hour * 60 + moment.minute


def time_between(moment, start, end):
    return start <= minute_of_day(moment) < end


def duration_between(punches, lower, upper):
    return timedelta(minutes=lower) <= punches.duration < timedelta(minutes=upper)


def workday(day):
    return day.workday


def weekend(day):
    return day.weekday in (5, 6)


def group(day_matches, person_matches, minimum=1, *, exact=False):
    def match(day):
        if not day_matches(day):
            return []
        people = [person for person in day.punches if person_matches(person)]
        matched = len(people) == minimum if exact else len(people) >= minimum
        return [people] if matched else []
    return match


def timed(day_matches, person_matches, minimum=1):
    return group(day_matches, lambda person: person.timed_pair and person_matches(person), minimum)


def same_minute(punch_index, minimum, day_matches):
    def match(day):
        groups = defaultdict(list)
        if day_matches(day):
            for person in day.punches:
                if person.timed_pair:
                    time = person.times[punch_index].replace(second=0, microsecond=0)
                    groups[time].append(person)
        return [people for _, people in sorted(groups.items()) if len(people) >= minimum]
    return match


ROTATION = (
    (
        Egg('你也刚下班？', '打卡机以为自己卡住了。', '找两位同事的下班卡。小时和分钟都得对上，秒数随意。',
            same_minute(-1, 2, lambda day: True), time_index=-1),
        Egg('周末电梯满员了', '周末的电梯等来了三位乘客。', '同一个周六或周日，至少三个人各自打齐首末卡。',
            group(weekend, lambda person: person.complete, 3)),
        Egg('打卡机还没醒', '今天是谁先叫醒了谁？', '工作日 08:00 前打下当天第一张卡，再打齐下班卡。',
            timed(workday, lambda person: minute_of_day(person.times[0]) < 8 * 60)),
        Egg('午饭后见', '上午的座位留给了空气。', '工作日首卡落在 12:00 至 13:59，再打齐下班卡。',
            timed(workday, lambda person: time_between(person.times[0], 12 * 60, 14 * 60))),
        Egg('周五准点散会', '周五的钟走得格外团结。', '同一个周五，至少三位打齐首末卡的同事在 17:30 至 18:29 签退。',
            timed(lambda day: day.workday and day.weekday == 4, lambda person: time_between(person.times[-1], 1050, 1110), 3)),
    ),
    (
        Egg('闹钟连上了局域网', '打卡机怀疑大家共用一个闹钟。', '工作日两个人的上班卡落在同一分钟，且当日都打齐卡。',
            same_minute(0, 2, workday), time_index=0),
        Egg('周一开机自检', '周一的第一项工作是确认人来了。', '周一在 08:00 至 08:59 签到，再打齐下班卡。',
            timed(lambda day: day.workday and day.weekday == 0, lambda person: time_between(person.times[0], 480, 540))),
        Egg('恰好八小时', '今天的工时忘了带小数点。', '工作日首末卡相差刚好 8 小时，按分钟算。',
            timed(workday, lambda person: duration_between(person, 480, 481))),
        Egg('星期六早班车', '周末线路真的有早班。', '周六在 09:00 前签到，且当天打齐两张卡。',
            timed(lambda day: day.weekday == 5, lambda person: minute_of_day(person.times[0]) < 540)),
        Egg('下午茶三缺零', '茶还没凉，三个人就到了。', '同一个工作日，至少三个人在 14:00 至 15:59 打首卡，并打齐下班卡。',
            timed(workday, lambda person: time_between(person.times[0], 840, 960), 3)),
    ),
    (
        Egg('打卡机只记得九', '长针回到了原地，短针也很熟悉。', '工作日首卡在 09:00 至 09:59，末卡在 21:00 至 21:59。',
            timed(workday, lambda person: time_between(person.times[0], 540, 600) and time_between(person.times[-1], 1260, 1320))),
        Egg('跨日但没翻篇', '日历翻了页，打卡机还记在上一页。', '当日打齐首末卡，末卡落在次日 00:00 至 05:59。',
            timed(lambda day: True, lambda person: person.times[-1].date().isoformat() != attendance_day(person.times[-1]))),
        Egg('周三中场休息', '日历刚好走到中场。', '周三在 12:00 前签到，首末卡间隔 5 小时至不足 6 小时。',
            timed(lambda day: day.workday and day.weekday == 2,
                  lambda person: minute_of_day(person.times[0]) < 720 and duration_between(person, 300, 360))),
        Egg('周日双人局', '同一台电梯只等到了两个人。', '同一个周日恰好两人打齐首末卡。等这一天结束再确认。',
            group(lambda day: day.weekday == 6 and day.closed,
                  lambda person: person.complete, 2, exact=True)),
        Egg('打卡机收到三封信', '第一封和最后一封之间还有一封。', '同一个工作日至少有三条打卡记录。',
            group(workday, lambda person: person.count >= 3)),
    ),
    (
        Egg('星期二十点档', '两个人赶上了同一档节目。', '同一个周二，至少两位同事在 10:00 至 10:59 签到并打齐当天的卡。',
            timed(lambda day: day.workday and day.weekday == 1, lambda person: time_between(person.times[0], 600, 660), 2)),
        Egg('整点收工', '长针站得笔直。', '工作日末卡正好落在 18:00 这一分钟，且当天打齐卡。',
            timed(workday, lambda person: minute_of_day(person.times[-1]) == 1080)),
        Egg('月底盖章', '日历只剩最后一张纸。', '当月最后一个自然日打齐两张卡，周末也算。',
            group(lambda day: (date.fromisoformat(day.key) + timedelta(days=1)).day == 1, lambda person: person.complete)),
        Egg('今天半场', '打卡机提前放了中场音乐。', '工作日首末卡相差刚好 4 小时，按分钟算。',
            timed(workday, lambda person: duration_between(person, 240, 241))),
        Egg('夜间广播三人组', '夜班频道还挂着三个在线头像。', '同一天至少三位同事在 22:00 后或次日 06:00 前签退，并打齐两张卡。',
            timed(lambda day: True, lambda person: minute_of_day(person.times[-1]) >= 1320 or minute_of_day(person.times[-1]) < 360, 3)),
    ),
)


def current_eggs(report, now=None):
    now = datetime.now(BEIJING) if now is None else now.astimezone(BEIJING)
    month = now.date().isoformat()[:7]
    offset = (now.year - FIRST_ROTATION.year) * 12 + now.month - FIRST_ROTATION.month
    days = list(month_days(report, month, now))
    cards = []
    for egg in ROTATION[offset % len(ROTATION)]:
        team = None
        members = {}
        for day in days:
            for people in egg.match(day):
                evidence = {'title': egg.title, 'day': day.key, 'people': [person.name for person in people]}
                if egg.time_index is not None:
                    evidence['time'] = people[0].times[egg.time_index].replace(second=0, microsecond=0).isoformat()
                team = team or evidence
                for person in people:
                    members.setdefault(person.name, evidence)
        cards.append({'clue': egg.clue, 'hint': egg.hint, 'team': team, 'members': members})
    return {'month': month, 'cards': cards}
