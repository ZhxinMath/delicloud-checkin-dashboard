#!/usr/bin/env python3
"""Browser-assisted Delicloud authentication for the dashboard."""
from __future__ import annotations

import asyncio
import json
import os
import subprocess
import threading
from datetime import datetime
from pathlib import Path
from typing import Any

from playwright.async_api import async_playwright, TimeoutError as PlaywrightTimeoutError

BASE_DIR = Path(__file__).resolve().parent
JOB_DIR = BASE_DIR.parent
SCRAPER = JOB_DIR / "delicloud_month_report.py"
PROFILE = JOB_DIR / "browser-profile"
SESSION_FILE = PROFILE / "delicloud-session.json"
REPORT_DIR = Path(os.environ.get("DELICLOUD_OUTPUT_DIR", Path.home() / "delicloud-reports"))
MONTH_URL = "https://v2-eapp.delicloud.com/checkin2/web/checkIn/month"
API_PATH = "/ass/api/v2.0/schedule/findMonthReport"


def load_secret_env() -> dict[str, str]:
    path = JOB_DIR / "web-auth.env"
    values: dict[str, str] = {}
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            if not line.strip() or line.lstrip().startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip()
    values.update({k: v for k, v in os.environ.items() if k.startswith("DELICLOUD_")})
    return values


class AuthManager:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._state: dict[str, Any] = {
            "status": "idle",
            "message": "认证会话可用于刷新报表。",
            "updated_at": datetime.now().isoformat(timespec="seconds"),
        }
        self._loop_ready = threading.Event()
        self._loop: asyncio.AbstractEventLoop | None = None
        self._thread = threading.Thread(target=self._loop_thread, name="delicloud-auth", daemon=True)
        self._thread.start()
        self._loop_ready.wait(10)
        if self._loop is None:
            raise RuntimeError("认证后台线程启动失败")

    def _loop_thread(self) -> None:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        self._loop = loop
        self._loop_ready.set()
        loop.run_forever()

    def _set(self, **values: Any) -> None:
        with self._lock:
            self._state.update(values)
            self._state["updated_at"] = datetime.now().isoformat(timespec="seconds")

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            state = dict(self._state)
        state["has_session"] = SESSION_FILE.exists()
        return state

    def _submit(self, coroutine):
        assert self._loop is not None
        return asyncio.run_coroutine_threadsafe(coroutine, self._loop)

    def start(self) -> bool:
        with self._lock:
            if self._state["status"] in {"starting", "waiting_code", "verifying"}:
                return False
            self._state.update(status="starting", message="正在登录并请求验证码…")
        self._submit(self._start()).add_done_callback(self._finish_callback)
        return True

    def verify(self, code: str) -> bool:
        code = str(code).strip()
        if not code or len(code) > 12:
            raise ValueError("验证码格式不正确")
        with self._lock:
            if self._state["status"] != "waiting_code":
                return False
            self._state.update(status="verifying", message="正在验证验证码…")
        self._submit(self._verify(code)).add_done_callback(self._finish_callback)
        return True

    def _finish_callback(self, future) -> None:
        try:
            future.result()
        except Exception as exc:  # pragma: no cover - surfaced in status endpoint
            self._set(status="error", message=str(exc))

    async def _start(self) -> None:
        secrets = load_secret_env()
        phone = secrets.get("DELICLOUD_PHONE", "")
        password = secrets.get("DELICLOUD_PASSWORD", "")
        if not phone or not password:
            raise RuntimeError("服务器缺少 DELICLOUD_PHONE 或 DELICLOUD_PASSWORD")
        self._pw = await async_playwright().start()
        self._context = await self._pw.firefox.launch_persistent_context(str(PROFILE), headless=True)
        self._page = self._context.pages[0] if self._context.pages else await self._context.new_page()
        try:
            await self._page.goto(MONTH_URL, wait_until="domcontentloaded", timeout=60_000)
            await self._page.wait_for_timeout(1_500)
            phone_input = self._page.locator("input[placeholder*='手机号码']")
            password_input = self._page.locator("input[placeholder*='密码']")
            if await phone_input.count() and await password_input.count():
                await phone_input.fill(phone)
                await password_input.fill(password)
                await self._page.get_by_role("button", name="登 录").click()
                await self._page.wait_for_timeout(2_500)
            body = await self._page.locator("body").inner_text()
            if "密码错误" in body or "登录失败" in body:
                raise RuntimeError("得力 e+ 网站登录失败，请检查服务器保存的网站密码")
            code_input = self._page.locator("input[placeholder*='验证码'], input[placeholder*='短信'], input[placeholder*='动态码']")
            visible = [code_input.nth(i) for i in range(await code_input.count()) if await code_input.nth(i).is_visible()]
            if visible:
                send_code = self._page.get_by_text("获取验证码", exact=True)
                if await send_code.count() and await send_code.first.is_visible():
                    await send_code.first.click()
                self._code_input = visible[-1]
                self._set(status="waiting_code", message="验证码已发送，请在此输入短信验证码")
                return
            await self._complete_login()
        except Exception:
            await self._close_browser()
            raise

    async def _verify(self, code: str) -> None:
        try:
            await self._code_input.fill(code)
            confirm = self._page.get_by_role("button", name="确 定")
            if await confirm.count() and await confirm.first.is_visible():
                await confirm.first.click()
            else:
                await self._code_input.press("Enter")
            await self._page.wait_for_timeout(2_500)
            body = await self._page.locator("body").inner_text()
            if any(x in body for x in ("验证码错误", "验证失败", "验证码已过期")):
                raise RuntimeError("验证码错误、过期或已被使用")
            await self._complete_login()
        except Exception:
            await self._close_browser()
            raise

    async def _complete_login(self) -> None:
        if "v2-web.delicloud.com" in self._page.url:
            app_link = self._page.get_by_text("综合签到", exact=True)
            if await app_link.count() and await app_link.first.is_visible():
                before = set(self._context.pages)
                await app_link.first.click()
                await self._page.wait_for_timeout(4_000)
                new_pages = [p for p in self._context.pages if p not in before]
                if new_pages:
                    self._page = new_pages[-1]
        try:
            async with self._page.expect_request(lambda r: API_PATH in r.url and r.method == "POST", timeout=60_000) as req_info:
                await self._page.goto(MONTH_URL, wait_until="domcontentloaded")
            request = await req_info.value
        except PlaywrightTimeoutError as exc:
            raise RuntimeError("登录后未能打开综合签到月报页面") from exc
        response = await request.response()
        if response is None:
            raise RuntimeError("月报接口没有响应")
        raw = request.post_data or "{}"
        template = json.loads(raw)
        value = json.loads(await response.text())
        if value.get("code") not in (None, 0, "0"):
            raise RuntimeError(f"月报接口返回错误：{value.get('msg')!r}")
        headers = await request.all_headers()
        session = {
            "saved_at": datetime.now().isoformat(timespec="seconds"),
            "template": template,
            "headers": {
                "Authorization": headers.get("authorization", ""),
                "org_id": headers.get("org_id", ""),
                "member_id": headers.get("member_id", ""),
                "client_id": headers.get("client_id", "eplus_web"),
                "X-Service-Id": headers.get("x-service-id", "ass-report"),
            },
        }
        if not session["headers"]["Authorization"]:
            raise RuntimeError("未能获取接口认证令牌")
        PROFILE.mkdir(parents=True, exist_ok=True)
        SESSION_FILE.write_text(json.dumps(session, ensure_ascii=False, indent=2), encoding="utf-8")
        os.chmod(SESSION_FILE, 0o600)
        await self._close_browser()
        self._set(status="refreshing", message="登录成功，正在刷新报表…")
        await asyncio.to_thread(self._refresh_report)
        self._set(status="ready", message="登录成功，报表已刷新")

    def _refresh_report(self) -> None:
        result = subprocess.run(
            [str(JOB_DIR / "venv311/bin/python"), str(SCRAPER), "--run", "--pages", "3",
             "--profile", str(PROFILE), "--output-dir", str(REPORT_DIR)],
            capture_output=True, text=True, timeout=180,
        )
        if result.returncode != 0:
            raise RuntimeError((result.stderr or result.stdout or "刷新报表失败")[-1000:])

    async def _close_browser(self) -> None:
        context = getattr(self, "_context", None)
        pw = getattr(self, "_pw", None)
        self._context = None
        self._pw = None
        if context is not None:
            await context.close()
        if pw is not None:
            await pw.stop()

    def refresh_report(self) -> tuple[bool, str]:
        try:
            self._refresh_report()
            self._set(status="ready", message="报表已刷新")
            return True, "报表已刷新"
        except Exception as exc:
            message = str(exc)
            if "会话已失效" in message or "401" in message or "403" in message:
                self._set(status="auth_required", message="认证已过期，请点击发送验证码")
            else:
                self._set(status="error", message=message)
            return False, message
