#!/usr/bin/env python3
"""Download Delicloud monthly check-in report pages through an authenticated browser session.

The script never asks for or stores a password. Run --setup once and complete login/MFA
manually in the visible browser. Later --run executions reuse that browser profile.
"""
from __future__ import annotations

import argparse
import asyncio
import csv
import getpass
import json
import os
import sys
from tempfile import NamedTemporaryFile
from datetime import datetime
from pathlib import Path
from typing import Any

from playwright.async_api import async_playwright, TimeoutError as PlaywrightTimeoutError

MONTH_URL = "https://v2-eapp.delicloud.com/checkin2/web/checkIn/month"
API_PATH = "/ass/api/v2.0/schedule/findMonthReport"
API_URL = "https://checkin2-app.delicloud.com" + API_PATH
DEFAULT_PROFILE = Path(os.environ.get("DELICLOUD_PROFILE_DIR", Path.home() / ".delicloud-checkin-profile"))
DEFAULT_OUTPUT = Path(os.environ.get("DELICLOUD_OUTPUT_DIR", Path.cwd() / "delicloud-reports"))

PAGE_KEYS = ("page", "page_num", "pageNum", "page_no", "pageNo", "current", "currentPage", "page_index")
SIZE_KEYS = ("size", "page_size", "pageSize", "pageSize", "limit")


def session_path(profile: Path) -> Path:
    return profile / "delicloud-session.json"


def find_key(payload: dict[str, Any], keys: tuple[str, ...]) -> str | None:
    for key in keys:
        if key in payload and isinstance(payload[key], (int, float, str)):
            return key
    return None


def as_int(value: Any) -> int | None:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def make_page_body(template: dict[str, Any], page_key: str, page_value: int,
                   size_key: str | None, page_size: int | None) -> dict[str, Any]:
    body = dict(template)
    body[page_key] = page_value
    if size_key and page_size is not None:
        body[size_key] = page_size
    return body


async def parse_response(response) -> dict[str, Any]:
    text = await response.text()
    try:
        value = json.loads(text)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"接口返回的不是 JSON（HTTP {response.status}）：{text[:300]}") from exc
    if response.status in (401, 403):
        raise RuntimeError("登录会话已失效（HTTP %s）。请重新运行 --setup 完成登录和手机验证。" % response.status)
    if not isinstance(value, dict):
        raise RuntimeError("接口 JSON 顶层不是对象。")
    if value.get("code") not in (None, 0, "0"):
        raise RuntimeError(f"接口返回错误：code={value.get('code')!r}, msg={value.get('msg')!r}")
    return value


def rows_from(value: dict[str, Any]) -> tuple[list[dict[str, Any]], int | None]:
    data = value.get("data") or {}
    rows = data.get("rows") if isinstance(data, dict) else None
    total = data.get("total") if isinstance(data, dict) else None
    if not isinstance(rows, list):
        raise RuntimeError("JSON 中没有 data.rows，实际返回结构可能已变化。")
    return [r for r in rows if isinstance(r, dict)], as_int(total)


def write_outputs(output_dir: Path, rows: list[dict[str, Any]], pages: list[dict[str, Any]]) -> tuple[Path, Path]:
    output_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d")
    json_path = output_dir / f"month-report-{stamp}.json"
    csv_path = output_dir / f"month-report-{stamp}.csv"
    report = {"fetched_at": datetime.now().isoformat(timespec="seconds"), "rows": rows, "pages": pages}
    columns = list(dict.fromkeys(key for row in rows for key in row))
    with NamedTemporaryFile(dir=output_dir, delete=False, mode="w", encoding="utf-8-sig", newline="") as csv_file:
        temporary_csv = Path(csv_file.name)
        writer = csv.DictWriter(csv_file, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            writer.writerow({key: json.dumps(value, ensure_ascii=False) if isinstance(value, (dict, list)) else value
                             for key, value in row.items()})
    with NamedTemporaryFile(dir=output_dir, delete=False, mode="w", encoding="utf-8") as json_file:
        temporary_json = Path(json_file.name)
        json.dump(report, json_file, ensure_ascii=False, indent=2)
    try:
        temporary_csv.replace(csv_path)
        temporary_json.replace(json_path)
    finally:
        temporary_csv.unlink(missing_ok=True)
        temporary_json.unlink(missing_ok=True)
    return json_path, csv_path


async def capture_template(page) -> tuple[dict[str, Any], dict[str, Any], dict[str, str]]:
    try:
        async with page.expect_request(lambda r: API_PATH in r.url and r.method == "POST", timeout=60_000) as req_info:
            await page.goto(MONTH_URL, wait_until="domcontentloaded")
        request = await req_info.value
    except PlaywrightTimeoutError as exc:
        raise RuntimeError("未捕获到 findMonthReport 请求。请确认已登录，并且月报页面能正常显示。") from exc
    raw = request.post_data or "{}"
    try:
        template = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"捕获到的请求体不是 JSON：{raw[:300]}") from exc
    if not isinstance(template, dict):
        raise RuntimeError("捕获到的请求体不是 JSON 对象。")
    response = await request.response()
    if response is None:
        raise RuntimeError("月报请求没有响应。")
    first = await parse_response(response)
    request_headers = await request.all_headers()
    auth_headers = {
        "Authorization": request_headers.get("authorization", ""),
        "org_id": request_headers.get("org_id", ""),
        "member_id": request_headers.get("member_id", ""),
        "client_id": request_headers.get("client_id", "eplus_web"),
        "X-Service-Id": request_headers.get("x-service-id", "ass-report"),
    }
    if not auth_headers["Authorization"]:
        raise RuntimeError("已收到报表响应，但没有捕获到 Authorization。")
    return template, first, auth_headers


def save_session(profile: Path, template: dict[str, Any], headers: dict[str, str]) -> None:
    path = session_path(profile)
    path.write_text(json.dumps({"saved_at": datetime.now().isoformat(timespec="seconds"),
                                "template": template, "headers": headers}, ensure_ascii=False, indent=2), encoding="utf-8")
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass


def load_session(profile: Path) -> tuple[dict[str, Any], dict[str, str]] | None:
    path = session_path(profile)
    if not path.exists():
        return None
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
        return value["template"], value["headers"]
    except (OSError, KeyError, TypeError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"会话文件损坏：{path}") from exc


def refresh_month_dates(template: dict[str, Any]) -> dict[str, Any]:
    body = dict(template)
    today = datetime.now()
    for key in ("start_date", "startDate"):
        if key in body and isinstance(body[key], str) and len(body[key]) == 8 and body[key].isdigit():
            body[key] = today.strftime("%Y%m01")
    for key in ("end_date", "endDate"):
        if key in body and isinstance(body[key], str) and len(body[key]) == 8 and body[key].isdigit():
            body[key] = today.strftime("%Y%m%d")
    return body


async def setup(profile: Path) -> None:
    profile.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as pw:
        context = await pw.firefox.launch_persistent_context(str(profile), headless=False)
        page = context.pages[0] if context.pages else await context.new_page()
        await page.goto(MONTH_URL, wait_until="domcontentloaded")
        print("请在打开的 Firefox 窗口中手动完成登录和手机验证，并打开月报页面。")
        input("确认页面已经能看到月报数据后，回到此处按 Enter 保存会话……")
        # Verify that the session can actually call the report endpoint.
        try:
            try:
                template, first, _ = await capture_template(page)
            except RuntimeError:
                # Preserve a concise diagnostic for MFA failures without logging
                # passwords, tokens, cookies, or request bodies.
                print("验证后页面 URL:", page.url)
                print("验证后页面提示:", (await page.locator("body").inner_text())[:1200])
                raise
            page_key = find_key(template, PAGE_KEYS)
            size_key = find_key(template, SIZE_KEYS)
            print("已捕获请求模板：", json.dumps(template, ensure_ascii=False))
            print(f"检测到分页字段 page={page_key!r}, size={size_key!r}。")
            rows, total = rows_from(first)
            print(f"验证成功：本页 {len(rows)} 行，总数 {total!r}。")
        finally:
            await context.close()


async def setup_server(profile: Path) -> None:
    """Headless Linux setup: prompt for credentials and any MFA code in the terminal."""
    profile.mkdir(parents=True, exist_ok=True)
    username = input("Delicloud 手机号: ").strip()
    password = getpass.getpass("Delicloud 网站密码: ")
    async with async_playwright() as pw:
        context = await pw.firefox.launch_persistent_context(str(profile), headless=True)
        try:
            page = context.pages[0] if context.pages else await context.new_page()
            await page.goto(MONTH_URL, wait_until="networkidle", timeout=60_000)
            phone = page.locator("input[placeholder*='手机号码']")
            pwd = page.locator("input[placeholder*='密码']")
            if await phone.count() and await pwd.count():
                await phone.fill(username)
                await pwd.fill(password)
                await page.get_by_role("button", name="登 录").click()
                await page.wait_for_timeout(2_500)

            # A valid login may reveal an MFA field. Do not attempt to infer or bypass it.
            body = await page.locator("body").inner_text()
            inputs = page.locator("input")
            candidates = []
            for idx in range(await inputs.count()):
                item = inputs.nth(idx)
                placeholder = (await item.get_attribute("placeholder") or "")
                # The login page itself has a type=tel phone field. Only an explicitly
                # labelled, visible MFA field should trigger the OTP prompt.
                if await item.is_visible() and any(word in placeholder for word in ("验证码", "短信", "动态码", "动态密码")):
                    candidates.append(item)
            if "密码错误" in body or "登录失败" in body:
                raise RuntimeError("网站登录失败；请确认得力 e+ 网站密码，而不是服务器 SSH 密码。")
            if candidates:
                # The verification dialog requires an explicit click before the SMS is sent.
                send_code = page.get_by_text("获取验证码", exact=True)
                if await send_code.count() and await send_code.first.is_visible():
                    await send_code.first.click()
                    await page.wait_for_timeout(1_000)
                code = input("请输入手机验证码（不会保存）: ").strip()
                await candidates[-1].fill(code)
                confirm = page.get_by_role("button", name="确 定")
                if await confirm.count() and await confirm.first.is_visible():
                    await confirm.first.click()
                else:
                    await candidates[-1].press("Enter")
                await page.wait_for_timeout(3_000)

            if "密码错误" in (await page.locator("body").inner_text()):
                raise RuntimeError("网站返回密码错误；请确认得力 e+ 网站密码，而不是服务器 SSH 密码。")
            # The successful login lands on the main workbench. The check-in app
            # receives its session handoff only when opened from the workbench.
            if "v2-web.delicloud.com" in page.url:
                app_link = page.get_by_text("综合签到", exact=True)
                if await app_link.count() and await app_link.first.is_visible():
                    before = set(context.pages)
                    await app_link.first.click()
                    await page.wait_for_timeout(4_000)
                    new_pages = [p for p in context.pages if p not in before]
                    if new_pages:
                        page = new_pages[-1]
            # MFA verification may leave the SPA on the login route; explicitly open
            # the report page before capturing its first request.
            try:
                template, first, auth_headers = await capture_template(page)
            except RuntimeError:
                print("验证后页面 URL:", page.url)
                print("验证后页面提示:", (await page.locator("body").inner_text())[:1200])
                raise
            rows, total = rows_from(first)
            print(f"登录和接口验证成功：本页 {len(rows)} 行，总数 {total!r}。")
            print("请求模板：", json.dumps(template, ensure_ascii=False))
            save_session(profile, template, auth_headers)
            print(f"认证会话已保存到：{session_path(profile)}（权限 600）")
        finally:
            await context.close()


async def run(profile: Path, output_dir: Path, pages_to_fetch: int, page_size: int | None,
              page_key_arg: str | None, size_key_arg: str | None, page_base_arg: int | None,
              headless: bool) -> None:
    if not profile.exists():
        raise RuntimeError(f"找不到会话目录 {profile}。先运行 --setup。")
    async with async_playwright() as pw:
        saved = load_session(profile)
        if saved:
            template, headers = saved
            template = refresh_month_dates(template)
            api = await pw.request.new_context(extra_http_headers=headers)
            try:
                first_response = await api.post(
                    API_URL,
                    data=make_page_body(template, page_key_arg or find_key(template, PAGE_KEYS) or "page", page_base_arg or 1,
                                        size_key_arg or find_key(template, SIZE_KEYS), page_size),
                )
                first = await parse_response(first_response)
            except Exception:
                await api.dispose()
                raise
            context = None
        else:
            context = await pw.firefox.launch_persistent_context(str(profile), headless=headless)
            try:
                page = context.pages[0] if context.pages else await context.new_page()
                template, first, _ = await capture_template(page)
                api = context.request
            except Exception:
                await context.close()
                raise

        try:
            page_key = page_key_arg or find_key(template, PAGE_KEYS)
            size_key = size_key_arg or find_key(template, SIZE_KEYS)
            if not page_key:
                raise RuntimeError("无法从请求体识别分页字段。请用 --page-key 指定，例如 --page-key page。")
            observed_page = as_int(template.get(page_key))
            page_base = page_base_arg if page_base_arg is not None else (observed_page if observed_page in (0, 1) else 1)
            effective_size = page_size if page_size is not None else as_int(template.get(size_key)) if size_key else None
            if effective_size is not None and effective_size <= 0:
                effective_size = None

            all_rows: list[dict[str, Any]] = []
            page_results: list[dict[str, Any]] = []
            first_rows, total = rows_from(first)
            all_rows.extend(first_rows)
            page_results.append({"page": page_base, "row_count": len(first_rows), "total": total})

            for offset in range(1, pages_to_fetch):
                requested_page = page_base + offset
                body = make_page_body(template, page_key, requested_page, size_key, effective_size)
                api_response = await api.post(API_URL, data=body,
                                              headers={"client_id": "eplus_web", "X-Service-Id": "ass-report"})
                if api_response.status in (401, 403):
                    raise RuntimeError("登录会话已失效。请重新运行 --setup-server。")
                value = await parse_response(api_response)
                rows, page_total = rows_from(value)
                all_rows.extend(rows)
                page_results.append({"page": requested_page, "row_count": len(rows), "total": page_total})
                if not rows:
                    break

            json_path, csv_path = write_outputs(output_dir, all_rows, page_results)
            print(f"完成：{len(all_rows)} 行，已写入\n  {json_path}\n  {csv_path}")
        finally:
            if context is not None:
                await context.close()
            else:
                await api.dispose()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--setup", action="store_true", help="首次运行：打开可见 Firefox，手动登录并保存会话")
    parser.add_argument("--setup-server", action="store_true", help="Linux 无图形服务器：在终端输入网站密码和手机验证码")
    parser.add_argument("--run", action="store_true", help="使用已保存会话抓取报表")
    parser.add_argument("--profile", type=Path, default=DEFAULT_PROFILE)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--pages", type=int, default=3, help="抓取页数，默认 3")
    parser.add_argument("--page-size", type=int, default=None, help="覆盖请求中的每页数量")
    parser.add_argument("--page-key", default=None, help="分页字段名，默认自动识别")
    parser.add_argument("--size-key", default=None, help="每页数量字段名，默认自动识别")
    parser.add_argument("--page-base", type=int, choices=(0, 1), default=None, help="页码从 0 还是 1 开始，默认按请求自动判断")
    parser.add_argument("--headed", action="store_true", help="运行抓取时显示浏览器窗口")
    args = parser.parse_args()
    if args.pages < 1:
        parser.error("--pages 必须大于 0")
    if sum(bool(x) for x in (args.setup, args.setup_server, args.run)) != 1:
        parser.error("请在 --setup、--setup-server、--run 中选择一个")
    try:
        if args.setup:
            asyncio.run(setup(args.profile))
        elif args.setup_server:
            asyncio.run(setup_server(args.profile))
        else:
            asyncio.run(run(args.profile, args.output_dir, args.pages, args.page_size,
                            args.page_key, args.size_key, args.page_base, not args.headed))
        return 0
    except KeyboardInterrupt:
        return 130
    except Exception as exc:
        print(f"错误：{exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

