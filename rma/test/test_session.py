"""Task lifecycle in a real temporary local account."""

import asyncio
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tsukuru.engine import Engine
from tsukuru.project import Project
from tsukuru.store import dump
from tsukuru.workspace import Workspace


class SessionTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        context = patch.dict(os.environ, LOCALAPPDATA=temp.name)
        context.start()
        self.addCleanup(context.stop)
        self.e = Engine()
        self.addAsyncCleanup(self.e.__aexit__)
        self.password = "test local password"
        await self.e.call(
            "auth", route="/auth/create", body=dict(id="local", password=self.password)
        )
        self.ws = Workspace(self.e, asyncio.Lock())
        self.root = Path(temp.name) / "game"
        (self.root / "data").mkdir(parents=True)
        (self.root / "Game.rpgproject").write_text("RPGMV 1.6.1")
        p = Project()
        for name, data in dict(
            Map002=p.map(2),
            System=dict(p.system, startMapId=2, startX=1, startY=1),
            MapInfos=[None, None, {"name": "门厅"}],
            Tilesets=p.tiles,
        ).items():
            (self.root / "data" / (name + ".json")).write_text(dump(data), "utf8")
        await self.ws.init(str(self.root), False)
        self.target = dict(kind="event", mapId=2, x=4, y=4, name="售票员")

    async def start(self, **args):
        plan = (await self.ws.snapshot())["production"]
        body = dict(
            task="test",
            text="添加售票员",
            provider="local",
            model="test",
            continueStage=bool(plan["goal"]),
            planRevision=plan["revision"],
            **args,
        )
        await self.e.call(
            "start",
            body=body,
            history=[],
            log=self.ws.log,
            sid=self.ws.sid,
            memory="",
            language="zh-CN",
        )

    async def steps(self, *calls):
        msg = dict(
            role="assistant",
            content=None,
            tool_calls=[
                dict(
                    id=str(i),
                    type="function",
                    function=dict(name=name, arguments=dump(args)),
                )
                for i, (name, args) in enumerate(calls)
            ],
        )
        await self.e.call("accept", message=msg)
        for _ in calls:
            await self.e.call("next")

    async def test_plan_draft_apply_reopen_and_external_change(self):
        w = self.ws
        await w.handle(
            "production",
            dict(
                sid=w.sid,
                rev=w.rev,
                root=w.root,
                operation="create",
                revision="",
                objective="车站",
                stages=[
                    dict(
                        title="地图 2 售票员",
                        requires=["draft_event", "review_events"],
                        checks=[self.target],
                    )
                ],
            ),
        )
        await self.start()
        await self.steps(
            (
                "draft_event",
                dict(type="npc", mapId=2, name="售票员", text="欢迎", x=4, y=4),
            ),
            ("review_events", {"mapId": 2}),
        )
        await self.e.call("accept", message=dict(role="assistant", content="已完成"))
        outcome = await self.e.call("finish", stamp=w.stamp)
        self.assertEqual(
            outcome["pair"][-1]["state"], "已完成", outcome["pair"][-1]["content"]
        )
        await w.complete(outcome, False)
        await self.e.call("end")
        self.assertEqual(
            (await w.snapshot())["production"]["stages"][0]["state"], "draft"
        )
        self.assertEqual(Project(w.root).map(2)["events"], [None])
        await w.handle(
            "apply", dict(sid=w.sid, rev=w.rev, intent="save-reviewed-draft")
        )
        await w.load(root=w.root)
        self.assertEqual((await w.snapshot())["production"]["done"], 1)
        m = Project(w.root).map(2)
        m["events"][1]["name"] = "已拆除"
        (self.root / "data/Map002.json").write_text(dump(m), "utf8")
        await w.load(root=w.root)
        s = (await w.snapshot())["production"]["stages"][0]
        self.assertEqual(s["state"], "changed")
        self.assertIn("data/Map002.json", s["changed"])

    async def test_undeclared_edit(self):
        await self.start()
        await self.steps(
            (
                "draft_event",
                dict(type="npc", mapId=2, name="售票员", text="欢迎", x=4, y=4),
            )
        )
        self.assertFalse(self.e.turn.p.edits)
        self.assertIn("draft_event", self.e.turn.j["failures"])

    async def test_resume_with_goals(self):
        await self.start()
        await self.steps(
            ("set_goals", dict(goals=[self.target])),
            (
                "draft_event",
                dict(type="npc", mapId=2, name="售票员", text="欢迎", x=4, y=4),
            ),
        )
        await self.e.call("end")
        await self.start(resume="test")
        self.assertEqual(len(self.e.turn.p.edits), 1)
        state = await self.e.call(
            "accept", message=dict(role="assistant", content="草稿待确认")
        )
        self.assertTrue(state["done"])
        self.assertEqual(self.e.turn.j["issues"], [])

    async def test_forged_answer_without_stage(self):
        await self.start()
        self.e.turn.j["text"] = "验收地图 2 的事件"
        for _ in range(3):
            state = await self.e.call(
                "accept", message=dict(role="assistant", content="全部通过")
            )
            if state["done"]:
                break
        self.assertTrue(self.e.turn.j["issues"])
        self.assertEqual(self.e.turn.pair()[1]["state"], "未完成")
