"""Keep members outside the dashboard scope out of reports and exports."""

import os

EXCLUDED_NAMES = frozenset(
    name.strip() for name in os.environ.get("DELICLOUD_EXCLUDED_NAMES", "").split(",") if name.strip()
)


def include_member(row):
    return str(row.get("member_name") or row.get("name") or "").strip() not in EXCLUDED_NAMES


def filter_report(report):
    original = report["rows"]
    included = [include_member(row) for row in original]
    if all(included):
        return report
    rows = [row for row, keep in zip(original, included) if keep]
    filtered = {**report, "rows": rows}
    if "pages" in report:
        offset = 0
        pages = []
        for page in report["pages"]:
            end = offset + page["row_count"]
            pages.append({**page, "row_count": sum(included[offset:end]), "total": len(rows)})
            offset = end
        filtered["pages"] = pages
    return filtered
