# 得力云考勤看板

用 Flask 提供本月工时排行、团队打卡统计和个人月度回顾。个人详情展示首末打卡趋势、月均参考线和每日工时估算。以北京时间 06:00 划分打卡日，凌晨签退归入前一天。每日估算工时为首末打卡间隔，包含中间休息。

## 成就

首页可查看个人和团队成就，顶部显示按北京时间 06:00 划分的今日解锁及每项的达成条件。上个月回顾显示月结当天解锁。未解锁项会显示当前值、目标和可量化的进度条。内置徽章由 CSS 绘制，成就名称和规则在 `checkin-dashboard/achievements/achievements.js` 中配置。

### 本地成就素材

看板启动时检查 `private-assets/achievement-artwork/catalog.json`。有可读取的目录和图片时，个人及团队成就会使用其中的名称和图片。缺少资源包或清单中有图片缺失时，使用内置名称和 CSS 徽章。可通过 `DELICLOUD_ACHIEVEMENT_PACK` 指定资源包目录，增删资源包后重启看板即可切换。

`catalog.json` 的键格式为 `member|类别|指标|阈值` 或 `team|类别|指标|阈值`。值包含 `name` 和 `image`，其中 `image` 是资源包内的相对路径。可选的 `source` 包含 `game`、`achievement_url` 和 `image_url`，用于在本地看板显示出处。

## 本地演示

需要 Python 3.11 或更新版本。演示使用生成的虚构记录，无需登录得力云或安装 Playwright 浏览器。

Windows PowerShell

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
$env:DELICLOUD_OUTPUT_DIR = '.demo-reports'
.\.venv\Scripts\python demo.py
.\.venv\Scripts\python checkin-dashboard/app.py
```

Linux / macOS

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
export DELICLOUD_OUTPUT_DIR=.demo-reports
.venv/bin/python demo.py
.venv/bin/python checkin-dashboard/app.py
```

打开 [127.0.0.1:1075](http://127.0.0.1:1075)，从首页进入「上个月回顾」，点击示例成员查看个人图表。`/pi` 提供精简排行。

## Linux 自托管

示例 systemd 用户单元以 `~/delicloud-job` 为检出目录，以 `~/delicloud-reports` 为报表目录。以北京时间运行服务器，或为单元设置 `TZ=Asia/Shanghai`，使日常采集与自然日日期一致。请在新的终端中操作以使用正式报表目录。

```bash
cd ~/delicloud-job
python3 -m venv venv311
venv311/bin/python -m pip install -r requirements.txt
venv311/bin/python -m playwright install firefox
venv311/bin/python delicloud_month_report.py --setup-server --profile "$PWD/browser-profile"
venv311/bin/python delicloud_month_report.py --run --profile "$PWD/browser-profile" --output-dir "$HOME/delicloud-reports"
venv311/bin/python monthly-review/archive_month_review.py final
mkdir -p ~/.config/systemd/user
cp systemd/* ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now delicloud-checkin.service delicloud-checkin-refresh.timer delicloud-monthly-review-snapshot.timer delicloud-monthly-review-final.timer
```

在首次登录时按提示输入手机号、密码和验证码。浏览器会话保存到 `browser-profile/`。网页发起重新认证时，从服务环境或权限为 `600` 的 `web-auth.env` 读取 `DELICLOUD_PHONE` 和 `DELICLOUD_PASSWORD`。

看板默认监听 `127.0.0.1:1075`。远程访问请通过受控网络或带身份验证的反向代理提供服务。`DELICLOUD_BIND` 可指定监听地址，`DELICLOUD_OUTPUT_DIR` 可指定报表目录。可为采集、归档和看板服务设置 `DELICLOUD_EXCLUDED_NAMES`，用英文逗号分隔需要排除的成员名称。

### 月结任务

- 每月 1 日 **05:58**（北京时间）读取上月全月报表，写入 `monthly-archive/YYYY-MM.0558.json`。
- 每月 1 日 **06:05** 重新读取上月全月报表，保存为 `monthly-archive/YYYY-MM.json`，生成看板使用的 `monthly-review.html`。

归档、导出、生成的页面和登录会话均由运行环境保存。仓库内的演示数据由 `demo.py` 生成。
