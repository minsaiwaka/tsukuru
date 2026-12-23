"""Local-only HTTP API and independent NDJSON subscribers."""

import asyncio
import hmac
import json
import os
import secrets
import sys
import threading
import webbrowser

from aiohttp import web

from .agent import Agent
from .engine import ROOT, EngineError, dump
from .tools import check
from .workspace import Workspace

HEADERS = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; media-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
}
LIMITS = {"run": 17_000_000, "avatar": 1_450_000, "vault": 250_000}
TYPES = {
    ".html": "text/html",
    ".svg": "image/svg+xml",
    ".js": "text/javascript",
    ".css": "text/css",
}


async def stream(request, agent):
    response = web.StreamResponse(
        headers={**HEADERS, "Content-Type": "application/x-ndjson; charset=utf-8"}
    )
    queue = agent.subscribe()
    try:
        await response.prepare(request)
        while True:
            event = await queue.get()
            await response.write((dump(event) + "\n").encode())
            if event["type"] in ("done", "fail", "paused"):
                break
        await response.write_eof()
    except (ConnectionError, asyncio.CancelledError):
        pass
    finally:
        agent.subscribers.discard(queue)
    return response


class Server:
    def __init__(self, engine, opts):
        self.engine = engine
        self.opts = opts
        self.workspace = None
        self.secret = secrets.token_hex(28)
        self.lock = asyncio.Lock()
        self.host = ""
        self.assets = {
            ("/" if p.name == "index.html" else "/" + p.name): p
            for p in (ROOT / "web").iterdir()
            if p.is_file() and p.suffix in TYPES and not p.is_symlink()
        }

    async def route(self, session, op, body):
        async with self.lock:
            if op.startswith("auth/"):
                result = await self.engine.call(
                    "auth", _session=session, route="/" + op, body=body
                )
                if result.get("locked") or result.get("session"):
                    if self.workspace and self.workspace.agent:
                        self.workspace.agent.cancel()
                    self.engine.session = result.get("session", "")
                    self.workspace = None
                    if self.engine.session:
                        workspace = Workspace(self.engine, self.lock)
                        await workspace.init(self.opts.project, self.opts.demo)
                        self.workspace = workspace
                return result
            ticket = await self.engine.call(
                "ping", _session=session, _active=op not in ("live", "ping")
            )
            if not self.workspace or session != self.workspace.session:
                raise EngineError("账户已锁定。", "LOCKED")
            if op in ("ping", "activity"):
                return ticket
            return await self.workspace.handle(op, body)

    async def handle(self, request):
        try:
            check(request.headers.get("Host") == self.host, "Host 不匹配")
            if request.method == "GET":
                path = self.assets.get(request.path)
                if not path:
                    return web.Response(status=404, headers=HEADERS)
                return web.Response(
                    body=path.read_bytes(),
                    headers=HEADERS,
                    content_type=TYPES[path.suffix],
                    charset="utf-8",
                )
            origin = "http://" + self.host
            check(
                request.method == "POST"
                and hmac.compare_digest(
                    request.headers.get("X-Tsukuru", ""), self.secret
                )
                and request.headers.get("Origin", origin) == origin,
                "当前窗口已失效，请用启动器链接重新打开。",
            )
            op = request.path[1:]
            limit = LIMITS.get(op, 50_000)
            raw = bytearray()
            async for chunk in request.content.iter_chunked(65536):
                raw.extend(chunk)
                check(len(raw) < limit * 4, "输入过长。")
            check(len(raw.decode("utf-8")) < limit, "输入过长。")
            body = json.loads(raw or b"{}")
            check(isinstance(body, dict), "请求格式错误。")
            result = await self.route(
                request.headers.get("X-Tsukuru-Session", ""), op, body
            )
            if isinstance(result, Agent):
                return await stream(request, result)
            if op == "follow":
                return web.Response(
                    text=dump(result) + "\n",
                    headers=HEADERS,
                    content_type="application/x-ndjson",
                )
            return web.json_response(result, dumps=dump, headers=HEADERS)
        except (ValueError, TypeError, KeyError, OSError, RecursionError) as exc:
            status = 401 if getattr(exc, "code", None) == "LOCKED" else 400
            return web.json_response(
                {"error": str(exc)}, status=status, headers=HEADERS, dumps=dump
            )


async def serve(engine, opts):
    server = Server(engine, opts)
    app = web.Application()
    app.router.add_route("*", "/{path:.*}", server.handle)
    runner = web.AppRunner(app, access_log=None, shutdown_timeout=2)
    await runner.setup()
    # A customized OS ephemeral range can include ports blocked by browsers.
    for attempt in range(16):
        site = web.TCPSite(runner, "127.0.0.1", 49152 + secrets.randbelow(16384))
        try:
            await site.start()
            break
        except OSError:
            await site.stop()
            if attempt == 15:
                raise
    server.host = f"127.0.0.1:{runner.addresses[0][1]}"
    url = f"http://{server.host}/#{server.secret}"
    print(url, flush=True)
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    if os.getenv("TSUKURU_DESKTOP") == "1":

        def watch():
            sys.stdin.buffer.read()
            loop.call_soon_threadsafe(stop.set)

        threading.Thread(target=watch, daemon=True).start()
    elif not opts.no_open:
        webbrowser.open(url)
    try:
        await stop.wait()
    finally:
        if server.workspace and server.workspace.agent:
            agent = server.workspace.agent
            agent.cancel()
            await engine.call("stop")
        await runner.cleanup()
