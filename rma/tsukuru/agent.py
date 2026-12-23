"""Agent driver. One model request or acknowledged tool per iteration."""

from __future__ import annotations

import asyncio
import json
import re
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime

import aiohttp

from .engine import EngineError
from .tools import check


class Unavailable(Exception):
    """A resumable failure, provided no external action is in flight."""


class ContextLimit(Exception):
    pass


def retry_delay(header, attempt):
    try:
        wait = float(header or 0)
    except ValueError:
        try:
            wait = (parsedate_to_datetime(header) - datetime.now(UTC)).total_seconds()
        except (TypeError, ValueError, OverflowError):
            wait = 0
    if wait > 8:
        raise Unavailable("模型要求稍后重试，进度已保存。")
    return max(0.4 * 2**attempt, wait)


async def stream_response(lines, emit):
    calls = {}
    text = []
    reasoning = []
    size = 0
    model = usage = reason = None
    done = False
    try:
        async for raw in lines:
            size += len(raw)
            if size > 4_000_000:
                raise Unavailable("模型流超过 4 MB。")
            if not raw.startswith(b"data:"):
                continue
            data = raw[5:].strip()
            if not data:
                continue
            if data == b"[DONE]":
                done = True
                continue
            frame = json.loads(data)
            if done or frame.get("error"):
                raise ValueError
            model = frame.get("model") or model
            usage = frame.get("usage") or usage
            if not frame.get("choices"):
                continue
            row = frame["choices"][0]
            reason = row.get("finish_reason") or reason
            d = row.get("delta") or {}
            if d.get("content"):
                text.append(d["content"])
                emit({"type": "delta", "text": d["content"]})
            if d.get("reasoning_content"):
                reasoning.append(d["reasoning_content"])
            for piece in d.get("tool_calls") or []:
                i = piece.get("index", 0)
                if type(i) is not int or not 0 <= i < 24:
                    raise ValueError
                call = calls.setdefault(
                    i, {"type": "function", "function": {"name": "", "arguments": ""}}
                )
                if piece.get("id"):
                    call["id"] = piece["id"]
                for key in ("name", "arguments"):
                    call["function"][key] += (piece.get("function") or {}).get(
                        key
                    ) or ""
        if reason not in ("stop", "tool_calls") or (
            reason == "tool_calls" and not calls
        ):
            raise ValueError
        message = {"role": "assistant", "content": "".join(text) or None}
        if calls:
            if sorted(calls) != list(range(len(calls))):
                raise ValueError
            message["tool_calls"] = [calls[i] for i in sorted(calls)]
            if reasoning:
                message["reasoning_content"] = "".join(reasoning)
        return {
            "model": model,
            "usage": usage,
            "choices": [{"message": message, "finish_reason": reason}],
        }
    except (TypeError, ValueError, AttributeError, KeyError, IndexError) as e:
        raise Unavailable("模型流中断，未执行不完整的工具请求。") from e


def validate_response(raw, plain):
    choices = raw.get("choices")
    check(isinstance(choices, list) and choices, "模型没有返回消息。")
    row = choices[0]
    check(isinstance(row, dict), "模型响应格式错误。")
    msg = row.get("message")
    check(
        isinstance(msg, dict) and msg.get("role") == "assistant",
        "模型没有返回 assistant 消息。",
    )
    check(
        row.get("finish_reason") not in ("length", "content_filter", "error"),
        "回复被截断或阻止，未执行本批工具。",
    )
    calls = msg.get("tool_calls") or []
    check(isinstance(calls, list) and len(calls) <= 24, "工具批次格式或数量异常。")
    check(not plain or not calls, "纯对话模式不执行工具。")
    if row.get("finish_reason") == "tool_calls":
        check(calls, "缺少工具调用内容。")
    for c in calls:
        check(
            isinstance(c, dict) and isinstance(c.get("function"), dict),
            "工具调用格式错误。",
        )
        f = c.get("function", {})
        check(
            isinstance(c.get("id"), str)
            and c["id"]
            and isinstance(f.get("name"), str)
            and f["name"]
            and isinstance(f.get("arguments"), str),
            "模型返回的工具调用格式不完整。",
        )
    return msg


async def read_json(response):
    raw = bytearray()
    async for chunk in response.content.iter_chunked(65536):
        raw.extend(chunk)
        if len(raw) > 8_000_000:
            raise Unavailable("模型响应超过 8 MB。")
    try:
        data = json.loads(raw)
    except (UnicodeError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


class Agent:
    def __init__(self, call, body):
        self.call = call
        self.task = body["task"]
        self.info = {k: body.get(k) for k in ("task", "text", "provider", "model")}
        self.events = []
        self.subscribers = set()
        self.canceled = False
        self.network = None
        self.runner = None

    def emit(self, event):
        if (
            event.get("type") == "delta"
            and self.events
            and self.events[-1].get("type") == "delta"
        ):
            self.events[-1] = {
                "type": "delta",
                "text": self.events[-1]["text"] + event["text"],
            }
        else:
            self.events.append(event)
        for queue in self.subscribers:
            queue.put_nowait(event)

    def subscribe(self):
        q = asyncio.Queue()
        for event in self.events:
            q.put_nowait(event)
        self.subscribers.add(q)
        return q

    def cancel(self):
        self.canceled = True
        if self.network:
            self.network.cancel()

    async def request(self, http, api, wire):
        for attempt in range(3):
            await self.call("notify", type="requesting", model=api["model"])
            data = {}
            try:
                async with http.post(
                    api["url"],
                    headers=wire["headers"],
                    json=wire["payload"],
                    allow_redirects=False,
                ) as response:
                    status = response.status
                    await self.call(
                        "notify", type="http", status=status, attempt=attempt + 1
                    )
                    if (
                        200 <= status < 300
                        and response.content_type == "text/event-stream"
                    ):
                        data = await stream_response(response.content, self.emit)
                    else:
                        data = await read_json(response)
                    if status in (429, 502, 503, 504):
                        if attempt == 2:
                            raise Unavailable(
                                f"模型返回 HTTP {status}，两次重试未成功。"
                            )
                        delay = retry_delay(
                            response.headers.get("Retry-After"), attempt
                        )
                        await self.call(
                            "notify",
                            type="status",
                            label=f"HTTP {status} · {delay:g} 秒后重试 {attempt + 1}/2",
                        )
                    elif status in (400, 413, 422) and re.search(
                        r"context_length_exceeded|maximum context|context window|input is too long|上下文.*(长度|超限)",
                        str(data.get("error", "")),
                        re.IGNORECASE,
                    ):
                        raise ContextLimit
                    elif not 200 <= status < 300:
                        hint = {
                            400: "请检查模型 ID 和工具调用支持。",
                            401: "请检查 API Key。",
                            402: "API 余额不足。",
                        }.get(status, "请检查服务配置。")
                        raise ValueError(f"模型接口返回 {status}。{hint}")
                    else:
                        if not data:
                            raise Unavailable("模型响应不完整。")
                        if api["protocol"] != "chat":
                            data = await self.call("normalize", raw=data)
                        return validate_response(data, api["plain"])
            except (aiohttp.ClientError, TimeoutError) as e:
                raise Unavailable("连接模型失败，请核对接口地址及网络。") from e
            finally:
                await self.call(
                    "usage", usage=data.get("usage"), model=data.get("model")
                )
            await asyncio.sleep(delay)

    async def run(self, stamp):
        api = await self.call("launch")
        if api:
            state = await self.call("begin")
            async with aiohttp.ClientSession(
                timeout=aiohttp.ClientTimeout(total=90),
                cookie_jar=aiohttp.DummyCookieJar(),
                trust_env=False,
                read_bufsize=4_000_000,
            ) as http:
                while not state["done"]:
                    if self.canceled:
                        raise EngineError("已停止。")
                    if state["pending"]:
                        state = await self.call("next")
                        continue
                    wire = await self.call("prepare")
                    if wire is None:
                        break
                    self.network = asyncio.create_task(self.request(http, api, wire))
                    try:
                        answer = await self.network
                    except ContextLimit:
                        await self.call("shrink")
                        continue
                    except asyncio.CancelledError:
                        if self.canceled:
                            raise EngineError("已停止。") from None
                        raise
                    finally:
                        self.network = None
                    state = await self.call("accept", message=answer)
        return await self.call("finish", stamp=stamp)
