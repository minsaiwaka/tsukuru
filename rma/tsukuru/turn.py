"""Model turns with write isolation and a durable checkpoint between tools."""

from __future__ import annotations

import asyncio
import json
import re
from copy import deepcopy

from .catalog import LIVE, editing, registry, tool, validate
from .journal import proof
from .providers import configure, encode
from .review import assess, receipt
from .store import ROOT, check, dump, now, sha


class Pause(ValueError):
    code = "CHECKPOINT_PAUSE"


def pending(j):
    return {
        k: j[k]
        for k in (
            "id",
            "sid",
            "root",
            "provider",
            "model",
            "started",
            "text",
            "readings",
            "assignment",
            "effect",
        )
    }


class Turn:
    def __init__(self, engine, body, sid, language, log, memory, history, **unused):
        self.e = engine
        self.p = engine.project.fork()
        self.book = engine.book
        self.b = body
        self.sid = sid
        self.language = language
        self.api = configure(body)
        self.token = body.get("key", "")
        self.paused = False
        self.canceled = False
        self.key = "run-" + sid
        self.limit = min(body.get("requestLimit", 36), 36)
        self.round = 0
        self.base = len(log)
        self.reduced = False
        self.live = body.get("allowPlay") is True
        self.defs = registry(self.p, True, self.live)
        view = self.book.view(self.p, sid)
        fingerprint = sha(
            dump(
                [
                    self.p.root,
                    self.p.files,
                    memory,
                    view["revision"],
                    log,
                    self.api["url"],
                    self.api["model"],
                ]
            )
        )
        prior = engine.store.get(self.key)
        if body.get("resume"):
            check(
                prior
                and prior["id"] == body["resume"]
                and prior["fingerprint"] == fingerprint,
                "工程、设定或模型已变化，请核对后重新开始。",
            )
            check(not prior["effect"], "中断时正在执行外部操作，需核实后重新开始。")
            self.j = prior
            for a in prior["log"][self.base :]:
                self.p.stage(a["name"], a["args"])
            for r in prior["evidence"]:
                if r["revision"] == prior["rev"]:
                    r["revision"] = self.p.rev
            if prior["assignment"]:
                self.limit = min(self.limit, view["limit"])
            return
        if prior and ("fingerprint" not in prior or "evidence" not in prior):
            engine.store.save("archive-" + self.key, prior)
            prior = None
        check(not prior, "请先处理暂停的任务。")
        text = body["text"]
        stage = None
        continuing = bool(
            body.get("continueStage")
            or re.match(r"^(继续|接着|continue|resume|続き|계속)", text, re.I)
        )
        if view["goal"] and continuing:
            check(
                not self.api["plain"]
                and view["goal"]["phase"] == "active"
                and view["next"] >= 0,
                "没有可以执行的阶段。",
            )
            if body.get("continueStage"):
                check(view["revision"] == body["planRevision"], "计划已变化。")
            i = view["next"]
            step = view["stages"][i]
            check(step["state"] in ("next", "changed"), "请先处理原会话草稿。")
            stage = {
                **step,
                "index": i,
                "goal": view["goal"]["id"],
                "objective": view["goal"]["objective"],
            }
            self.limit = min(self.limit, view["limit"])
        query = text if not stage else stage["objective"] + " " + stage["title"]
        context = self.book.lookup(self.p, sid, query, continuing)
        info = self.p.info()
        info["maps"] = info["maps"][:120]
        info["pending"] = info["pending"][-10:]
        system = (
            (ROOT / "SYSTEM.md").read_text("utf8")
            + "\n"
            + dump(
                dict(
                    language=language,
                    assignment=stage,
                    project=info,
                    rules=memory,
                    **context,
                )
            )
        )
        messages = [dict(role="system", content=system)]
        for m in history[-12:]:
            if (
                m.get("role") in ("user", "assistant")
                and not m.get("failed")
                and m.get("delivery") not in ("已撤销", "已放弃")
            ):
                messages.append(
                    dict(role=m["role"], content=str(m.get("content", ""))[:2200])
                )
        messages.append(dict(role="user", content=text))
        self.j = dict(
            id=body["task"],
            sid=sid,
            provider=body["provider"],
            model=body["model"],
            root=self.p.root,
            text=text,
            started=now(),
            fingerprint=fingerprint,
            messages=messages,
            assignment=stage,
            log=deepcopy(log),
            goals=[],
            effect="",
            evidence=[],
            readings=[],
            pending=[],
            timeline=[],
            trace=[],
            repairs=[],
            answer=None,
            issues=[],
            steering=[],
            failures={},
            selected=[],
        )
        self.save()

    def save(self):
        self.j["rev"] = self.p.rev
        self.e.store.save(self.key, self.j)

    def emit(self, event):
        self.j["timeline"].append({**event, "at": now()})
        if self.e.listener:
            self.e.listener(event)

    def state(self):
        if self.canceled:
            raise ValueError("已停止。")
        if self.paused:
            raise Pause("已暂停。")
        return dict(pending=bool(self.j["pending"]), done=self.j["answer"] is not None)

    def shrink(self):
        check(not self.reduced, "上下文仍然过长，请缩小任务范围。")
        self.reduced = True
        for m in self.j["messages"]:
            if m["role"] == "tool":
                m["content"] = m["content"][:600]

    def prepare(self):
        self.state()
        if self.round >= self.limit:
            raise Pause("已到本次请求上限，可继续。")
        self.round += 1
        j = self.j
        if j["steering"]:
            j["messages"].append(dict(role="user", content="\n".join(j["steering"])))
            j["steering"] = []
        defs = list(self.defs.values())
        if self.reduced:
            allowed = {
                "select_tools",
                "project",
                "search_project",
                "review_events",
                "review_layers",
                "game_plan",
                "inspect_map",
                "verify",
                "set_goals",
                *j["selected"],
                *(j["assignment"] or {}).get("requires", []),
            }
            defs = [t for t in defs if t["name"] in allowed]
        self.save()
        return encode(self.api, self.token, j["messages"], defs)

    def accept(self, message):
        j = self.j
        if j["steering"]:
            return self.state()
        j["messages"].append(message)
        if message.get("tool_calls"):
            j["pending"] = deepcopy(message["tool_calls"])
            self.save()
            return self.state()
        stage = j["assignment"]
        issues = []
        if not stage and re.search(
            r"验收|确认.*(无误|正常|问题|通过)|验证|verify|validate", j["text"], re.I
        ):
            targets = [
                int(i)
                for i in re.findall(
                    r"(?:地图|マップ|맵|\bmap|\bM)\s*#?\s*0*(\d+)", j["text"], re.I
                )
            ]
            required = (
                "review_events"
                if re.search(r"事件|传送|event|transfer", j["text"], re.I)
                else "review_layers"
                if re.search("图层|地形|通行", j["text"])
                else "audit"
            )
            stage = dict(requires=[required], mapIds=targets or [self.p.focus])
        if stage or j["goals"]:
            issues, passed = assess(
                self.p, stage or {}, j["evidence"], j["goals"], self.base
            )
        if (
            len(j["log"]) > self.base
            and not j["goals"]
            and not (stage or {}).get("checks")
        ):
            issues.append("本轮修改缺少预先登记的验收条件。")
        if not stage:
            final = {
                (r["tool"], r["args"].get("mapId"), r["args"].get("eventId")): r
                for r in j["evidence"]
                if r["revision"] == self.p.rev and not r.get("error")
            }
            for r in final.values():
                if not r["passed"] and r["tool"] in (
                    "playtest_routes",
                    "live_quest",
                    "rgss_playtest",
                    "verify",
                    "explore_event",
                    "route_trials",
                ):
                    issues.append(r["tool"] + " · " + r["reason"])
        if not j["assignment"] and len(j["log"]) == self.base:
            requested = re.search(
                r"(新建|添加|创建|写入|改成|新增|修改).{0,90}(草稿|NPC|事件|地图|图块|对白|角色)|(?:create|add|edit|change).{0,90}(?:event|map|npc|draft|tile)",
                j["text"],
                re.I,
            )
            claimed = re.search(
                r"已(?:经)?(?:成功)?(?:新建|创建|写入|新增|修改|添加)|草稿(?:已|准备)|(?:created|edited|wrote|added) (?:a |the )?(?:map|event|npc|draft)",
                message.get("content") or "",
                re.I,
            )
            if claimed or (
                requested
                and not re.search(
                    r"如何|怎样|怎么|建议|方案|不要|how to|explain", j["text"], re.I
                )
            ):
                issues.append("未检测到与任务对应的工程修改。")
        issues += list(j["failures"].values())
        answer = message.get("content") or ""
        if not answer.strip():
            issues.append("模型未返回结果。")
        if answer.startswith("[NEED_INPUT]"):
            issues.append("需要补充信息。")
        if stage or issues:
            retry = bool(
                issues
                and not answer.startswith("[NEED_INPUT]")
                and len(j["repairs"]) < 2
                and issues not in j["repairs"]
                and self.round < self.limit
            )
            self.emit(
                dict(
                    type="decision",
                    action="repair" if retry else "hold" if issues else "accept",
                    issues=issues,
                )
            )
            if retry:
                j["repairs"].append(issues)
                j["messages"].append(
                    dict(
                        role="user",
                        content="验收未通过。仅修复以下问题，禁止重复执行已成功的写入或试玩。"
                        + dump(issues),
                    )
                )
                self.save()
                return self.state()
        j["issues"] = issues
        j["answer"] = answer if not issues else "阶段未通过\n" + "\n".join(issues)
        self.save()
        return self.state()

    async def dispatch(self, name, a):
        j = self.j
        p = self.p
        check(name in self.defs, "当前任务未启用 " + name)
        validate(self.defs[name]["parameters"], a)
        if name == "select_tools":
            j["selected"] = list(set(j["selected"] + a["names"]))
            return dict(tools=[self.defs[k] for k in a["names"] if k in self.defs])
        if name == "recall_project":
            return self.book.lookup(p, self.sid, a["query"])
        if name == "suggest_fact":
            j.setdefault("suggestions", []).append(a)
            return dict(pending=True)
        if name == "plan_production":
            j["proposal"] = a
            return dict(proposed=True)
        if name == "set_goals":
            check(
                not j["goals"] and len(j["log"]) == self.base,
                "在本轮修改前登记一次目标。",
            )
            check(
                all(isinstance(g.get("kind"), str) for g in a["goals"]),
                "缺少验收条件类型。",
            )
            j["goals"] = a["goals"]
            return dict(goals=j["goals"])
        if name in LIVE:
            check(self.p.stamp() == self.p.initial_stamp, "工程已变化。")
            j["effect"] = name
            self.save()
            return await self.e.player.invoke(p, name, a)
        if name.startswith("vault_"):
            return await self.e.notes(name, a)
        if editing(name):
            check(
                j["goals"] or (j["assignment"] or {}).get("checks"),
                "先调用 set_goals 登记可检查的目标，再修改工程。",
            )
            check(
                not any(
                    x["name"] == name and x["args"] == a for x in j["log"][self.base :]
                ),
                "本轮已执行相同操作。",
            )
            if name == "draft_plugin":
                check(self.b.get("allowPlugin"), "插件需要单独授权。")
            result = tool(p, name, a)
            j["log"].append(dict(taskId=j["id"], name=name, args=a))
            return result
        return await asyncio.to_thread(tool, p, name, a)

    async def next(self):
        self.state()
        j = self.j
        call = j["pending"][0]
        f = call["function"]
        name = f["name"]
        a = {}
        if len(j["trace"]) >= 256:
            raise ValueError("任务超过 256 次工具调用。")
        try:
            a = json.loads(f["arguments"])
            check(isinstance(a, dict), "工具参数必须为对象。")
            if j["steering"]:
                result = dict(error="用户已补充指令，此调用已取消。")
            else:
                result = await self.dispatch(name, a)
            if "error" not in result:
                j["failures"].pop(name, None)
        except (
            ValueError,
            TypeError,
            IndexError,
            KeyError,
            ArithmeticError,
            OSError,
            RuntimeError,
        ) as exc:
            result = dict(error=str(exc)[:280])
            j["failures"][name] = name + " · " + result["error"]
        j["effect"] = ""
        j["pending"].pop(0)
        r = (
            receipt(name, a if isinstance(a, dict) else {}, result, self.p)
            if not result.get("error")
            else dict(
                tool=name,
                args={},
                revision=self.p.rev,
                passed=False,
                error=True,
                reason=result["error"],
            )
        )
        j["evidence"].append(r)
        if name in LIVE:
            j.setdefault("plays", []).append(
                dict(
                    tool=name,
                    target=dump(a)[:200],
                    observed=[
                        v[-1].get("steps", [])[:2] for v in result.get("runs", [])[:2]
                    ],
                    verified=result.get("verified"),
                    stop=result.get("stop") or result.get("error"),
                    at=now(),
                )
            )
        data = dump(result)
        row = dict(
            type="step",
            tool=name,
            error=bool(result.get("error")),
            summary=result.get("summary") or r["reason"] or name,
            detail=data[:1800],
        )
        j["trace"].append(row)
        self.emit(row)
        j["messages"].append(
            dict(
                role="tool",
                tool_call_id=call["id"],
                content=data[:14000]
                if len(data) <= 14000
                else data[:13800] + "\n… 结果过长，请缩小范围。",
            )
        )
        self.save()
        return self.state()

    def pair(self, error=""):
        j = self.j
        stage = j["assignment"]
        status = "失败" if error else "未完成" if j["issues"] else "已完成"
        msg = dict(
            role="assistant",
            owner=self.sid,
            taskId=j["id"],
            started=j["started"],
            finished=now(),
            state=status,
            title=j["text"][:160],
            failed=bool(error),
            content=error or j["answer"],
            trace=j["trace"],
            readings=j["readings"],
            timeline=j["timeline"],
            changes=0 if error else len(j["log"]) - self.base,
            evidence=j["evidence"],
            goals=j["goals"],
            playtests=j.get("plays", []),
        )
        msg["delivery"] = "草稿" if msg["changes"] else ""
        if stage:
            msg["stage"] = {
                **stage,
                "passed": status == "已完成",
                "tools": [r["tool"] for r in j["evidence"] if r["passed"]],
            }
        if j.get("proposal"):
            msg["proposal"] = j["proposal"]
        if not error:
            msg["versions"] = proof(
                self.p, j["evidence"], [*j["goals"], *(stage or {}).get("checks", [])]
            )
        return [dict(role="user", content=j["text"]), msg]

    def finish(self, stamp):
        check(self.p.stamp() == stamp, "任务期间工程已变化，本轮草稿未提交。")
        findings = (
            self.p.findings(self.e.project) if len(self.j["log"]) > self.base else []
        )
        for v in self.j.get("suggestions", []):
            try:
                self.book.update(
                    self.p,
                    dict(
                        operation="propose",
                        revision=self.book.data["revision"],
                        key=v["key"],
                        value=v["value"],
                        source=self.j["id"],
                    ),
                    model=True,
                )
            except ValueError:
                pass
        if self.j.get("plays"):
            for record in self.j["plays"]:
                if record["stop"] or record["verified"]:
                    self.book.update(
                        self.p,
                        dict(
                            operation="feedback",
                            revision=self.book.data["revision"],
                            value="试玩 " + dump(record)[:650],
                            source=self.j["id"],
                        ),
                    )
        return dict(
            pair=self.pair(),
            log=self.j["log"],
            steered=self.j.get("steered", False),
            findings=findings[:24],
        )
