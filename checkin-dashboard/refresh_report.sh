#!/usr/bin/env bash
set -euo pipefail
ROOT="$HOME/delicloud-job/checkin-dashboard"
PYTHON="$HOME/delicloud-job/venv311/bin/python"
REPORT_DIR="${DELICLOUD_OUTPUT_DIR:-$HOME/delicloud-reports}"
HISTORY_DIR="$REPORT_DIR/history"
LOG_DIR="$ROOT/logs"
mkdir -p "$LOG_DIR" "$REPORT_DIR" "$HISTORY_DIR"
exec >> "$LOG_DIR/refresh.log" 2>&1
echo "[$(date '+%F %T %Z')] refresh started"
"$PYTHON" "$HOME/delicloud-job/delicloud_month_report.py" \
  --run \
  --pages 3 \
  --profile "$HOME/delicloud-job/browser-profile" \
  --output-dir "$REPORT_DIR"
latest="$(ls -1t "$REPORT_DIR"/month-report-*.json | head -n 1)"
if [[ -z "$latest" ]]; then
  echo "no report json found" >&2
  exit 1
fi
echo "[$(date '+%F %T %Z')] latest report: $latest"
# Preserve every refresh as a timestamped snapshot. The dashboard uses the
# previous calendar day at exactly 10:00 as its ranking baseline.
snapshot_stamp="$(date '+%F-%H%M')"
cp "$latest" "$HISTORY_DIR/month-report-${snapshot_stamp}.json"
latest_csv="${latest%.json}.csv"
if [[ -f "$latest_csv" ]]; then
  cp "$latest_csv" "$HISTORY_DIR/month-report-${snapshot_stamp}.csv"
fi
echo "[$(date '+%F %T %Z')] snapshot: $HISTORY_DIR/month-report-${snapshot_stamp}.json"
