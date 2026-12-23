"""In-process Python engine. Desktop, CLI, web and MCP share this dispatcher."""

from __future__ import annotations

import asyncio
import difflib
import json
import re
from uuid import uuid4

from .catalog import LIVE, data_for, registry, tool, validate
from .journal import Book
from .project import Project
from .providers import ENDPOINTS, normalize
from .store import Gate, atomic, base, check, child
from .turn import Turn, pending


class EngineError(ValueError):
    def __init__(self, message, code=None):
        super().__init__(message)
        self.code = code


class Engine:
    def __init__(self, standalone=False):
        from .player import Player

        self.standalone = standalone
        self.gate = Gate()
        self.session = ""
        self.turn = None
        self.listener = None
        self.player = Player()
        self.project = None
        self.book = None

    @property
    def store(self):
        return self.gate.store

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        await self.player.close()
        self.gate.lock()

    def load(self, root, log=None, focus=None):
        p = Project(root)
        if focus in p.maps:
            p.focus = focus
        for entry in log or []:
            p.stage(entry["name"], entry["args"])
        if self.store and (
            not self.book or not self.project or self.project.root != p.root
        ):
            self.book = Book(self.store, p)
        self.project = p
        return p

    def record(self, p, sid, messages, log):
        row = dict(
            root=p.root,
            messages=messages,
            log=log,
            focus=p.focus,
            bases=p.files,
            title=p.title,
            drafts=p.edits,
        )
        self.store.save(sid, row)
        self.book.index(sid, row, p)
        return dict(
            tasks=[
                dict(
                    sid=sid,
                    title=m.get("title", ""),
                    started=m.get("started", 0),
                    id=m["taskId"],
                    state=m.get("state"),
                )
                for m in messages
                if m.get("taskId")
            ],
            warning="",
            project=p.view(),
        )

    def jobs(self):
        rows = []
        for f in self.store.work.glob("run-*.json"):
            j = self.store.get(f.stem)
            if isinstance(j, dict) and "fingerprint" in j and "evidence" in j:
                rows.append(pending(j))
        return rows

    async def notes(self, name, a):
        notes = self.book.data["notes"]
        if name == "vault_read":
            return dict(name=a["name"], text=notes[a["name"]]["text"][:14000])
        if self.store.get("embedding", {}).get("endpoint") and notes:
            from .embedding import query

            return await query(self.store, self.book, a["query"])
        return dict(matches=self.book.lookup(self.project, "", a["query"])["notes"])

    async def call(self, op, *, _session=None, _active=False, **d):
        try:
            return await self.dispatch(
                op, self.session if _session is None else _session, _active, d
            )
        except EngineError:
            raise
        except (
            KeyError,
            ValueError,
            TypeError,
            IndexError,
            OverflowError,
            ArithmeticError,
            OSError,
            RuntimeError,
        ) as exc:
            raise EngineError(str(exc), getattr(exc, "code", None)) from exc

    async def dispatch(self, op, session, active, d):
        if op == "auth":
            route = d["route"]
            if self.turn and route not in ("/auth/status", "/auth/lock"):
                raise ValueError("任务进行中。")
            result = await asyncio.to_thread(self.gate.auth, route, d["body"], session)
            if result.get("session") or result.get("locked"):
                if self.turn:
                    self.turn.canceled = True
                self.book = None
                self.project = None
                self.turn = None
                self.session = result.get("session", "")
                await self.player.close()
            return result
        if not self.standalone:
            try:
                ticket = self.gate.ping(session, active, bool(self.turn))
            except ValueError as e:
                raise EngineError("账户已锁定。", "LOCKED") from e
            if op == "ping":
                return ticket
        p = self.project
        name = d.get("name")
        a = d.get("args", {})
        if op == "open":
            p = self.load(d.get("root", ""), focus=d.get("focus"))
            return p.info() if self.standalone else p.view()
        if op == "rows":
            return list(p.rows())
        if op == "design":
            return data_for(p, name, a)
        if op == "tools":
            return [
                r
                for k, r in registry(p).items()
                if k not in ("vault_read", "vault_search")
            ]
        if op in ("inspect", "invoke"):
            check(name not in LIVE and not name.startswith("vault_"), "请从桌面运行。")
            if op == "invoke":
                r = registry(p)[name]
                validate(r["parameters"], a)
            else:
                check(
                    not name.startswith(("draft_", "revise_", "stage_")), "仅限检查。"
                )
            return await asyncio.to_thread(tool, p, name, a)
        check(not self.standalone, "该命令需要本地账户。")
        if op == "init":
            return dict(
                accountBase=str(base()),
                tasks=[],
                paused=self.jobs(),
                native=self.player.detect(),
                providers=ENDPOINTS,
            )
        if op == "read":
            return self.store.get(d["key"], d.get("fallback"))
        if op == "save":
            return self.store.save(d["key"], d["value"])
        if op == "clear":
            return self.store.remove("run-" + d["sid"])
        if op == "restore":
            row = self.store.get(d["id"])
            check(row, "会话不存在。")
            saved = self.load(row["root"], focus=row.get("focus"))
            log = row.get("log", [])
            conflict = False
            if log:
                try:
                    check(row.get("bases") == saved.files, "版本冲突。")
                    self.load(saved.root, log, saved.focus)
                except (ValueError, IndexError, KeyError, TypeError):
                    log = []
                    conflict = True
            return dict(
                project=self.project.view(),
                messages=row["messages"],
                log=log,
                conflict=conflict,
                drafts=row.get("drafts", []),
            )
        if op == "reload":
            return self.load(p.root, d.get("log"), p.focus).view()
        if op == "stamp":
            return p.stamp()
        if op == "snapshot":
            return dict(
                **p.view(),
                production=self.book.view(p, d["sid"]),
                account=self.store.get("profile"),
                facts=self.book.facts(),
                language=d["language"],
                journal=self.book.data,
                threads=d["threads"],
                tasks=d["tasks"],
            )
        if op == "record":
            return self.record(p, **d)
        if op == "commit":
            result = self.record(self.turn.p, **d)
            self.project = self.turn.p
            return result
        if op == "production":
            return self.book.update(p, {**d["body"], "sid": d["sid"]})
        if op == "focus":
            p.map(d["mapId"])
            p.focus = d["mapId"]
            return
        if op == "models":
            return True
        if op == "live":
            return self.player.state()
        if op == "detect":
            return self.player.detect()
        if op == "create":
            return await self.player.create(d["root"], d.get("version") or "MV")
        if op in ("editor", "play", "editorPlay"):
            return await self.player.invoke(
                p,
                "editor"
                if op == "editor"
                else "rgss_playtest"
                if p.legacy
                else "live_start",
                {},
            )
        if op == "cell":
            return tool(p, "inspect_cell", d)
        if op == "diff":
            result = []
            for f, b in p.outputs().items():
                old = p.original(f)
                if f.endswith((".json", ".md", ".js")):

                    def lines(v):
                        if not v:
                            return []
                        return (
                            json.dumps(json.loads(v), ensure_ascii=False, indent=2)
                            if f.endswith(".json")
                            else v.decode("utf8")
                        ).splitlines()

                    diff = "\n".join(
                        difflib.unified_diff(
                            lines(old), lines(b), fromfile=f, tofile=f, lineterm=""
                        )
                    )
                else:
                    diff = f"{len(old)} → {len(b)} bytes"
                result.append(diff)
            return "\n".join(result)
        if op in ("export", "apply"):
            check(d["rev"] == p.rev, "工程版本已变化。")
            return p.save(self.store, op == "apply")
        if op == "deliver":
            msg = d["message"]
            ok = False
            if (
                msg["state"] == "已完成"
                and not p.demo
                and not any(f.endswith(".js") for f in p.assets)
            ):
                try:
                    msg.update(folder=p.save(self.store, True), delivery="已写入")
                    ok = True
                except (ValueError, OSError) as e:
                    msg["content"] += "\n" + str(e)
            return dict(ok=ok, message=msg)
        if op == "deliveries":
            return [
                f.parent.relative_to(self.store.root).as_posix()
                for f in (self.store.root / "output").glob("*/review.json")
            ]
        if op == "release":
            folder = d["folder"]
            check(re.fullmatch("output/[a-f0-9]{32}", folder), "无效的交付编号。")
            target = child(base(), "exports/" + folder[7:])
            if target.exists():
                target = child(
                    base(),
                    "exports/" + folder[7:] + "-" + uuid4().hex[:8],
                )
            report = json.loads(self.store.read(folder + "/review.json"))
            for key in report["files"]:
                for prefix in ("before/", "after/"):
                    rel = folder + "/" + prefix + key
                    if child(self.store.root, rel).is_file():
                        atomic(child(target, prefix + key), self.store.read(rel), True)
            return str(target)
        if op == "start":
            check(not self.turn, "另一个任务正在执行。")
            self.turn = Turn(self, **d)
            return
        t = self.turn
        if op == "launch":
            return t.api
        if op == "begin":
            return t.state()
        if op == "accept":
            return t.accept(d["message"])
        if op == "normalize":
            return normalize(t.api["protocol"], d["raw"])
        if op == "shrink":
            return t.shrink()
        if op == "prepare":
            return t.prepare()
        if op == "next":
            return await t.next()
        if op == "notify":
            t.emit(d)
            return
        if op == "usage":
            v = d.get("usage") or {}
            inp = v.get(
                "prompt_tokens", v.get("input_tokens", v.get("promptTokenCount"))
            )
            out = v.get(
                "completion_tokens",
                v.get("output_tokens", v.get("candidatesTokenCount")),
            )
            t.j["readings"].append(
                dict(
                    input=inp,
                    output=out,
                    total=v.get(
                        "total_tokens",
                        v.get(
                            "totalTokenCount",
                            inp + out
                            if type(inp) is int and type(out) is int
                            else None,
                        ),
                    ),
                )
            )
            return
        if op == "pause":
            t.paused = True
            return
        if op == "steer":
            t.j["steering"].append(d["text"])
            t.j["steered"] = True
            return
        if op == "stop":
            if t:
                t.canceled = True
            return
        if op == "finish":
            return t.finish(d["stamp"])
        if op == "failure":
            if d["pause"] and not d["canceled"] and not t.j["effect"]:
                t.save()
                return dict(paused=pending(t.j))
            return dict(pair=t.pair(d["error"]))
        if op == "end":
            self.turn = None
            return
        if op == "abandon":
            return [dict(role="assistant", content="已放弃暂停任务。")]
        raise ValueError("未知操作 " + op)
