"""Async stdio client for the RPG Maker engine and existing encrypted workspace."""

from __future__ import annotations

import asyncio
import importlib.util
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

from .tools import analyze

FROZEN = getattr(sys, "frozen", False)
ROOT = (
    Path(sys.executable).resolve().parent.parent
    if FROZEN
    else Path(__file__).resolve().parents[1]
)


def node():
    bundled = ROOT / "runtime" / "node.exe"
    if bundled.is_file():
        return str(bundled)
    spec = importlib.util.find_spec("nodejs_wheel")
    if spec and spec.origin:
        base = Path(spec.origin).parent
        for name in ("node.exe", "bin/node"):
            if (base / name).is_file():
                return str(base / name)
    exe = shutil.which("node")
    if not exe:
        raise RuntimeError(
            "Install the engine with python -m pip install -r requirements.txt"
        )
    return exe


def dump(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


class EngineError(ValueError):
    def __init__(self, message, code=None):
        super().__init__(message)
        self.code = code


class Engine:
    def __init__(self, standalone=False):
        self.standalone = standalone
        self.seq = 0
        self.waiters = {}
        self.session = ""
        self.listener = None

    async def __aenter__(self):
        env = {k: v for k, v in os.environ.items() if not k.startswith("NODE_")}
        self.proc = await asyncio.create_subprocess_exec(
            node(),
            str(ROOT / "engine.mjs"),
            *(["--stdio"] if self.standalone else []),
            cwd=ROOT,
            env=env,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            limit=128 * 1024 * 1024,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        self.reader = asyncio.create_task(self._read())
        return self

    async def __aexit__(self, *exc):
        self.proc.stdin.close()
        try:
            await asyncio.wait_for(self.proc.wait(), 3)
        except TimeoutError:
            self.proc.kill()
            await self.proc.wait()
        await asyncio.gather(self.reader, return_exceptions=True)

    async def _send(self, data):
        self.proc.stdin.write((dump(data) + "\n").encode())
        await self.proc.stdin.drain()

    async def _read(self):
        try:
            async for raw in self.proc.stdout:
                msg = json.loads(raw)
                if "event" in msg:
                    if self.listener:
                        self.listener(msg["event"])
                elif "call" in msg:
                    try:
                        value = await asyncio.to_thread(
                            analyze, msg["name"], msg["rows"], msg["args"]
                        )
                    except (
                        ValueError,
                        KeyError,
                        TypeError,
                        IndexError,
                        AttributeError,
                        ArithmeticError,
                    ) as exc:
                        value = {"error": str(exc)}
                    await self._send({"call": msg["call"], "value": value})
                else:
                    future = self.waiters.pop(msg["id"], None)
                    if not future or future.done():
                        continue
                    if "error" in msg:
                        future.set_exception(EngineError(msg["error"], msg.get("code")))
                    else:
                        future.set_result(msg.get("value"))
        finally:
            for future in self.waiters.values():
                if not future.done():
                    future.set_exception(
                        EngineError("引擎已退出，请重新启动 Tsukuru。")
                    )
            self.waiters.clear()

    async def call(self, op, *, _session=None, _active=False, **data):
        if self.reader.done():
            raise EngineError("引擎启动失败，请检查 Node.js 24 运行环境。")
        self.seq += 1
        number = self.seq
        future = asyncio.get_running_loop().create_future()
        self.waiters[number] = future
        try:
            await self._send(
                {
                    "id": number,
                    "op": op,
                    "data": data,
                    "active": _active,
                    "session": self.session if _session is None else _session,
                }
            )
            return await future
        finally:
            self.waiters.pop(number, None)
