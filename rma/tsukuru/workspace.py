"""One unlocked user's conversations, draft lifecycle and in-flight task."""

from __future__ import annotations

import asyncio
import os
import re
import time
from hashlib import sha256
from pathlib import Path
from uuid import uuid4

from .agent import Agent, Unavailable
from .design import finding_text
from .engine import EngineError
from .tools import check, definitions, local, project_path


def totals(rows):
    known = sum(x.get("total") or 0 for x in rows)
    missing = sum(x.get("total") is None for x in rows)
    fields = {}
    for k in ("input", "output", "total", "cache", "reasoning"):
        fields[k] = (
            sum(r[k] for r in rows) if all(r.get(k) is not None for r in rows) else None
        )
    return dict(requests=len(rows), known=known, missing=missing, **fields)


def uid():
    return str(uuid4())


class Workspace:
    def __init__(self, engine, lock):
        self.engine = engine
        self.session = engine.session
        self.lock = lock
        self.agent = None
        self.grant = None
        self.notice = ""
        self.conflict = False
        self.probe = None
        self.project = {}
        self.messages = []
        self.log = []

    async def call(self, op, **data):
        return await self.engine.call(op, _session=self.session, **data)

    async def read(self, key, fallback=None):
        return await self.call("read", key=key, fallback=fallback)

    async def save(self, key, value):
        await self.call("save", key=key, value=value)

    async def init(self, explicit, demo):
        self.meta = await self.call("init")
        self.tasks = self.meta.pop("tasks")
        self.paused = {r["sid"]: r for r in self.meta.pop("paused")}
        self.base = Path(self.meta.pop("accountBase"))
        self.threads = await self.read("threads", [])
        self.language = await self.read("language", "en")
        favorites = [
            p
            for p in await self.read("local-projects", [])
            if isinstance(p, str) and Path(p).is_dir()
        ]
        self.meta["native"]["favorites"] = favorites
        initial = explicit or next(iter(favorites), "")
        try:
            await self.load(root="" if demo else initial)
        except (ValueError, OSError) as e:
            await self.load()
            self.notice = f"工程未打开 · {e}"
        for row in sorted(self.paused.values(), key=lambda j: -j["started"]):
            if (explicit or demo) and row["root"] != self.root:
                continue
            try:
                await self.load(sid=row["sid"])
            except ValueError:
                self.notice = "上次任务的工程无法加载。"
            break

    @property
    def root(self):
        return self.project.get("root", "")

    @property
    def info(self):
        return self.project["info"]

    @property
    def rev(self):
        return self.project["rev"]

    @property
    def readings(self):
        return [
            r
            for m in self.messages
            if m.get("owner") == self.sid
            for r in m.get("readings", [])
        ]

    @property
    def access(self):
        return (
            {"mode": "full", "id": self.grant} if self.grant else {"mode": "standard"}
        )

    async def load(self, sid=None, root=""):
        messages = []
        log = []
        notice = ""
        if sid:
            check(
                any(r["sid"] == sid for r in self.threads + self.tasks)
                or sid in self.paused,
                "对话不存在。",
            )
            data = await self.call("restore", id=sid)
            proj = data["project"]
            messages = data["messages"]
            log = data["log"]
            if data.get("conflict"):
                sid = None
                notice = "旧草稿与当前工程冲突。已打开新会话，旧记录保留。"
                changes = [
                    f"{e['file']} · {e.get('name', '')} · {e.get('summary', '')}"
                    for e in data.get("drafts") or []
                ]
                messages.append(
                    {"role": "assistant", "content": "\n".join([notice, *changes])}
                )
        else:
            proj = await self.call("open", root=project_path(root))
        if self.root != proj["root"] or log:
            self.grant = None
        self.project = proj
        self.stamp = proj["stamp"]
        self.sid = sid or uid()
        self.notice = notice
        self.messages = messages
        self.log = log
        self.probe = None
        self.conflict = False
        self.note_key = "notes-" + sha256((self.root or "demo").encode()).hexdigest()
        self.note = await self.read(self.note_key, {"text": "", "revision": ""})
        if self.root:
            recent = self.meta["native"]["favorites"]
            paths = [self.root] + [
                v for v in recent if os.path.normcase(v) != os.path.normcase(self.root)
            ]
            self.meta["native"]["favorites"] = paths[:10]
            await self.save("local-projects", paths[:10])

    async def record(self, *, commit=False, messages=None, log=None):
        messages = self.messages if messages is None else messages
        log = self.log if log is None else log
        data = await self.call(
            "commit" if commit else "record", sid=self.sid, messages=messages, log=log
        )
        self.messages = messages
        self.log = log
        if commit:
            self.project = data["project"]
        self.tasks = data["tasks"] + [t for t in self.tasks if t["sid"] != self.sid]
        title = next(
            (m["content"][:48] for m in reversed(messages) if m["role"] == "user"),
            "新对话",
        )
        item = {
            "sid": self.sid,
            "title": title,
            "project": self.info["title"],
            "root": self.root,
        }
        self.threads = [item] + [t for t in self.threads if t["sid"] != self.sid][:79]
        if data["warning"]:
            self.notice = data["warning"]
        try:
            await self.save("threads", self.threads)
        except EngineError:
            self.notice = "会话已保存，最近对话索引写入失败。"

    async def snapshot(self):
        state = await self.call(
            "snapshot",
            sid=self.sid,
            language=self.language,
            tasks=sorted(self.tasks, key=lambda r: -r["started"]),
            threads=self.threads,
            log=self.log,
            memory=self.note["text"],
        )
        if state.get("recovery"):
            j = state["recovery"]
            j["usage"] = totals(j.pop("readings"))
        state.update(
            self.meta,
            sid=self.sid,
            access=self.access,
            notice=self.notice,
            notes=self.note,
            history=self.messages,
            usage=totals(self.readings),
            paused=list(self.paused.values()),
            active=self.agent.info if self.agent else None,
        )
        return state

    async def sync(self):
        if not self.root or self.agent or self.sid in self.paused:
            return
        try:
            stamp = await self.call("stamp")
            if self.stamp == stamp:
                self.probe = None
                self.conflict = False
            elif not self.probe or self.probe[0] != stamp:
                self.probe = (stamp, time.monotonic())
            elif not self.conflict and time.monotonic() - self.probe[1] >= 0.65:
                self.project = await self.call("reload", log=self.log)
                self.stamp = self.project["stamp"]
                self.probe = None
                self.notice = ""
                if self.messages:
                    await self.record()
        except (ValueError, OSError):
            self.conflict = True

    async def fresh(self, b):
        check(b.get("rev") == self.rev, "工程版本已变化，请刷新后重试。")
        check(not self.conflict, "工程有外部修改，请在新会话中载入最新工程。")
        check(
            self.stamp == await self.call("stamp"), "工程刚刚保存，等待自动同步后重试。"
        )

    async def drop(self):
        self.paused.pop(self.sid, None)
        try:
            await self.call("clear", sid=self.sid)
        except EngineError:
            self.notice = "清理旧任务记录失败。"

    async def start(self, b):
        check(b.get("focus") == self.project["focus"], "另一个窗口已切换地图，请刷新。")
        check(
            isinstance(b.get("text"), str)
            and 0 < len(b["text"].strip())
            and len(b["text"]) < 14000,
            "请输入 1–13999 字的任务。",
        )
        check(isinstance(b.get("task"), str) and b["task"], "缺少任务标识。")
        check(b.get("grant") == self.grant, "当前权限已改变，请刷新。")
        auto = bool(
            self.grant
            and not b.get("resume")
            and (not self.info["pending"] or not self.root)
        )
        if not any(t["sid"] == self.sid for t in self.threads):
            await self.record()
        agent = Agent(self.call, b)
        self.engine.listener = agent.emit
        try:
            await self.call(
                "start",
                body=b,
                sid=self.sid,
                language=self.language,
                log=self.log,
                memory=self.note["text"],
                history=self.messages,
                readings=self.readings,
                auto=auto,
                extras=definitions(self.info),
            )
        except Exception:
            self.engine.listener = None
            raise
        self.paused.pop(self.sid, None)
        self.agent = agent
        agent.runner = asyncio.create_task(self.execute(agent, auto))
        return agent

    async def complete(self, outcome, auto):
        self.notice = ""
        findings = outcome.get("findings", [])
        if findings:
            m = outcome["pair"][-1]
            m["state"] = "未完成"
            if m.get("stage") and "passed" in m["stage"]:
                m["stage"]["passed"] = False
            m["timeline"].append(
                {
                    "type": "map_review",
                    "at": int(time.time() * 1000),
                    "findings": findings,
                }
            )
            banner = {
                "zh-CN": "地图复核发现新增问题，草稿待确认。",
                "ja": "新しいマップの問題を確認してください。",
                "ko": "새로 발견한 맵 문제를 검토하세요.",
            }.get(self.language, "New map findings. Review the draft before applying.")
            details = [finding_text(r, self.language) for r in findings[:5]]
            m["content"] += "\n\n" + banner + "\n" + "\n".join(details)
            auto = False
            self.grant = None
        await self.record(
            commit=True, messages=self.messages + outcome["pair"], log=outcome["log"]
        )
        last = self.messages[-1]
        if auto and last.get("changes"):
            if outcome["steered"]:
                last["timeline"].append(
                    {
                        "type": "delivery",
                        "mode": "full",
                        "result": "held",
                        "reason": "steered",
                        "at": int(time.time() * 1000),
                    }
                )
            else:
                result = await self.call("deliver", message=last)
                self.messages[-1] = result["message"]
                if not result["ok"]:
                    self.grant = None
                elif self.root:
                    self.log = []
                    try:
                        self.project = await self.call(
                            "open", root=self.root, focus=self.project["focus"]
                        )
                        self.stamp = self.project["stamp"]
                    except ValueError:
                        self.conflict = True
                        self.grant = None
                        self.notice = "写入已完成，请重新打开工程。"
            try:
                await self.record()
            except EngineError:
                self.notice = "交付结果已产生，会话记录保存失败。"
        await self.drop()

    async def execute(self, agent, auto):
        event = {"type": "fail", "error": "账户已锁定。"}
        try:
            try:
                outcome = await agent.run(self.stamp)
                async with self.lock:
                    check(not agent.canceled, "已停止。")
                    await self.complete(outcome, auto)
                    event = {"type": "done"}
            except Exception as e:  # noqa: BLE001 - terminate the task stream on any worker failure
                async with self.lock:
                    if self.engine.session != self.session:
                        return
                    error = "已停止。本轮草稿已撤回。" if agent.canceled else str(e)
                    pause = (
                        isinstance(e, Unavailable)
                        or getattr(e, "code", None) == "CHECKPOINT_PAUSE"
                    )
                    failure = await self.call(
                        "failure", error=error, pause=pause, canceled=agent.canceled
                    )
                    if "paused" in failure:
                        self.paused[self.sid] = failure["paused"]
                        self.notice = error
                        event = {"type": "paused", "error": error}
                    else:
                        await self.record(messages=self.messages + failure["pair"])
                        await self.drop()
                        event = {"type": "fail", "error": error}
        except Exception as e:  # noqa: BLE001 - terminate the task stream on any worker failure
            event = {"type": "fail", "error": str(e)}
        finally:
            async with self.lock:
                self.agent = None
                if self.engine.session == self.session:
                    self.engine.listener = None
                    try:
                        await self.call("end")
                        event["state"] = await self.snapshot()
                    except EngineError as e:
                        event = {"type": "fail", "error": str(e)}
                agent.emit(event)

    def delivered(self, status):
        for m in self.messages:
            if m.get("owner") == self.sid and m.get("delivery") == "草稿":
                m["delivery"] = status

    async def handle(self, op, b):
        if op == "state":
            return await self.snapshot()
        if op == "live":
            await self.sync()
            return {
                "sid": self.sid,
                "conflict": self.conflict,
                "sync": not self.agent and b.get("rev") != self.rev,
                "live": await self.call("live"),
            }
        if op == "models":
            slots = await self.read("models", {})
            kind = b.get("kind")
            if not kind:
                return slots
            config = b.get("config")
            await self.call("models", kind=kind, config=config)
            if config and b.get("keep") is True:
                slots[kind] = dict(config, kind=kind, keep=True)
            else:
                slots.pop(kind, None)
            await self.save("models", slots)
            return {"ok": True}
        if op == "avatar":
            return await self.call("avatar", data=b.get("data"))
        if op == "research-key":
            if "value" in b:
                check(re.fullmatch(r"[!-~]{0,300}", b["value"]), "无效的 Key。")
                await self.save("research", b["value"])
            return {"configured": bool(await self.read("research", ""))}
        check(b.get("sid") == self.sid, "另一个窗口切换了会话，请刷新。")
        if op == "follow" and not self.agent:
            return {"type": "done", "state": await self.snapshot()}
        if op in ("stop", "steer", "pause", "follow"):
            check(self.agent and b.get("task") == self.agent.task, "该任务已结束。")
            if op == "follow":
                return self.agent
            if op == "stop":
                self.agent.cancel()
            await self.call(op, text=b.get("text"))
            return {"ok": True}
        check(not self.agent, "当前任务尚未结束。")
        if self.sid in self.paused and op in (
            "undo",
            "apply",
            "discard",
            "memory",
            "link",
            "production",
        ):
            raise ValueError("请先处理未结束的任务。")
        if (
            op == "run"
            and b.get("resume")
            and self.sid in self.paused
            and self.stamp != await self.call("stamp")
        ):
            old = self.sid
            await self.load(sid=old)
            check(self.sid == old, "原会话草稿已冲突。")
            b["rev"] = self.rev
        if op in (
            "run",
            "play",
            "editorPlay",
            "cell",
            "apply",
            "link",
            "export",
            "undo",
            "local",
        ):
            await self.fresh(b)
        if op == "run":
            return await self.start(b)
        if op == "local":
            return await local(self.call, self.info, {**b, "language": self.language})
        if op in (
            "detect",
            "pick",
            "editor",
            "editorPlay",
            "play",
            "link",
            "deliveries",
        ):
            return await self.call(op)
        if op in ("release", "reveal"):
            return await self.call(op, folder=b.get("folder"))
        if op == "cell":
            return await self.call(
                "cell",
                language=self.language,
                mapId=b.get("mapId"),
                x=b.get("x"),
                y=b.get("y"),
            )
        if op == "vault":
            return await self.call(
                "vault",
                **{
                    k: b[k]
                    for k in (
                        "exportNotes",
                        "mkdir",
                        "move",
                        "save",
                        "name",
                        "query",
                        "offset",
                    )
                    if k in b
                },
            )
        if op == "diff":
            check(b.get("rev") == self.rev, "草稿版本已变更。")
            return await self.call("diff", index=b.get("index"))
        if op == "production":
            check(
                b.get("root") == self.root and b.get("rev") == self.rev,
                "请刷新当前工程。",
            )
            check(
                not any(
                    j.get("assignment") and j["root"] == self.root
                    for j in self.paused.values()
                ),
                "请先处理暂停任务。",
            )
            if b.get("operation") == "review":
                await self.fresh(b)
            await self.call("production", sid=self.sid, body=b)
        elif op == "access":
            if b.get("mode") == "standard":
                self.grant = None
            else:
                check(
                    b.get("mode") == "full"
                    and b.get("intent") == "enable-auto-delivery"
                    and b.get("root") == self.root
                    and b.get("rev") == self.rev,
                    "请在当前工程选择权限。",
                )
                check(not self.root or not self.info["pending"], "请先处理原有草稿。")
                self.grant = uid()
        elif op == "language":
            check(
                b.get("language") in ("zh-CN", "en", "ja", "ko"), "Unsupported language"
            )
            await self.save("language", b["language"])
            self.language = b["language"]
        elif op == "memory":
            check(
                b.get("revision") == self.note["revision"],
                "工程约定已修改，请重新打开。",
            )
            check(
                isinstance(b.get("text"), str) and len(b["text"]) <= 6000,
                "工程约定最多 6000 字。",
            )
            self.note = {"text": b["text"].strip(), "revision": uid()}
            await self.save(self.note_key, self.note)
        elif op == "abandon":
            check(
                self.sid in self.paused and self.paused[self.sid]["id"] == b.get("id"),
                "任务已结束。",
            )
            await self.record(
                messages=self.messages + await self.call("abandon", sid=self.sid)
            )
            await self.drop()
        elif op in ("newMV", "newRGSS"):
            root = Path(b.get("root", ""))
            check(
                root.is_absolute()
                and not root.resolve().is_relative_to(self.base.resolve()),
                "请在账户目录外选择新工程完整路径。",
            )
            version = b.get("version") if op == "newRGSS" else None
            check(
                op == "newMV" or version in self.meta["native"]["legacy"],
                "Missing RPG Maker installation",
            )
            await self.load(
                root=await self.call(
                    "create", root=str(root), version=version, language=self.language
                )
            )
        elif op == "open":
            await self.load(b.get("id"), b.get("root", ""))
        elif op == "focus":
            await self.call("focus", mapId=b["mapId"])
            self.project["focus"] = b["mapId"]
        elif op == "reload":
            await self.call("catalog")
        elif op == "toggle":
            await self.call(
                "toggle", key=b.get("key"), on=bool(b.get("on")), trust=b.get("trust")
            )
        elif op == "clear":
            await self.load(root=self.root)
        elif op == "undo":
            check(self.log, "没有可撤销的草稿。")
            task = self.log[-1]["taskId"]
            prior = [x for x in self.log if x["taskId"] != task]
            count = len(self.info["pending"])
            self.project = await self.call("reload", log=prior)
            for m in self.messages:
                if m.get("taskId") == task:
                    m["delivery"] = "已撤销"
            count -= len(self.info["pending"])
            self.messages.append(
                {"role": "assistant", "content": f"已撤销上一批 {count} 项草稿。"}
            )
            await self.record(log=prior)
        elif op == "discard":
            check(b.get("rev") == self.rev, "草稿发生变化。")
            self.project = await self.call("open", root=self.root)
            self.stamp = self.project["stamp"]
            self.conflict = False
            self.delivered("已放弃")
            self.messages.append(
                {"role": "assistant", "content": "已放弃草稿，重新读取工程。"}
            )
            await self.record(log=[])
        elif op in ("export", "apply"):
            if op == "apply":
                check(b.get("intent") == "save-reviewed-draft", "请先核对草稿。")
            folder = await self.call(op, rev=self.rev)
            content = "已保存到加密工作区，原工程未改动。"
            if op == "apply":
                self.project = await self.call(
                    "open", root=self.root, focus=self.project["focus"]
                )
                self.stamp = self.project["stamp"]
                self.log = []
                self.notice = ""
                self.delivered("已写入")
                content = (
                    "改动已写入工程。备份在 before 目录。请在编辑器中重新打开工程。"
                )
            self.messages.append(
                {"role": "assistant", "content": content, "folder": folder}
            )
            await self.record()
        else:
            raise ValueError("未定义请求。")
        return await self.snapshot()
