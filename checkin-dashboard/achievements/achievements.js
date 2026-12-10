const checkinAchievements = (() => {
  const $ = id => document.getElementById(id);
  const esc = value => String(value).replace(/[&<>"']/g, char => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[char]));
  const HOUR = 3_600_000;

  function isoDate(s){const m=String(s||'').slice(0,10).match(/^(\d{4})-(\d{2})-(\d{2})$/);return m?new Date(Number(m[1]),Number(m[2])-1,Number(m[3]),12):new Date()}
  function keyDate(d){return[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
  function isBusinessDay(key,report){const d=isoDate(key),weekday=d.getDay();const explicit=Object.prototype.hasOwnProperty.call(report.workdays||{},key)?report.workdays[key]!==false:true;return explicit&&weekday!==0&&weekday!==6}
  function fmt(d){return`${d.getMonth()+1}月${d.getDate()}日`}
  function eventFromEpoch(ts,fallbackDay,sourceWorkday){const n=Number(ts);if(ts==null || ts==='' || !Number.isFinite(n) || n<=0)return{day:fallbackDay,hour:null,sourceWorkday};const d=new Date(n+8*3600*1000);let y=d.getUTCFullYear(),m=d.getUTCMonth(),day=d.getUTCDate(),h=d.getUTCHours();if(h<6){const prev=new Date(Date.UTC(y,m,day-1));y=prev.getUTCFullYear();m=prev.getUTCMonth();day=prev.getUTCDate()}return{day:`${y}-${String(m+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`,hour:h,sourceWorkday,ts:n}}
  function dayInChina(timestamp) {
    return new Date(timestamp + 8 * HOUR).toISOString().slice(0, 10);
  }

  function normalize(raw, includeAll = false) {
    if (!raw || !Array.isArray(raw.rows)) throw new Error('JSON 中没有找到 rows 数组');
    const workdays = {...raw.workdays};
    const sourceMonths = new Set(Object.keys(workdays).map(day => day.slice(0,7)));
    const rows = raw.rows.filter(row => includeAll || !window.checkinExcludedNames?.includes(String(row.member_name || row.name || '').trim())).map(row => {
      const events = Array.isArray(row.events) ? [...row.events] : [];
      for (const event of events) if (event.day) sourceMonths.add(event.day.slice(0,7));
      for (const day of row.month_days || []) {
        const fallback = String(day.checkin_date || day.date || '').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
        if (fallback) {
          sourceMonths.add(fallback.slice(0,7));
          if (day.workday === false || !Object.hasOwn(workdays, fallback)) workdays[fallback] = day.workday !== false;
        }
        const punches = day.month_day_data || [];
        if (punches.length) {
          for (const punch of punches) events.push(eventFromEpoch(punch.checkin_time, fallback, day.workday !== false));
        } else {
          const count = Math.min(2, Number(day.punches) || 0);
          for (let i = 0; i < count; i++) events.push({day:fallback, hour:null, ts:null});
        }
      }
      return {name:row.member_name || row.name || '未命名成员', memberId:row.member_id,
        working_time:Number(row.working_time || 0),
        workday_hours:row.workday_hours, events};
    });
    const fetched_at = raw.fetched_at || new Date().toISOString();
    const value = String(fetched_at).replace(' ', 'T');
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
    const parsed = Date.parse(dateOnly ? value + 'T00:00:00+08:00' : /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : value + '+08:00');
    if (!Number.isFinite(parsed)) throw new Error('月报采集时间格式有误');
    const snapshotDay = dayInChina(parsed);
    const start = String(raw.start || '').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
    const explicitMonth = /^\d{4}-(0[1-9]|1[0-2])-01$/.test(start) ? start.slice(0,7) : null;
    const month = explicitMonth || (sourceMonths.size === 1 ? [...sourceMonths][0] : snapshotDay.slice(0,7));
    const effectiveDay = dateOnly ? snapshotDay : dayInChina(parsed - 6*3_600_000);
    return {fetched_at, snapshot:dateOnly || !raw.fetched_at ? null : parsed, snapshotDay, effectiveDay, month, workdays, rows};
  }

  function hasTime(event) {
    return event.ts != null && event.ts !== '' && Number.isFinite(Number(event.ts));
  }

  function cappedEvents(events) {
    const timed = events.filter(hasTime).sort((a, b) => Number(a.ts) - Number(b.ts));
    return timed.length >= 2 ? [timed[0], timed.at(-1)] : events.slice(0, 2);
  }

  function dayDuration(events, row, day) {
    const preset = row.workday_hours?.[day];
    if (preset != null && preset !== '' && Number.isFinite(Number(preset)) && Number(preset) >= 0) {
      return Math.round(Number(preset) * HOUR);
    }
    return events.every(hasTime) ? Math.max(0, Number(events.at(-1).ts) - Number(events[0].ts)) : null;
  }

  function summarize(report, withAchievements = true) {
    const monthStart = isoDate(report.month + '-01');
    const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0, 12);
    const following = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1, 12);
    const monthCloseDay = keyDate(following);
    const monthClose = Date.parse(monthCloseDay + 'T06:00:00+08:00');
    const period = {...report, monthCloseDay, monthClose, closed:report.snapshot !== null
      ? report.snapshot >= monthClose : report.snapshotDay > monthCloseDay};
    const startKey = keyDate(monthStart);
    const endKey = report.effectiveDay < keyDate(monthEnd) ? report.effectiveDay : keyDate(monthEnd);
    const reportDay = isoDate(endKey < startKey ? startKey : endKey);
    const heatDays = [];
    for (let date = new Date(monthStart); date <= monthEnd; date.setDate(date.getDate() + 1)) {
      const key = keyDate(date);
      heatDays.push({key, date:new Date(date), workday:isBusinessDay(key, report), future:key > endKey, members:0});
    }
    const days = heatDays.filter(day => !day.future);
    const byDay = new Map(days.map(day => [day.key, day]));
    const dist = Array(24).fill(0);
    const rows = report.rows.map((row, sourceIndex) => {
      const groups = new Map();
      for (const event of row.events || []) {
        if (!byDay.has(event.day)) continue;
        if (report.snapshot !== null && hasTime(event) && Number(event.ts) > report.snapshot) continue;
        if (!groups.has(event.day)) groups.set(event.day, []);
        groups.get(event.day).push(event);
      }
      const valid = [];
      for (const [day, records] of groups) {
        if (records.length < 2) continue;
        const events = cappedEvents(records);
        valid.push({day, events, duration:dayDuration(events, row, day)});
      }
      const workValid = valid.filter(record => byDay.get(record.day)?.workday);
      const validDays = workValid.length;
      const known = workValid.filter(record => record.duration !== null);
      const knownDuration = known.reduce((sum, record) => sum + record.duration, 0);
      const averageDuration = validDays > 0 && known.length === validDays ? knownDuration / validDays : null;
      for (const record of workValid) {
        byDay.get(record.day).members++;
        for (const {hour} of record.events) if (Number.isInteger(hour) && hour >= 0 && hour < 24) dist[hour]++;
      }
      const partialWorkdayKeys = [...groups].filter(([day, events]) => byDay.get(day).workday && events.length === 1)
        .map(([day]) => day);
      return {sourceIndex, name:row.name, memberId:row.memberId, hours:row.working_time || 0, workdayHours:knownDuration / HOUR,
        avg:averageDuration === null ? null : averageDuration / HOUR, averageDuration, validDays, valid, workValid,
        partialWorkdayKeys, events:row.events || []};
    });
    rows.sort((a,b) => b.hours - a.hours || b.validDays - a.validDays || a.name.localeCompare(b.name, 'zh-CN'));
    const calendarDays = heatDays.filter(day => day.workday);
    const memberInventory = report.month >= achievementRulesStart ? updatedMemberAchievements : achievements;
    const teamInventory = report.month >= achievementRulesStart ? updatedTeamAchievements : teamAchievements;
    const memberCompletion = withAchievements ? awardMemberAchievements(rows, days, period, calendarDays, memberInventory) : null;
    const collective = withAchievements ? collectiveAchievements(rows, days, period, calendarDays.length, teamInventory) : null;
    return {reportDay, monthStart, month:report.month, rows, dist, days, heatDays, memberInventory, teamInventory, teamAwards:collective?.awards ?? [],
      memberCompletion, teamCompletion:collective?.completion, teamProgress:collective?.profile,
      settlementDay:period.closed ? period.monthCloseDay : null};
  }

  function summarizeArchive(archive, year) {
    const month = `${year}-${String(archive.month).padStart(2, '0')}`;
    const workdays = {};
    const calendar = archive.calendar.map(day => {
      const key = `${month}-${day.key.slice(-2)}`;
      workdays[key] = day.workday;
      return {key, midnight:Date.parse(key + 'T00:00:00+08:00')};
    });
    // Review data already has punches grouped by the same 06:00 day boundary.
    const rows = archive.ranking.map(row => ({
      name:row.name,
      member_id:row.member_id,
      working_time:row.hours,
      events:row.clock.flatMap((punches, index) => {
        const {key, midnight} = calendar[index];
        return (punches || []).map(minutes => eventFromEpoch(midnight + Math.round(minutes * 60_000), key, workdays[key]));
      })
    }));
    return summarize(normalize({start:month + '-01', fetched_at:archive.fetched_at, workdays, rows}, true));
  }

  const achievements = [
    {category:"出勤里程", metric:"days", threshold:1, name:"首张工牌"},
    {category:"出勤里程", metric:"days", threshold:2, name:"二日签到"},
    {category:"出勤里程", metric:"days", threshold:3, name:"三次见面"},
    {category:"出勤里程", metric:"days", threshold:5, name:"五日到站"},
    {category:"出勤里程", metric:"days", threshold:7, name:"七日留印"},
    {category:"出勤里程", metric:"days", threshold:10, name:"十日足迹"},
    {category:"出勤里程", metric:"days", threshold:12, name:"十二枚印记"},
    {category:"出勤里程", metric:"days", threshold:15, name:"半月足迹"},
    {category:"出勤里程", metric:"days", threshold:18, name:"十八次抵达"},
    {category:"出勤里程", metric:"days", threshold:20, name:"二十日签册"},
    {category:"连续打卡", metric:"streak", threshold:2, name:"两日接力"},
    {category:"连续打卡", metric:"streak", threshold:3, name:"三连击"},
    {category:"连续打卡", metric:"streak", threshold:4, name:"四日接棒"},
    {category:"连续打卡", metric:"streak", threshold:5, name:"五日不断线"},
    {category:"连续打卡", metric:"streak", threshold:7, name:"七日连签"},
    {category:"连续打卡", metric:"streak", threshold:8, name:"八日连线"},
    {category:"连续打卡", metric:"streak", threshold:10, name:"十日长跑"},
    {category:"连续打卡", metric:"streak", threshold:12, name:"十二日连章"},
    {category:"连续打卡", metric:"streak", threshold:15, name:"十五日长卷"},
    {category:"连续打卡", metric:"streak", threshold:20, name:"二十日连章"},
    {category:"日均工时", metric:"average", threshold:4, name:"四小时刻度"},
    {category:"日均工时", metric:"average", threshold:6, name:"六小时档位"},
    {category:"日均工时", metric:"average", threshold:7, name:"七小时节拍"},
    {category:"日均工时", metric:"average", threshold:8, name:"八小时节拍"},
    {category:"日均工时", metric:"average", threshold:9, name:"九小时节拍"},
    {category:"日均工时", metric:"average", threshold:10, name:"十小时巡航"},
    {category:"日均工时", metric:"average", threshold:12, name:"半日常驻"},
    {category:"日均工时", metric:"average", threshold:16, name:"续航拉满"},
    {category:"单日跨度", metric:"longest", threshold:6, name:"六小时轨迹"},
    {category:"单日跨度", metric:"longest", threshold:8, name:"八小时轨迹"},
    {category:"单日跨度", metric:"longest", threshold:10, name:"十小时轨迹"},
    {category:"单日跨度", metric:"longest", threshold:12, name:"时钟转一圈"},
    {category:"单日跨度", metric:"longest", threshold:14, name:"十四小时轨迹"},
    {category:"单日跨度", metric:"longest", threshold:16, name:"超长待机"},
    {category:"单日跨度", metric:"longest", threshold:20, name:"昼夜接棒"},
    {category:"单日跨度", metric:"longest", threshold:23 + 55/60, name:"差五分钟换日"},
    {category:"月累计工时", metric:"total", threshold:20, name:"20 小时印记"},
    {category:"月累计工时", metric:"total", threshold:40, name:"40 小时印记"},
    {category:"月累计工时", metric:"total", threshold:60, name:"60 小时印记"},
    {category:"月累计工时", metric:"total", threshold:80, name:"80 小时印记"},
    {category:"月累计工时", metric:"total", threshold:100, name:"100 小时印记"},
    {category:"月累计工时", metric:"total", threshold:120, name:"120 小时印记"},
    {category:"月累计工时", metric:"total", threshold:150, name:"150 小时印记"},
    {category:"月累计工时", metric:"total", threshold:180, name:"180 小时印记"},
    {category:"月累计工时", metric:"total", threshold:200, name:"200 小时俱乐部"},
    {category:"月累计工时", metric:"total", threshold:288, name:"996"},
    {category:"上班时间", metric:"early", threshold:1, name:"晨光首卡"},
    {category:"上班时间", metric:"early", threshold:3, name:"晨光三连"},
    {category:"上班时间", metric:"early", threshold:5, name:"晨光常客"},
    {category:"上班时间", metric:"beforeNine", threshold:5, name:"九点前五签"},
    {category:"上班时间", metric:"beforeNine", threshold:10, name:"九点前十签"},
    {category:"上班时间", metric:"beforeNine", threshold:15, name:"九点前十五签"},
    {category:"上班时间", metric:"nine", threshold:1, name:"九点钟声"},
    {category:"上班时间", metric:"nine", threshold:3, name:"九点三重奏"},
    {category:"上班时间", metric:"nine", threshold:5, name:"九点五重奏"},
    {category:"上班时间", metric:"lateStart", threshold:1, name:"午后开场"},
    {category:"下班时间", metric:"onTime", threshold:1, name:"黄昏签退"},
    {category:"下班时间", metric:"onTime", threshold:3, name:"三次黄昏"},
    {category:"下班时间", metric:"onTime", threshold:5, name:"五次黄昏"},
    {category:"下班时间", metric:"night", threshold:1, name:"灯下签退"},
    {category:"下班时间", metric:"night", threshold:3, name:"三盏夜灯"},
    {category:"下班时间", metric:"night", threshold:5, name:"五盏夜灯"},
    {category:"下班时间", metric:"overnight", threshold:1, name:"零点之后"},
    {category:"下班时间", metric:"overnight", threshold:2, name:"两度过零点"},
    {category:"下班时间", metric:"overnight", threshold:3, name:"三度过零点"},
    {category:"下班时间", metric:"midAfternoon", threshold:1, name:"三点的句号"},
    {category:"打卡节奏", metric:"rest", threshold:1, name:"休息日足迹"},
    {category:"打卡节奏", metric:"rest", threshold:2, name:"双休日历"},
    {category:"打卡节奏", metric:"rest", threshold:3, name:"休息日三签"},
    {category:"打卡节奏", metric:"steady", threshold:1, name:"稳定一拍"},
    {category:"打卡节奏", metric:"steady", threshold:3, name:"稳定三拍"},
    {category:"打卡节奏", metric:"steady", threshold:5, name:"稳定五拍"},
    {category:"打卡节奏", metric:"steady", threshold:10, name:"稳定十拍"},
    {category:"打卡节奏", metric:"return", threshold:1, name:"重新上线"},
    {category:"打卡节奏", metric:"return", threshold:2, name:"两次归队"},
    {category:"打卡节奏", metric:"return", threshold:3, name:"三次重启"},
    {category:"打卡节奏", metric:"fullWeek", threshold:1, name:"一周盖满"},
    {category:"打卡节奏", metric:"fullWeek", threshold:2, name:"双周签册"},
    {category:"打卡节奏", metric:"fullWeek", threshold:3, name:"三周签册"},
    {category:"打卡节奏", metric:"weekdayVariety", threshold:5, name:"工作日五色章"},
    {category:"月结成就", metric:"coverage", threshold:25, name:"四分之一月章"},
    {category:"月结成就", metric:"coverage", threshold:50, name:"半月盖章"},
    {category:"月结成就", metric:"coverage", threshold:75, name:"四分之三月章"},
    {category:"月结成就", metric:"coverage", threshold:90, name:"九成签册"},
    {category:"月结成就", metric:"full", threshold:1, name:"全勤奖"},
    {category:"月结成就", metric:"mondays", threshold:1, name:"周一集合"},
    {category:"月结成就", metric:"fridays", threshold:1, name:"周五到站"},
    {category:"月结成就", metric:"clean", threshold:1, name:"双卡无缺"},
    {category:"月结成就", metric:"bookend", threshold:1, name:"月首月尾"},
    {category:"月结成就", metric:"balanced", threshold:1, name:"节拍匀速"},
    {category:"团队与排行", metric:"teamDay", threshold:2, name:"双人同日"},
    {category:"团队与排行", metric:"teamDay", threshold:3, name:"三人同日"},
    {category:"团队与排行", metric:"teamDay", threshold:5, name:"五人同日"},
    {category:"团队与排行", metric:"teamBusy", threshold:1, name:"人声最盛的一天"},
    {category:"团队与排行", metric:"topHalf", threshold:1, name:"榜单上半区"},
    {category:"团队与排行", metric:"topRank", threshold:10, name:"前十留名"},
    {category:"团队与排行", metric:"topRank", threshold:5, name:"前五席位"},
    {category:"团队与排行", metric:"topRank", threshold:3, name:"登上领奖台"},
    {category:"团队与排行", metric:"topRank", threshold:1, name:"月榜冠军"},
    {category:"团队与排行", metric:"tiedFirst", threshold:1, name:"并肩登顶"}
  ];

  const teamAchievements = [
    {"category": "组队打卡", "metric": "attendance", "threshold": 5, "description": "同一个应打卡工作日有至少 5 人有效打卡。", "name": "五人同班"},
    {"category": "组队打卡", "metric": "attendance", "threshold": 8, "description": "同一个应打卡工作日有至少 8 人有效打卡。", "name": "八人到齐"},
    {"category": "组队打卡", "metric": "attendance", "threshold": 12, "description": "同一个应打卡工作日有至少 12 人有效打卡。", "name": "十二人同日"},
    {"category": "组队打卡", "metric": "tuesday", "threshold": 8, "description": "同一个应打卡的周二有至少 8 人有效打卡。", "name": "周二集合"},
    {"category": "集体作息", "metric": "startTogether", "threshold": 4, "description": "同一个有效工作日有至少 4 人的首卡落在同一段 15 分钟内。", "name": "首卡同步"},
    {"category": "集体作息", "metric": "lunch", "threshold": 3, "description": "同一个有效工作日有至少 3 人在 12:00–13:59 打首卡。", "name": "午间报到"},
    {"category": "集体作息", "metric": "evening", "threshold": 5, "description": "同一个有效工作日有至少 5 人在 17:30–18:29 打末卡。", "name": "黄昏同步"},
    {"category": "集体作息", "metric": "steady", "threshold": 5, "description": "同一个有效工作日有至少 5 人的首末打卡间隔在 7 至 9 小时之间（含）。", "name": "工时同拍"},
    {"category": "特殊场面", "metric": "night", "threshold": 3, "description": "同一个有效工作日有至少 3 人在 22:00 至次日 05:59 打末卡。", "name": "三盏团队夜灯"},
    {"category": "特殊场面", "metric": "rest", "threshold": 3, "description": "同一个休息日或周末有至少 3 人完成签到和签退。", "name": "周末三人行"},
    {"category": "特殊场面", "metric": "clean", "threshold": 5, "description": "一个应打卡工作日结束时，有至少 5 人有效打卡，且当天无人只打了一张卡。", "name": "全员双卡日"},
    {"category": "特殊场面", "metric": "endTogether", "threshold": 5, "description": "同一个有效工作日有至少 5 人的末卡落在同一段 15 分钟内。", "name": "同刻收工"},
    {"category": "团队里程", "metric": "people", "threshold": 10, "description": "累计有至少 10 位不同成员完成过工作日有效打卡。", "name": "十人签名册"},
    {"category": "团队里程", "metric": "streak", "threshold": 5, "description": "连续 5 个应打卡工作日，每天都有至少 5 人有效打卡。", "name": "五日接力棒"},
    {"category": "团队里程", "metric": "personDays", "threshold": 100, "description": "累计达到 100 个有效打卡人天。同一天有 5 人完整打卡即计 5 人天。", "name": "百个人天"},
    {"category": "团队里程", "metric": "reportedHours", "threshold": 1000, "description": "当月团队月报总工时超过 1,000 小时。", "name": "千小时合计"},
    {"category": "月结挑战", "metric": "nobodyLeft", "threshold": 1, "description": "月结时，至少 5 人打过工作日的卡，且其中每人至少有 1 个有效工作日。", "name": "全员有印"},
    {"category": "月结挑战", "metric": "everyDay", "threshold": 1, "description": "月结时，当月每个应打卡工作日都有至少 5 人有效打卡。", "name": "工作日全覆盖"},
    {"category": "月结挑战", "metric": "tenDays", "threshold": 5, "description": "月结时，至少有 5 位成员各完成 10 个有效工作日。", "name": "五份十日章"},
    {"category": "月结挑战", "metric": "teamLegend", "threshold": 1, "description": "月结时，团队有效打卡达到 200 人天，且至少有 8 位成员各完成 10 个有效工作日。", "name": "月结协作奖"}
  ];

  // Both themes share the same achievement rules and IDs.
  for (const [group, items] of [['member', achievements], ['team', teamAchievements]]) {
    for (const item of items) {
      const key = `${group}|${item.category}|${item.metric}|${item.threshold}`;
      item.id = key;
      const local = window.checkinAchievementTheme?.[key];
      if (local) {
        item.name = local.name;
        item.image = local.image;
        item.source = local.source;
      }
    }
  }

  // Use the rules for the report month and keep the original keys for the local artwork pack.
  const achievementRulesStart = '2026-12';
  function updateInventory(items, changes) {
    return items.map(item => {
      const change = changes[`${item.metric}:${item.threshold}`];
      if (!change) return item;
      return {...item, description:undefined, ...change, name:item.image ? item.name : (change.name ?? item.name)};
    });
  }

  const updatedMemberAchievements = updateInventory(achievements, {
    'teamDay:2': {metric:'teamDayCount', threshold:6, attendanceMinimum:8, name:'八人六日'},
    'teamDay:3': {metric:'teamDayCount', threshold:8, attendanceMinimum:10, name:'十人八日'},
    'teamDay:5': {metric:'teamDayCount', threshold:8, attendanceMinimum:12, name:'十二人八日'}
  });
  const updatedTeamAchievements = updateInventory(teamAchievements, {
    'attendance:5': {metric:'attendanceDays', threshold:3, attendanceMinimum:8, name:'八人三日'},
    'attendance:8': {metric:'attendanceDays', threshold:3, attendanceMinimum:11, name:'十一人三日'},
    'attendance:12': {threshold:14, name:'十四人同日'},
    'tuesday:8': {threshold:13},
    'people:10': {metric:'regulars', threshold:15, minimumDays:6, name:'十五人签名册'},
    'streak:5': {metric:'teamStreak', threshold:8, attendanceMinimum:10, name:'八日接力棒'},
    'nobodyLeft:1': {metric:'nobodyLeftCoverage', threshold:85, minimumParticipants:10, minimumDays:5}
  });

  function achievementMetric({metric, attendanceMinimum}) {
    return metric === 'teamDayCount' || metric === 'attendanceDays' ? `${metric}:${attendanceMinimum}` : metric;
  }

  const badgeStyles = {
  "出勤里程": [
    "日",
    "arrival"
  ],
  "连续打卡": [
    "续",
    "streak"
  ],
  "日均工时": [
    "均",
    "hours"
  ],
  "单日跨度": [
    "昼",
    "hours"
  ],
  "月累计工时": [
    "计",
    "monthly"
  ],
  "上班时间": [
    "晨",
    "arrival"
  ],
  "下班时间": [
    "暮",
    "night"
  ],
  "打卡节奏": [
    "拍",
    "streak"
  ],
  "月结成就": [
    "章",
    "monthly"
  ],
  "团队与排行": [
    "榜",
    "team"
  ],
  "组队打卡": [
    "队",
    "team"
  ],
  "集体作息": [
    "合",
    "arrival"
  ],
  "特殊场面": [
    "夜",
    "night"
  ],
  "团队里程": [
    "聚",
    "streak"
  ],
  "月结挑战": [
    "结",
    "monthly"
  ]
};

  const attendanceRules = {
    days: count => `当月累计有效打卡 ${count} 个工作日。`,
    streak: count => `连续 ${count} 个应打卡工作日完成有效打卡。`,
    average: hours => `当月有效工作日日均工时达到 ${hours} 小时。`,
    longest: hours => `单日首末打卡间隔达到 ${hours === 23 + 55/60 ? '23 小时 55 分钟' : `${hours} 小时`}。`,
    total: hours => `当月月报总工作时长超过 ${hours} 小时。`,
    early: count => `累计 ${count} 个有效工作日的首卡在 06:00–07:59。`,
    beforeNine: count => `累计 ${count} 个有效工作日的首卡在 06:00–08:59。`,
    nine: count => `累计 ${count} 个有效工作日的首卡在 09:00–09:14。`,
    lateStart: count => `累计 ${count} 个有效工作日的首卡在 12:00–23:59。`,
    onTime: count => `累计 ${count} 个有效工作日的末卡在 17:30–18:29。`,
    night: count => `累计 ${count} 个有效工作日的末卡在 22:00–23:59。`,
    overnight: count => `累计 ${count} 个有效工作日的末卡在次日 00:00–05:59。`,
    midAfternoon: count => `累计 ${count} 个有效工作日的末卡在 15:00–15:59。`,
    rest: count => `累计 ${count} 个休息日或周末完成有效打卡。`,
    steady: count => `累计 ${count} 个有效工作日的工时在 7 至 9 小时之间（含）。`,
    return: count => `已有有效打卡后，隔至少 1 个未完成打卡的应打卡工作日再有效打卡，累计 ${count} 次。`,
    fullWeek: count => `当月有 ${count} 个自然周，周一至周五均为应打卡日且全部有效打卡。`,
    weekdayVariety: () => '当月周一、周二、周三、周四和周五各有至少 1 次工作日有效打卡。',
    coverage: percent => `月结时，应打卡工作日的有效打卡率达到 ${percent}%。`,
    full: () => '月结时，当月所有应打卡工作日都完成有效打卡。',
    mondays: () => '月结时，当月所有应打卡的周一都完成有效打卡。',
    fridays: () => '月结时，当月所有应打卡的周五都完成有效打卡。',
    clean: () => '月结时，至少有 5 个有效工作日，且没有只打了 1 张卡的应打卡工作日。',
    bookend: () => '月结时，当月首个与末个应打卡工作日均完成有效打卡。',
    balanced: () => '月结时，至少有 10 个有效工作日，且每个有效工作日的工时均为 6 至 10 小时（含）。',
    teamDayCount: (days, {attendanceMinimum}) => `本人至少在 ${days} 个工作日完成有效打卡，且这些工作日每天至少有 ${attendanceMinimum} 人有效打卡（含本人）。`,
    attendanceDays: (days, {attendanceMinimum}) => `至少有 ${days} 个工作日每天达到 ${attendanceMinimum} 人有效打卡。`,
    attendance: people => `同一个应打卡工作日有至少 ${people} 人有效打卡。`,
    tuesday: people => `同一个应打卡的周二有至少 ${people} 人有效打卡。`,
    regulars: (people, {minimumDays}) => `至少有 ${people} 位成员各完成 ${minimumDays} 个有效工作日。`,
    teamStreak: (days, {attendanceMinimum}) => `连续 ${days} 个应打卡工作日，每天都有至少 ${attendanceMinimum} 人有效打卡。`,
    nobodyLeftCoverage: (percent, {minimumParticipants, minimumDays}) => `月结时，至少 ${minimumParticipants} 人打过工作日的卡，且其中至少 ${percent}% 的人各完成 ${minimumDays} 个有效工作日。`,
    teamDay: count => `至少有 1 个本人有效打卡的工作日，团队有效打卡人数达到 ${count} 人（含本人）。`,
    teamBusy: () => '月结时，在当月有效打卡人数最多的工作日之一完成有效打卡，当天至少有 2 人。',
    topHalf: () => '月结时，至少有 2 位成员有工时，本人的工时排名进入前半（人数向上取整）。',
    topRank: rank => rank === 1
      ? '月结时，至少有 2 位成员有工时，本人的工时排名第 1（含并列）。'
      : `月结时，至少有 ${rank} 位成员有工时，本人的工时排名进入前 ${rank}（含并列）。`,
    tiedFirst: () => '月结时，与另一位成员的总工时和有效打卡天数相同，并列第 1。'
  };

  const unlockClock = new Intl.DateTimeFormat('sv-SE', {
    timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit'
  });

  function unlockStamp(record) {
    const last = record.events.at(-1);
    return {day:record.day, time:hasTime(last) ? Number(last.ts) : null};
  }

  function memberAchievements(row, days, period, team, calendarDays, inventory, teamDayGoals) {
    const validByDay = new Map(row.valid.map(record => [record.day, record]));
    const history = new Map();
    const weekdays = new Set();
    let streak = 0;
    let workDays = 0;
    let knownWorkDays = 0;
    let workDuration = 0;
    let totalDuration = 0;

    function recordValue(metric, stamp, value) {
      if (!history.has(metric)) history.set(metric, []);
      const points = history.get(metric);
      points.push({...stamp, value:value ?? (points.length + 1)});
    }

    for (const [index, day] of days.entries()) {
      const record = validByDay.get(day.key);
      if (!record) {
        if (day.workday) streak = 0;
        continue;
      }
      const stamp = unlockStamp(record);
      if (record.duration !== null) {
        totalDuration += record.duration;
        recordValue('total', stamp, totalDuration);
        recordValue('longest', stamp, record.duration);
      }
      if (!day.workday) {
        recordValue('rest', stamp);
        continue;
      }

      if (workDays > 0 && streak === 0) recordValue('return', stamp);
      workDays++;
      streak++;
      recordValue('days', stamp, workDays);
      recordValue('streak', stamp, streak);
      recordValue('teamDay', stamp, day.members);
      for (const item of teamDayGoals) {
        if (day.members >= item.attendanceMinimum) recordValue(achievementMetric(item), stamp);
      }

      const weekday = day.date.getDay();
      weekdays.add(weekday);
      recordValue('weekdayVariety', stamp, weekdays.size);
      if (weekday === 5 && index >= 4 && days.slice(index - 4, index + 1)
        .every(date => date.workday && validByDay.has(date.key))) {
        recordValue('fullWeek', stamp);
      }
      if (record.duration !== null) {
        knownWorkDays++;
        workDuration += record.duration;
        if (record.duration >= 7*HOUR && record.duration <= 9*HOUR) recordValue('steady', stamp);
      }
      if (knownWorkDays === workDays) recordValue('average', stamp, workDuration / workDays);

      if (record.events.every(hasTime)) {
        const midnight = Date.parse(day.key + 'T00:00:00+08:00');
        const first = (Number(record.events[0].ts) - midnight) / HOUR;
        const last = (Number(record.events[1].ts) - midnight) / HOUR;
        if (first >= 6 && first < 8) recordValue('early', stamp);
        if (first >= 6 && first < 9) recordValue('beforeNine', stamp);
        if (first >= 9 && first < 9.25) recordValue('nine', stamp);
        if (first >= 12 && first < 24) recordValue('lateStart', stamp);
        if (last >= 15 && last < 16) recordValue('midAfternoon', stamp);
        if (last >= 17.5 && last < 18.5) recordValue('onTime', stamp);
        if (last >= 22 && last < 24) recordValue('night', stamp);
        if (last >= 24 && last < 30) recordValue('overnight', stamp);
      }
    }

    const settled = period.closed ? monthAchievementValues(row, validByDay, team) : {};
    const settlementStamp = monthSettlementStamp(period);
    const unlock = item => {
      const {metric, threshold} = item;
      const points = history.get(achievementMetric(item)) || [];
      if (metric === 'total') {
        const limit = Math.round(threshold * HOUR);
        if (Math.round(row.hours * HOUR) <= limit) return;
        const crossing = points.find(point => point.value > limit);
        return crossing ? {...crossing, estimated:true} : {
          day:period.snapshotDay, time:period.snapshot, confirmed:true
        };
      }
      if (metric === 'topRank') {
        if (settled.rank <= threshold && team.participantCount >= Math.max(2, threshold)) return settlementStamp;
        return;
      }
      if (Object.hasOwn(settled, metric)) return settled[metric] >= threshold ? settlementStamp : undefined;
      if (metric === 'average' && !(row.averageDuration >= Math.round(threshold * HOUR))) return;
      const limit = ['average', 'longest'].includes(metric) ? Math.round(threshold * HOUR) : threshold;
      return points.find(point => point.value >= limit);
    };

    row.achievements = inventory.flatMap(item => {
      const stamp = unlock(item);
      return stamp ? [{item, stamp}] : [];
    }).sort((a,b) => stampTime(b.stamp) - stampTime(a.stamp));
    const best = Object.fromEntries([...history].map(([metric, points]) => [metric, Math.max(...points.map(point => point.value))]));
    const {busiestDaySize, participantCount, leaderCount} = team;
    row.achievementProgress = {best, validByDay, calendarDays, closed:period.closed, rank:team.ranks.get(row),
      team:{busiestDaySize, participantCount, leaderCount}};
  }

  function monthSettlementStamp(period) {
    return {day:period.monthCloseDay, time:period.monthClose, settlement:true};
  }

  function achievementDay(stamp) {
    return stamp.time === null ? stamp.day : dayInChina(stamp.time - 6 * HOUR);
  }

  function stampTime(stamp) {
    return stamp.time ?? Date.parse(stamp.day + 'T23:59:59+08:00');
  }

  function monthAchievementValues(row, validByDay, team) {
    const {expectedDays, busiestDaySize, participantCount, ranks, tiedLeaders} = team;
    const rank = ranks.get(row) ?? Infinity;
    const allCheckedIn = weekday => {
      const dates = expectedDays.filter(day => day.date.getDay() === weekday);
      return dates.length > 0 && dates.every(day => validByDay.has(day.key));
    };
    return {
      coverage: expectedDays.length ? row.validDays * 100 / expectedDays.length : 0,
      full: expectedDays.length > 0 && row.validDays === expectedDays.length,
      mondays: allCheckedIn(1),
      fridays: allCheckedIn(5),
      clean: row.validDays >= 5 && row.partialWorkdayKeys.length === 0,
      bookend: expectedDays.length >= 2 && validByDay.has(expectedDays[0].key)
        && validByDay.has(expectedDays.at(-1).key),
      balanced: row.validDays >= 10 && row.workValid.every(record => record.duration >= 6*HOUR && record.duration <= 10*HOUR),
      teamBusy: busiestDaySize >= 2 && expectedDays.some(day => day.members === busiestDaySize && validByDay.has(day.key)),
      topHalf: participantCount >= 2 && rank <= Math.ceil(participantCount / 2),
      tiedFirst: tiedLeaders && rank === 1,
      rank
    };
  }

  function awardMemberAchievements(rows, days, period, calendarDays, inventory) {
    const participants = rows.filter(row => row.hours > 0);
    const ranks = new Map();
    const ties = (row, other) => other && row.hours === other.hours && row.validDays === other.validDays;
    participants.forEach((row, index) => {
      const previous = participants[index - 1];
      ranks.set(row, ties(row, previous) ? ranks.get(previous) : index + 1);
    });
    const expectedDays = days.filter(day => day.workday);
    const team = {
      expectedDays, ranks, participantCount:participants.length,
      busiestDaySize:Math.max(0, ...expectedDays.map(day => day.members)),
      leaderCount:participants.filter(row => ranks.get(row) === 1).length,
      tiedLeaders:Boolean(participants.length >= 2 && ties(participants[1], participants[0]))
    };
    const teamDayGoals = inventory.filter(item => item.metric === 'teamDayCount');
    const completion = new Map();
    for (const row of rows) {
      memberAchievements(row, days, period, team, calendarDays, inventory, teamDayGoals);
      for (const item of new Set(row.achievements.map(award => award.item))) {
        completion.set(item, (completion.get(item) ?? 0) + 1);
      }
    }
    return completion;
  }

  function largestWindowBounds(sortedTimes) {
    let left = 0;
    let start = 0;
    let count = 0;
    for (const [right, time] of sortedTimes.entries()) {
      while (time - sortedTimes[left] > 15 * 60_000) left++;
      if (right - left + 1 > count) {
        start = left;
        count = right - left + 1;
      }
    }
    return {start, count};
  }

  function collectiveAchievements(rows, days, period, calendarCount, inventory) {
    const history = new Map();
    function record(metric, value, stamp, participants = []) {
      if (!history.has(metric)) history.set(metric, []);
      history.get(metric).push({value, stamp, participants});
    }

    function recordWindow(metric, punches, stamp) {
      punches.sort((a, b) => a.time - b.time);
      const minimum = inventory.find(item => item.metric === metric).threshold;
      const participants = new Set();
      let left = 0;
      let includedThrough = -1;
      let count = 0;
      for (const [right, {time}] of punches.entries()) {
        while (time - punches[left].time > 15 * 60_000) left++;
        const size = right - left + 1;
        count = Math.max(count, size);
        if (size < minimum) continue;
        for (let index = Math.max(left, includedThrough + 1); index <= right; index++) {
          participants.add(punches[index].row);
        }
        includedThrough = right;
      }
      record(metric, count, stamp, participants);
    }

    const recordsByDay = new Map(days.map(day => [day.key, []]));
    const partialDays = new Set();
    for (const row of rows) {
      for (const entry of row.valid) recordsByDay.get(entry.day).push({row, entry});
      for (const key of row.partialWorkdayKeys) partialDays.add(key);
    }

    const attendees = new Set();
    const attendanceGoals = inventory.filter(item => item.metric === 'attendanceDays');
    const regularsGoal = inventory.find(item => item.metric === 'regulars');
    const streakGoal = inventory.find(item => item.metric === 'teamStreak');
    const coverageGoal = inventory.find(item => item.metric === 'nobodyLeftCoverage');
    const attendanceByMember = new Map();
    let regulars = 0;
    let streak = 0;
    const streakMembers = new Set();
    let personDays = 0;
    const workdays = days.filter(day => day.workday);
    for (const day of days) {
      const entries = recordsByDay.get(day.key);
      const participants = entries.map(({row}) => row);
      const stamp = {day:day.key, time:null};
      if (!day.workday) {
        record('rest', entries.length, stamp, participants);
        continue;
      }

      for (const {row} of entries) {
        attendees.add(row);
        if (regularsGoal) {
          const validDays = (attendanceByMember.get(row) ?? 0) + 1;
          attendanceByMember.set(row, validDays);
          if (validDays === regularsGoal.minimumDays) regulars++;
        }
      }
      const count = entries.length;
      for (const item of attendanceGoals) {
        if (count < item.attendanceMinimum) continue;
        const metric = achievementMetric(item);
        record(metric, (history.get(metric)?.length ?? 0) + 1, stamp, participants);
      }
      if (count >= (streakGoal?.attendanceMinimum ?? 5)) {
        streak++;
        for (const row of participants) streakMembers.add(row);
      } else {
        streak = 0;
        streakMembers.clear();
      }
      personDays += count;
      record('attendance', count, stamp, participants);
      if (day.date.getDay() === 2) record('tuesday', count, stamp, participants);
      record('people', attendees.size, stamp, participants);
      record(streakGoal?.metric ?? 'streak', streak, stamp, [...streakMembers]);
      if (regularsGoal) record('regulars', regulars, stamp,
        participants.filter(row => attendanceByMember.get(row) === regularsGoal.minimumDays));
      record('personDays', personDays, stamp, participants);
      if (day.key < period.effectiveDay && !partialDays.has(day.key)) record('clean', count, stamp, participants);

      const starts = [];
      const ends = [];
      const midnight = Date.parse(day.key + 'T00:00:00+08:00');
      const lunch = [];
      const evening = [];
      const night = [];
      const steady = [];
      for (const {row, entry} of entries) {
        if (entry.duration >= 7 * HOUR && entry.duration <= 9 * HOUR) steady.push(row);
        if (!entry.events.every(hasTime)) continue;
        const [start, end] = entry.events.map(event => Number(event.ts));
        starts.push({time:start, row});
        ends.push({time:end, row});
        const first = (start - midnight) / HOUR;
        const last = (end - midnight) / HOUR;
        if (first >= 12 && first < 14) lunch.push(row);
        if (last >= 17.5 && last < 18.5) evening.push(row);
        if (last >= 22 && last < 30) night.push(row);
      }
      recordWindow('startTogether', starts, stamp);
      recordWindow('endTogether', ends, stamp);
      for (const [metric, people] of Object.entries({lunch, evening, night, steady})) {
        record(metric, people.length, stamp, people);
      }
    }

    const teamHours = rows.reduce((sum, row) => sum + row.hours, 0);
    record('reportedHours', Math.round(teamHours * HOUR) / HOUR,
      {day:period.snapshotDay, time:period.snapshot, confirmed:true}, rows.filter(row => row.hours > 0));
    const activeCount = rows.filter(row => row.validDays > 0 || row.partialWorkdayKeys.length > 0).length;
    const tenDayMembers = rows.filter(row => row.validDays >= 10);
    const tenDays = tenDayMembers.length;
    const fullDays = workdays.filter(day => day.members >= 5).length;
    const coveredMembers = coverageGoal ? rows.filter(row => row.validDays >= coverageGoal.minimumDays) : [];
    const coverageMembers = coveredMembers.length;
    if (period.closed) {
      const stamp = monthSettlementStamp(period);
      if (coverageGoal) {
        const coverage = activeCount >= coverageGoal.minimumParticipants ? coverageMembers * 100 / activeCount : 0;
        record('nobodyLeftCoverage', coverage, stamp, coveredMembers);
      } else {
        record('nobodyLeft', activeCount >= 5 && attendees.size === activeCount, stamp, attendees);
      }
      record('everyDay', workdays.length > 0 && fullDays === workdays.length, stamp, attendees);
      record('tenDays', tenDays, stamp, tenDayMembers);
      record('teamLegend', personDays >= 200 && tenDays >= 8, stamp, attendees);
    }

    const completion = new Map();
    const awards = inventory.flatMap(item => {
      const points = history.get(achievementMetric(item)) ?? [];
      const qualifying = points.filter(({value}) => item.metric === 'reportedHours'
        ? value > item.threshold : value >= item.threshold);
      if (!qualifying.length) return [];
      const contributorsMustQualify = dailyMemberCounts.has(item.metric) || item.metric === 'streak' || item.metric === 'teamStreak';
      const participants = new Set();
      for (const point of contributorsMustQualify ? qualifying : points) {
        for (const row of point.participants) participants.add(row);
      }
      completion.set(item, participants.size);
      return [{item, stamp:qualifying[0].stamp}];
    }).sort((a,b) => stampTime(b.stamp) - stampTime(a.stamp));
    const best = Object.fromEntries([...history].map(([metric, points]) => [metric, Math.max(...points.map(point => point.value))]));
    const profile = {best, calendarCount, fullDays, activeCount, attendees:attendees.size, tenDays, personDays, coverageMembers, closed:period.closed};
    return {awards, profile, completion};
  }

  function achievementBadge(item) {
    if (item.image) {
      return `<span class="achievement-icon achievement-artwork" aria-hidden="true"><img src="${esc(item.image)}" alt="" loading="lazy"></span>`;
    }
    const [glyph, theme] = badgeStyles[item.category];
    return `<span class="achievement-icon badge-${theme}" aria-hidden="true"><span>${glyph}</span></span>`;
  }

  function achievementDescription(item) {
    return item.description ?? attendanceRules[item.metric](item.threshold, item);
  }

  function achievementSource(item) {
    if (!item.source) return '';
    const {game, achievement_url:achievementUrl, image_url:imageUrl} = item.source;
    const links = [[achievementUrl, '原成就'], [imageUrl, '原图']]
      .filter(([url]) => url)
      .map(([url, label]) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`);
    return `<p class="achievement-source">${[`《${esc(game)}》`, ...links].join(' · ')}</p>`;
  }

  const historyRequests = new Map();

  async function loadHistory(includeAll) {
    if (!historyRequests.has(includeAll)) {
      const url = '/api/achievement-history' + (includeAll ? '?include_all=1' : '');
      const request = fetch(url, {cache:'no-store'}).then(async response => {
        if (!response.ok) throw new Error('无法读取成就历史');
        return (await response.json()).map(raw => summarize(normalize(raw, includeAll)));
      }).catch(() => {
        historyRequests.delete(includeAll);
        return null;
      });
      historyRequests.set(includeAll, request);
    }
    return historyRequests.get(includeAll);
  }

  function monthNumber(month) {
    const [year, number] = month.split('-').map(Number);
    return year * 12 + number - 1;
  }

  function memberKey(row) {
    return row.memberId != null && row.memberId !== '' ? `id:${row.memberId}` : `name:${row.name}`;
  }

  function achievementHistory(summary, pastMonths, member) {
    const earnedMonths = new Map();
    for (const past of (pastMonths ?? [])) {
      if (past.month >= summary.month) continue;
      const awards = member
        ? past.rows.find(row => memberKey(row) === memberKey(member))?.achievements
        : past.teamAwards;
      for (const {item} of (awards ?? [])) {
        if (!earnedMonths.has(item.id)) earnedMonths.set(item.id, new Set());
        earnedMonths.get(item.id).add(monthNumber(past.month));
      }
    }
    return earnedMonths;
  }

  function monthlyRecord(item, achieved) {
    if (selected.team || !selected.historyAvailable) return '';
    const months = selected.earnedMonths.get(item.id);
    const total = (months?.size ?? 0) + Number(achieved);
    if (!total) return '';
    let consecutive = Number(achieved);
    for (let month = selected.month - 1; achieved && months?.has(month); month--) consecutive++;
    let label = `累计达成 ${total} 次`;
    if (achieved && total === 1) label = '第一次达成';
    if (consecutive >= 2) {
      label = `连续${consecutive === 2 ? '两' : consecutive}个月达成`;
      if (total !== consecutive) label += ` · 累计 ${total} 次`;
    }
    return `<span class="achievement-month-record" title="按已有月报归档统计">${label}</span>`;
  }

  const completionPercent = new Intl.NumberFormat('zh-CN', {style:'percent', maximumFractionDigits:1});

  function completionMarkup(count, total, team = false) {
    const status = total ? `${count} / ${total} 人${team ? '参与达成' : '已解锁'}` : '暂无成员数据';
    return `<span class="achievement-completion">本月 ${status}${total ? ` · <strong>${completionPercent.format(count / total)}</strong>` : ''}</span>`;
  }

  function itemCompletion(item, {counts, total}, team) {
    return completionMarkup(counts.get(item) ?? 0, total, team);
  }

  function createHomeExtras(weekendCard) {
    const MINUTE = 60_000;
    const clock = new Intl.DateTimeFormat('zh-CN', {timeZone:'Asia/Shanghai', hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
    const weekday = new Intl.DateTimeFormat('zh-CN', {timeZone:'Asia/Shanghai', weekday:'long'});
    const bingoIds = [
      'team|集体作息|startTogether|4', 'team|组队打卡|tuesday|8', 'team|特殊场面|endTogether|5',
      'team|组队打卡|attendance|8', 'team|团队里程|personDays|100', 'team|特殊场面|night|3',
      'team|特殊场面|rest|3', 'team|团队里程|streak|5', 'team|月结挑战|teamLegend|1'
    ];
    const bingoLines = [[0,1,2], [3,4,5], [6,7,8], [0,3,6], [1,4,7], [2,5,8], [0,4,8], [2,4,6]];
    const bingoTab = '<button data-view="bingo" type="button" aria-controls="achievementBingo" aria-pressed="false" hidden>本月宾果</button>';
    const bingoPanel = `<section id="achievementBingo" class="achievement-bingo" aria-labelledby="bingoTitle" hidden>
      <div class="bingo-head"><h3 id="bingoTitle">本月成就宾果</h3><span id="bingoProgress" aria-live="polite"></span></div>
      <p class="bingo-note">集齐一横、一竖或一条斜线即可连成宾果。</p>
      <div class="bingo-grid" id="bingoBoard"></div>
      <div id="bingoDetail" class="bingo-detail" aria-live="polite"></div>
    </section>`;
    const eggPanel = `<section id="achievementEggCatalog" class="egg-catalog" aria-labelledby="achievementEggsTitle" hidden>
      <div class="egg-head"><h3 id="achievementEggsTitle">隐藏彩蛋</h3><span id="achievementEggProgress"></span></div>
      <div id="achievementDialogEggs" class="egg-list"></div>
    </section>`;
    document.body.insertAdjacentHTML('beforeend', `<dialog class="achievement-dialog achievement-detail-dialog" id="achievementDetailDialog" aria-labelledby="achievementDetailTitle">
      <header class="achievement-head"><div class="achievement-identity"><p id="achievementDetailDate"></p><h2 id="achievementDetailTitle"></h2></div>
      <form method="dialog"><button class="achievement-close" type="submit" aria-label="关闭详情" autofocus>×</button></form></header>
      <div id="achievementDetailContent" class="achievement-content"></div>
    </dialog>`);

    let activeCell = 0;
    let board = [];
    let awards = new Map();
    let completion;
    let shared = new Map();
    let recordsByDay = new Map();
    let eggRotation;
    const dayStart = day => Date.parse(day + 'T06:00:00+08:00');
    const shortDate = day => `${Number(day.slice(5,7))} 月 ${Number(day.slice(8,10))} 日`;
    const clockLabel = (time, day) => `${clock.format(time)}${dayInChina(time) > day ? '（次日）' : ''}`;
    const timeLabel = (time, day) => `<time datetime="${new Date(time).toISOString()}">${clockLabel(time, day)}</time>`;
    const today = () => dayInChina(Date.now() - 6 * HOUR);

    function update(summary, report) {
      activeCell = 0;
      const inventory = new Map(summary.teamInventory.map(item => [item.id, item]));
      board = bingoIds.map(id => inventory.get(id)).filter(Boolean);
      awards = new Map(summary.teamAwards.map(award => [award.item, award.stamp]));
      completion = {counts:summary.teamCompletion, total:summary.rows.length};
      shared = new Map();
      recordsByDay = new Map();
      const byName = (day, item) => {
        if (!shared.has(day)) shared.set(day, new Map());
        const items = shared.get(day);
        if (!items.has(item)) items.set(item, []);
        return items.get(item);
      };
      for (const row of summary.rows) {
        for (const {item, stamp} of row.achievements) {
          byName(achievementDay(stamp), item.name).push({name:row.name, stamp});
        }
        const punchesByDay = new Map();
        for (const event of row.events) {
          if (!event.day || event.day > report.effectiveDay) continue;
          if (hasTime(event) && report.snapshot !== null && Number(event.ts) > report.snapshot) continue;
          if (!punchesByDay.has(event.day)) punchesByDay.set(event.day, []);
          punchesByDay.get(event.day).push(event);
        }
        for (const [day, events] of punchesByDay) {
          const times = events.filter(hasTime).map(event => Number(event.ts)).sort((a,b) => a-b);
          if (!recordsByDay.has(day)) recordsByDay.set(day, []);
          recordsByDay.get(day).push({name:row.name, start:times[0] ?? null,
            end:times.length >= 2 ? times.at(-1) : null, complete:events.length >= 2});
        }
      }
      eggRotation = report.eggRotation;
      renderWeekend(summary.rows.length > 0, report);
      if ($('achievementBingo') && !$('achievementBingo').hidden) renderBingo();
    }

    function renderWeekend(hasMembers, report) {
      const monday = today();
      const isMonday = new Date(monday + 'T12:00:00Z').getUTCDay() === 1;
      const saturday = dayInChina(dayStart(monday) - 48 * HOUR);
      const sunday = dayInChina(dayStart(monday) - 24 * HOUR);
      const covered = report.snapshot !== null && report.snapshot >= dayStart(monday)
        && [saturday, sunday].every(day => Object.hasOwn(report.workdays, day));
      const show = hasMembers && isMonday && covered && !recordsByDay.has(saturday) && !recordsByDay.has(sunday);
      weekendCard.hidden = !show;
      weekendCard.innerHTML = show ? `<span class="achievement-weekend-icon" aria-hidden="true">☾</span>
        <div><h2>本周末，打卡机独自值班。</h2><p>${shortDate(saturday)}至${shortDate(sunday)}，全队 0 条打卡。</p></div>` : '';
    }

    function renderEggs(person, total) {
      const progress = $('achievementEggProgress');
      const list = $('achievementDialogEggs');
      if (!eggRotation) {
        progress.textContent = '';
        list.innerHTML = '<p class="egg-empty">本月彩蛋随线上月报更新。</p>';
        return;
      }
      const cards = eggRotation.cards.map(card => ({...card, reveal:person
        ? (Object.hasOwn(card.members, person) ? card.members[person] : null)
        : card.team}));
      progress.textContent = `${eggRotation.month} · 已解锁 ${cards.filter(card => card.reveal).length} / ${cards.length}`;
      list.innerHTML = cards.map(({clue, hint, reveal, members}) => {
        const date = reveal ? shortDate(reveal.day) : '';
        const time = reveal?.time ? ` · ${clockLabel(Date.parse(reveal.time), reveal.day)}` : '';
        const evidence = reveal ? `<p>${esc(date + time)}达成 · ${esc(reveal.people.join('、'))}</p>` : '';
        return `<details class="egg-row${reveal ? ' earned' : ''}"><summary>
          <span class="egg-mark" aria-hidden="true">${reveal ? '✦' : '?'}</span>
          <span><strong>${esc(reveal?.title ?? clue)}</strong>${completionMarkup(Object.keys(members).length, total)}</span>
          <span class="egg-action">${reveal ? '已解锁' : '查看线索'}</span><span class="egg-chevron" aria-hidden="true"></span>
          </summary><div class="egg-detail"><p>${esc(hint)}</p>${evidence}</div></details>`;
      }).join('');
    }

    function replayDate(item, stamp, label) {
      const day = achievementDay(stamp);
      if (stamp.settlement || stamp.confirmed || !recordsByDay.has(day)) return label;
      return `<button type="button" class="achievement-date-button" data-replay="${esc(item.name)}" data-metric="${esc(item.metric)}" data-day="${esc(day)}" aria-label="查看${esc(item.name)}在 ${esc(day)} 的打卡时间线">${label} <span aria-hidden="true">↗</span></button>`;
    }

    function sharedButton(item, stamp) {
      if (achievementDay(stamp) !== today()) return '';
      const count = shared.get(today())?.get(item.name)?.length ?? 0;
      return count >= 2 ? `<button type="button" class="achievement-date-button achievement-shared" data-shared="${esc(item.name)}">今日同款 ×${count}</button>` : '';
    }

    function showDetail(title, day, content) {
      $('achievementDetailTitle').textContent = title;
      $('achievementDetailDate').textContent = shortDate(day) + ' · 北京时间';
      $('achievementDetailContent').innerHTML = content;
      const dialog = $('achievementDetailDialog');
      dialog.showModal();
      dialog.scrollTop = 0;
    }

    function openShared(name) {
      const people = shared.get(today())?.get(name);
      if (!people || people.length < 2) return;
      const day = today();
      const rows = [...people].sort((a,b) => (a.stamp.time ?? Infinity) - (b.stamp.time ?? Infinity));
      const list = rows.map(({name:person, stamp}) => {
        const label = stamp.time === null ? '<span>仅有日期</span>' : timeLabel(stamp.time, day);
        return `<li><strong>${esc(person)}</strong>${label}${stamp.estimated ? '<small>估算</small>' : ''}</li>`;
      }).join('');
      showDetail(`${name} · 今日同款 ×${people.length}`, day, `<ul class="achievement-shared-people">${list}</ul>`);
    }

    function renderBingo(earnedMonths = selected?.earnedMonths) {
      const completed = bingoLines.filter(line => line.every(index => awards.has(board[index])));
      const lineCells = new Set(completed.flat());
      $('bingoProgress').textContent = `${board.filter(item => awards.has(item)).length} / ${board.length} 格 · ${completed.length} 条连线`;
      $('bingoBoard').innerHTML = board.map((item,index) => {
        const stamp = awards.get(item);
        const inactive = stamp || earnedMonths?.has(item.id) ? '' : ' is-never-unlocked';
        return `<button class="bingo-cell ${stamp ? 'earned' : 'locked'}${inactive}${lineCells.has(index) ? ' line' : ''}" data-bingo-index="${index}" aria-pressed="${index === activeCell}" type="button">
          ${achievementBadge(item)}<strong>${esc(item.name)}</strong><small>${stamp ? shortDate(achievementDay(stamp)) : '未解锁'}</small></button>`;
      }).join('');
      const item = board[activeCell];
      const stamp = awards.get(item);
      $('bingoDetail').innerHTML = item ? `<div><strong>${esc(item.name)}</strong><p>${esc(achievementDescription(item))}</p>${achievementSource(item)}${itemCompletion(item, completion, true)}</div>
        ${stamp ? replayDate(item, stamp, shortDate(achievementDay(stamp))) : ''}` : '';
    }

    function pickBingoCell(index) {
      activeCell = index;
      renderBingo();
      $('bingoBoard').querySelector(`[data-bingo-index="${index}"]`)?.focus({preventScroll:true});
    }

    function replay(name, metric, day, person) {
      const records = recordsByDay.get(day);
      if (!records?.length) return;
      const field = {startTogether:'start', endTogether:'end'}[metric];
      const timed = field ? records.filter(record => record.end !== null).sort((a,b) => a[field] - b[field])
        : records.filter(record => record.start !== null).sort((a,b) => a.start - b.start);
      const marks = record => field ? [record[field]] : [record.start,record.end].filter(time => time !== null);
      const punches = timed.flatMap(marks);
      const {start, count} = field ? largestWindowBounds(punches) : {start:0, count:0};
      const matched = new Set(timed.slice(start, start + count));
      const label = field === 'start' ? '签到发车' : field === 'end' ? '集中签退' : '首末打卡';
      const caption = count ? `${field === 'start' ? `本车 ${count} 人，发车区间` : `${count} 人集中签退，时间区间`} ${clockLabel(punches[start], day)}–${clockLabel(punches[start + count - 1], day)}`
        : `${records.length} 人留下打卡记录`;
      const interval = 5 * MINUTE;
      let timeline = '';
      if (punches.length) {
        const min = Math.floor(Math.min(...punches) / interval) * interval;
        const max = Math.max(min + 2 * interval, Math.ceil(Math.max(...punches) / interval) * interval);
        const axis = `<div class="achievement-time-axis" aria-hidden="true"><span></span><div><span>${clockLabel(min, day)}</span><span>${clockLabel(max, day)}</span></div><span></span></div>`;
        const rows = timed.map(record => {
          const points = marks(record);
          const dots = points.map(time => `<span class="achievement-time-marker" style="left:${(time-min)/(max-min)*100}%" title="${clockLabel(time, day)}"></span>`).join('');
          return `<div class="achievement-timeline-row${matched.has(record) || person === record.name ? ' highlight' : ''}"><span>${esc(record.name)}</span>
            <div class="achievement-time-track" aria-hidden="true">${dots}</div><div>${timeLabel(points.at(-1), day)}</div></div>`;
        }).join('');
        timeline = `<div class="achievement-timeline" aria-label="当天打卡时间线">${axis}${rows}</div>`;
      }
      const list = records.map(({name:personName, start:first, end, complete}) => {
        const times = first === null ? '仅有打卡记录' : end !== null ? `${clockLabel(first, day)}–${clockLabel(end, day)}`
          : `${clockLabel(first, day)} · ${complete ? '部分时刻缺失' : '单次打卡'}`;
        return `<li><strong>${esc(personName)}</strong><span>${times}</span></li>`;
      }).join('');
      showDetail('当天打卡时间线', day, `<div class="achievement-replay-head"><h3>${esc(name)}</h3>
        <p>${weekday.format(dayStart(day))} · ${label}</p></div><p class="achievement-replay-caption">${caption}</p>${timeline}
        <details class="achievement-replay-records"><summary>查看当日首末打卡</summary><ul>${list}</ul></details>`);
    }

    return {update, bingoTab, bingoPanel, eggPanel, hasBoard:() => board.length === 9, renderBingo, renderEggs,
      replayDate, sharedButton, openShared, pickBingoCell, replay};
  }

  const weekendCard = $('achievementWeekend');
  const homeExtras = weekendCard ? createHomeExtras(weekendCard) : null;

  function achievementEntry(item, stamp) {
    const hasHistory = selected.earnedMonths.has(item.id);
    const record = monthlyRecord(item, Boolean(stamp));
    let status = `<div class="achievement-unlocked">${record}<span class="achievement-locked-label">${hasHistory ? '本月未解锁' : '未解锁'}</span></div>`;
    if (stamp) {
      const date = stamp.time === null ? stamp.day : unlockClock.format(stamp.time);
      const machineDate = stamp.time === null ? stamp.day : new Date(stamp.time).toISOString();
      const label = stamp.settlement ? '月结解锁' : stamp.confirmed ? '月报确认' : stamp.estimated ? '解锁时间（估算）' : stamp.time === null ? '达成日期' : '解锁时间';
      const time = `<time datetime="${machineDate}">${date}</time>`;
      status = `<div class="achievement-unlocked">${record}<span>${label}</span>${homeExtras?.replayDate(item, stamp, time) ?? time}</div>`;
    }
    return `<li class="achievement-entry${stamp ? '' : ' is-locked'}${stamp || hasHistory ? '' : ' is-never-unlocked'}">
      ${achievementBadge(item)}
      <div>
        <h4>${esc(item.name)}</h4>
        <p>${esc(achievementDescription(item))}</p>
        ${stamp ? '' : progressMarkup(item, selected.profile, selected.team)}
        ${achievementSource(item)}
        ${stamp && !selected.team ? homeExtras?.sharedButton(item, stamp) ?? '' : ''}
        ${itemCompletion(item, selected.completion, selected.team)}
      </div>
      ${status}
    </li>`;
  }

  const progressNumber = new Intl.NumberFormat('zh-CN', {maximumFractionDigits:2});
  const dailyMemberCounts = new Set(['attendance', 'tuesday', 'startTogether', 'lunch', 'evening', 'steady', 'night', 'rest', 'clean', 'endTogether']);
  const rankGoals = new Set(['topRank', 'topHalf', 'tiedFirst']);
  const memberMonthGoals = new Set(['coverage', 'full', 'mondays', 'fridays', 'clean', 'bookend', 'balanced', 'teamBusy', ...rankGoals]);
  const teamMonthGoals = new Set(['nobodyLeft', 'nobodyLeftCoverage', 'everyDay', 'tenDays', 'teamLegend']);

  function goal(label, value, target, unit, strict = false) {
    return {label, value, target, unit, strict};
  }

  function memberProgress(item, profile) {
    const {metric, threshold} = item;
    const {row, best, validByDay, team, calendarDays} = profile;
    const count = best[achievementMetric(item)] ?? 0;
    switch (metric) {
      case 'average':
        return [goal('当前日均', row.averageDuration === null ? null : row.averageDuration / HOUR, threshold, '小时')];
      case 'longest':
        return [goal('本月最长跨度', best.longest == null ? null : count / HOUR, threshold, 'duration')];
      case 'total':
        return [goal('月报总工时', row.hours, threshold, '小时', true)];
      case 'coverage':
        return [goal('全月打卡率', calendarDays.length ? row.validDays * 100 / calendarDays.length : 0, threshold, '%')];
      case 'full':
        return [goal('已完成工作日', row.validDays, calendarDays.length, '天')];
      case 'mondays':
      case 'fridays': {
        const weekday = metric === 'mondays' ? 1 : 5;
        const dates = calendarDays.filter(day => day.date.getDay() === weekday);
        return [goal('已打卡' + (weekday === 1 ? '周一' : '周五'), dates.filter(day => validByDay.has(day.key)).length, dates.length, '天')];
      }
      case 'bookend': {
        const ends = new Set([calendarDays[0]?.key, calendarDays.at(-1)?.key]);
        return [goal('月首及月末工作日', [...ends].filter(key => validByDay.has(key)).length, 2, '天')];
      }
      case 'clean':
        return [goal('有效工作日', row.validDays, 5, '天'), {note:`仅打一次卡 ${row.partialWorkdayKeys.length} 天 · 目标 0 天`}];
      case 'balanced': {
        const outside = row.workValid.filter(record => record.duration !== null && (record.duration < 6*HOUR || record.duration > 10*HOUR)).length;
        const unmeasured = row.workValid.filter(record => record.duration === null).length;
        const note = [`超出 6–10 小时 ${outside} 天`];
        if (unmeasured) note.push(`时长未知 ${unmeasured} 天`);
        return [goal('有效工作日', row.validDays, 10, '天'), {note:note.join(' · ')}];
      }
      case 'teamBusy':
        return [goal('本人到场日最高人数', best.teamDay ?? 0, Math.max(2, team.busiestDaySize), '人')];
      case 'topRank':
      case 'topHalf':
      case 'tiedFirst': {
        const rank = profile.rank;
        const minimum = metric === 'topRank' ? Math.max(2, threshold) : 2;
        const target = metric === 'topHalf' ? Math.max(1, Math.ceil(team.participantCount / 2)) : threshold;
        const values = [{note:`${rank ? `当前第 ${rank} 名` : '当前暂无排名'} · 目标前 ${target} 名`}];
        if (team.participantCount < minimum) values.push(goal('有工时的成员', team.participantCount, minimum, '人'));
        if (metric === 'tiedFirst') values.push(goal('榜首人数', team.leaderCount, 2, '人'));
        return values;
      }
      case 'teamDayCount':
        return [goal(`本人有效打卡且至少 ${item.attendanceMinimum} 人达标`, count, threshold, '天')];
      case 'teamDay':
        return [goal('本人到场日最高人数', count, threshold, '人')];
      case 'streak':
        return [goal('本月最长连签', count, threshold, '天')];
      case 'fullWeek':
        return [goal('已完成', count, threshold, '周')];
      case 'return':
        return [goal('已完成', count, threshold, '次')];
      case 'weekdayVariety':
        return [goal('已覆盖的星期', count, threshold, '种')];
      default:
        return [goal('已完成', count, threshold, '天')];
    }
  }

  function teamProgress(item, profile) {
    const {metric, threshold} = item;
    const {best, calendarCount, fullDays, activeCount, attendees, tenDays, personDays, coverageMembers} = profile;
    if (dailyMemberCounts.has(metric)) return [goal('单日最高', best[metric] ?? 0, threshold, '人')];
    switch (metric) {
      case 'attendanceDays': return [goal(`至少 ${item.attendanceMinimum} 人有效打卡`, best[achievementMetric(item)] ?? 0, threshold, '天')];
      case 'regulars': return [goal(`各有效打卡满 ${item.minimumDays} 天`, best.regulars ?? 0, threshold, '人')];
      case 'nobodyLeftCoverage': return [
        goal('工作日参与人数', activeCount, item.minimumParticipants, '人'),
        goal(`各有效打卡满 ${item.minimumDays} 天`, coverageMembers, Math.ceil(activeCount * threshold / 100), '人'),
        goal('达标参与者占比', activeCount ? coverageMembers * 100 / activeCount : 0, threshold, '%')
      ];
      case 'people': return [goal('已有效打卡', attendees, threshold, '人')];
      case 'teamStreak': return [goal(`每天至少 ${item.attendanceMinimum} 人的最长连达`, best.teamStreak ?? 0, threshold, '天')];
      case 'streak': return [goal('本月最长连续达标', best.streak ?? 0, threshold, '天')];
      case 'personDays': return [goal('累计有效打卡', personDays, threshold, '人天')];
      case 'reportedHours': return [goal('团队月报总工时', best.reportedHours, threshold, '小时', true)];
      case 'nobodyLeft': return [goal('已完成有效打卡', attendees, Math.max(5, activeCount), '人')];
      case 'everyDay': return [goal('达标工作日', fullDays, calendarCount, '天')];
      case 'tenDays': return [goal('各有效打卡满 10 天', tenDays, threshold, '人')];
      case 'teamLegend': return [goal('累计有效打卡', personDays, 200, '人天'), goal('各有效打卡满 10 天', tenDays, 8, '人')];
      default: return [];
    }
  }

  function goalValue(value, unit) {
    if (value === null) return '暂无数据';
    if (unit === 'duration') {
      const minutes = Math.floor(Math.round(value * HOUR) / 60_000);
      return `${Math.floor(minutes / 60)} 小时 ${String(minutes % 60).padStart(2, '0')} 分`;
    }
    return `${progressNumber.format(value)}${unit === '%' ? '%' : ` ${unit}`}`;
  }

  function progressMarkup(item, profile, team) {
    const goals = team ? teamProgress(item, profile) : memberProgress(item, profile);
    const isMonthly = (team ? teamMonthGoals : memberMonthGoals).has(item.metric);
    const waiting = isMonthly && !profile.closed ? '<p class="achievement-goal-note">月结确认</p>' : '';
    const markup = goals.map(({label, value, target, unit, strict, note}) => {
      if (note) return `<p class="achievement-goal-note">${esc(note)}</p>`;
      const numbers = `${goalValue(value, unit)} / ${strict ? '超过 ' : ''}${goalValue(target, unit)}`;
      const bar = value !== null && target > 0
        ? `<progress aria-label="${esc(`${item.name} · ${label} · ${numbers}`)}" value="${Math.min(value, target)}" max="${target}"></progress>` : '';
      return `<div class="achievement-goal"><div><span>${esc(label)}</span><strong>${esc(numbers)}</strong></div>${bar}</div>`;
    }).join('');
    return `<div class="achievement-goals">${markup}${waiting}</div>`;
  }

  const achievementStatusLabels = {all:'全部成就', locked:'未解锁', unlocked:'已解锁'};

  function renderAchievementList() {
    const {unlocked, locked} = selected;
    const catalog = achievementView === 'catalog';
    const bingo = achievementView === 'bingo';
    if (homeExtras) {
      $('achievementLog').hidden = bingo;
      $('achievementBingo').hidden = !bingo;
      $('achievementEggCatalog').hidden = !catalog;
    }
    $('achievementFilters').hidden = !catalog;
    for (const button of $('achievementViews').querySelectorAll('[data-view]')) {
      button.setAttribute('aria-pressed', String(button.dataset.view === achievementView));
    }
    if (bingo) {
      homeExtras.renderBingo();
      return;
    }
    const status = catalog ? $('achievementStatus').value : achievementView;
    const category = catalog ? $('achievementCategory').value : '';
    const items = status === 'all' ? [...locked, ...unlocked] : status === 'locked' ? locked : unlocked;
    const visible = category ? items.filter(({item}) => item.category === category) : items;
    const title = [category, achievementStatusLabels[status], `${visible.length} 项`].filter(Boolean).join(' · ');
    $('achievementLogTitle').textContent = title;
    $('achievementList').innerHTML = visible.map(({item, stamp}) => achievementEntry(item, stamp)).join('');
    const empty = $('achievementEmpty');
    empty.hidden = visible.length > 0;
    if (!visible.length) {
      empty.textContent = catalog ? '没有符合筛选条件的成就。'
        : status === 'locked' ? '本月成就已全部解锁。' : '本月还没有解锁成就。';
    }
  }

  function renderDailyAwards(unlocked, settlementDay) {
    const day = settlementDay ?? dayInChina(Date.now() - 6 * HOUR);
    const today = unlocked.filter(({stamp}) => achievementDay(stamp) === day);
    $('achievementDailyTitle').textContent = settlementDay ? '月结当天解锁' : '今日解锁';
    $('achievementDailyDate').textContent = `${day} · ${today.length} 项`;
    $('achievementDailyEmpty').hidden = today.length > 0;
    $('achievementDailyList').hidden = today.length === 0;
    const previewLimit = 4;
    const more = $('achievementDailyMore');
    more.hidden = today.length <= previewLimit;
    more.setAttribute('aria-expanded', 'false');
    more.textContent = `展开其余 ${today.length - previewLimit} 项`;
    $('achievementDailyList').innerHTML = today.map(({item, stamp}, index) => {
      const time = stamp.time === null ? '' : `<time datetime="${new Date(stamp.time).toISOString()}">${unlockClock.format(stamp.time).slice(-5)}</time>`;
      const date = homeExtras?.replayDate(item, stamp, time || '当天') ?? time;
      return `<li${index >= previewLimit ? ' data-daily-extra hidden' : ''}>
        ${achievementBadge(item)}
        <div class="achievement-daily-info">
          <div class="achievement-daily-meta">
            <strong>${esc(item.name)}</strong>
            ${date}
          </div>
          <p class="achievement-daily-rule">${esc(achievementDescription(item))}</p>
          ${achievementSource(item)}
          ${!selected.team ? homeExtras?.sharedButton(item, stamp) ?? '' : ''}
          ${itemCompletion(item, selected.completion, selected.team)}
        </div>
      </li>`;
    }).join('');
    more.onclick = () => {
      const expanded = more.getAttribute('aria-expanded') === 'true';
      for (const item of $('achievementDailyList').querySelectorAll('[data-daily-extra]')) item.hidden = expanded;
      more.setAttribute('aria-expanded', String(!expanded));
      more.textContent = expanded ? `展开其余 ${today.length - previewLimit} 项` : '收起';
    };
  }

  document.body.insertAdjacentHTML('beforeend', `<dialog id="achievementDialog" class="achievement-dialog" aria-labelledby="achievementTitle">
    <header class="achievement-head">
      <div class="achievement-avatar" id="achievementAvatar" aria-hidden="true"></div>
      <div class="achievement-identity">
        <p id="achievementPeriod"></p>
        <h2 id="achievementTitle"></h2>
      </div>
      <form method="dialog">
        <button class="achievement-close" type="submit" aria-label="关闭个人成就" autofocus>×</button>
      </form>
    </header>
    <div class="achievement-content">
      <section class="achievement-summary" aria-labelledby="achievementProgressLabel">
        <div class="achievement-progress-header">
          <h3 id="achievementProgressLabel">解锁进度</h3>
          <p id="achievementProgressText"></p>
        </div>
        <progress id="achievementProgress" aria-labelledby="achievementProgressLabel"></progress>
      </section>
      <section class="achievement-daily" aria-labelledby="achievementDailyTitle">
        <div class="achievement-daily-head">
          <h3 id="achievementDailyTitle"></h3>
          <p id="achievementDailyDate"></p>
        </div>
        <p id="achievementDailyEmpty" class="achievement-daily-empty" hidden>当天暂无解锁成就。</p>
        <ul id="achievementDailyList" hidden></ul>
        <button id="achievementDailyMore" type="button" aria-controls="achievementDailyList" aria-expanded="false" hidden></button>
      </section>
      <div class="achievement-controls">
        <div id="achievementViews" class="achievement-views" role="group" aria-label="成就查看方式">
          <button data-view="locked" type="button" aria-controls="achievementList" aria-pressed="true">未解锁</button>
          <button data-view="unlocked" type="button" aria-controls="achievementList" aria-pressed="false">已解锁</button>
          <button data-view="catalog" type="button" aria-controls="achievementList" aria-pressed="false">成就图鉴</button>
          ${homeExtras?.bingoTab ?? ''}
        </div>
        <div id="achievementFilters" class="achievement-filters" hidden>
          <div class="achievement-filter">
            <label for="achievementStatus">状态</label>
            <select id="achievementStatus" aria-controls="achievementList">
              <option value="all">全部状态</option>
              <option value="locked">未解锁</option>
              <option value="unlocked">已解锁</option>
            </select>
          </div>
          <div class="achievement-filter">
            <label for="achievementCategory">类别</label>
            <select id="achievementCategory" aria-controls="achievementList"><option value="">全部类别</option></select>
          </div>
        </div>
      </div>
      ${homeExtras?.bingoPanel ?? ''}
      <section class="achievement-log" id="achievementLog" aria-labelledby="achievementLogTitle">
        <h3 id="achievementLogTitle" aria-live="polite"></h3>
        <p class="achievement-empty" id="achievementEmpty" role="status" hidden></p>
        <ul class="achievement-list" id="achievementList"></ul>
      </section>
      ${homeExtras?.eggPanel ?? ''}
      <p class="achievement-method" id="achievementMethod"></p>
    </div>
  </dialog>`);
  let achievementView = 'locked';
  let selected;
  $('achievementViews').addEventListener('click', event => {
    const button = event.target.closest('[data-view]');
    if (!button) return;
    achievementView = button.dataset.view;
    renderAchievementList();
  });
  $('achievementFilters').addEventListener('change', renderAchievementList);
  if (homeExtras) $('achievementDialog').addEventListener('click', event => {
    const button = event.target.closest('button[data-shared], button[data-replay], button[data-bingo-index]');
    if (!button) return;
    const {shared, replay, metric, day, bingoIndex} = button.dataset;
    if (shared) homeExtras.openShared(shared);
    if (replay) homeExtras.replay(replay, metric, day, selected.profile.row?.name);
    if (bingoIndex !== undefined) homeExtras.pickBingoCell(Number(bingoIndex));
  });

  function openAchievementDialog({title, avatar, monthStart, inventory, unlocked, profile, settlementDay, team, completion,
    earnedMonths, historyAvailable}) {
    const earnedItems = new Set(unlocked.map(({item}) => item));
    const locked = inventory.filter(item => !earnedItems.has(item)).map(item => ({item}));
    selected = {unlocked, locked, profile, team, completion, earnedMonths, historyAvailable,
      month:monthStart.getFullYear() * 12 + monthStart.getMonth()};
    if (homeExtras) {
      $('achievementViews').querySelector('[data-view="bingo"]').hidden = !team || !homeExtras.hasBoard();
      homeExtras.renderEggs(profile.row?.name, completion.total);
    }
    const count = unlocked.length;
    const group = team ? '团队成就' : '个人成就';
    const month = `${monthStart.getFullYear()} 年 ${monthStart.getMonth()+1} 月`;
    $('achievementAvatar').textContent = avatar;
    $('achievementTitle').textContent = title;
    $('achievementPeriod').textContent = team ? month : `${month} · ${group}`;
    $('achievementProgressText').textContent = `已解锁 ${count} / ${inventory.length}`;
    $('achievementProgress').max = inventory.length;
    $('achievementProgress').value = count;
    renderDailyAwards(unlocked, settlementDay);
    $('achievementMethod').textContent = team
      ? '参与比例按本月已达成的团队成就统计，参与者去重，分母为当前榜单人数。北京时间 06:00 为日界线，月结成就于次月 1 日 06:00 结算。'
      : '解锁比例按本月已解锁人数除以当前榜单人数计算。时间采用北京时间，以 06:00 为日界线。月累计时刻根据每日首末打卡估算，月结与排名成就于次月 1 日 06:00 结算。';
    const category = $('achievementCategory');
    category.replaceChildren(new Option('全部类别', ''));
    for (const name of new Set(inventory.map(item => item.category))) category.add(new Option(name, name));
    $('achievementStatus').value = 'all';
    achievementView = 'locked';
    renderAchievementList();
    const dialog = $('achievementDialog');
    dialog.querySelector('.achievement-close').setAttribute('aria-label', `关闭${group}`);
    dialog.showModal();
    dialog.scrollTop = 0;
  }

  function openAchievements(row, summary, pastMonths = null) {
    if (!row) return;
    openAchievementDialog({title:`${row.name}的成就`, avatar:Array.from(row.name)[0] || '·',
      monthStart:summary.monthStart, settlementDay:summary.settlementDay, inventory:summary.memberInventory,
      unlocked:row.achievements, profile:{...row.achievementProgress, row}, team:false,
      earnedMonths:achievementHistory(summary, pastMonths, row), historyAvailable:pastMonths !== null,
      completion:{counts:summary.memberCompletion, total:summary.rows.length}});
  }

  function openTeam(summary, pastMonths = null) {
    if (!summary) return;
    openAchievementDialog({title:'团队成就', avatar:'队', monthStart:summary.monthStart,
      settlementDay:summary.settlementDay, inventory:summary.teamInventory, unlocked:summary.teamAwards, profile:summary.teamProgress, team:true,
      earnedMonths:achievementHistory(summary, pastMonths), historyAvailable:pastMonths !== null,
      completion:{counts:summary.teamCompletion, total:summary.rows.length}});
  }

  return {normalize, summarize, summarizeArchive, loadHistory, open:openAchievements, openTeam,
    updateHome:(summary, report) => homeExtras?.update(summary, report)};
})();
