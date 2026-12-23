"""Python driver and data contracts. Run python -m unittest discover -s rma/test."""

import asyncio
import copy
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

from aiohttp import web

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from tsukuru.agent import Unavailable, stream_response, validate_response
from tsukuru.design import (
    balance,
    covers,
    event_review,
    layer_review,
    regressions,
    finding_text,
)
from tsukuru.engine import Engine
from tsukuru.memory import hybrid_notes, recall
from tsukuru.plan import blueprint
from tsukuru.tools import local, project_path, search
from tsukuru.workspace import Workspace


def sample():
    return dict(
        version="MV",
        mapId=1,
        start=[1, 0, 0],
        width=3,
        height=1,
        flags=[16, 0, 2, 15],
        data=[1, 1, 1] + [0] * 15,
        events=[],
        sizes={"1": [3, 1]},
    )


class DesignTests(unittest.TestCase):
    def test_entry_exit_and_loop(self):
        data = sample()
        data["data"][1] = 2
        self.assertEqual(layer_review(data, {})["reachable"], 1)
        data["scrollType"] = 2
        self.assertEqual(layer_review(data, {})["reachable"], 3)

    def test_star_and_region(self):
        data = sample()
        data["data"][1] = 3
        data["data"][16] = 25
        result = layer_review(data, {})
        self.assertEqual(
            (result["blocked"], result["reachable"], result["regions"]), (1, 1, {25: 1})
        )
        self.assertEqual(len(result["layers"]), 4)

    def test_xp_accumulates_restrictions(self):
        data = sample()
        data["version"] = "XP"
        data["flags"].append(20)
        data["data"][6] = 4
        result = layer_review(data, {})
        self.assertEqual(len(result["layers"]), 3)
        self.assertEqual(result["reachable"], 1)

    def test_page_visibility_and_threshold(self):
        def variable(n):
            return {
                "conditions": dict(variableValid=True, variableId=5, variableValue=n)
            }

        self.assertTrue(covers(variable(5), variable(6)))
        self.assertFalse(covers(variable(7), variable(6)))
        self.assertFalse(covers(variable(5), {}))
        self.assertTrue(covers({}, variable(5)))
        self.assertTrue(
            covers(
                {"conditions": dict(switch1Valid=True, switch1Id=4)},
                {"conditions": dict(switch2Valid=True, switch2Id=4)},
            )
        )

    def test_differential_review(self):
        data = sample()
        page = dict(trigger=0, priorityType=1)
        data["events"] = [
            dict(id=1, name="gate", x=1, y=0, active=2, pages=[page, page])
        ]
        self.assertEqual(event_review(data, {})["issues"][0]["code"], "shadowed_page")
        after = copy.deepcopy(data)
        after["data"][0] = 3
        self.assertEqual(
            [r["code"] for r in regressions(data, after)], ["blocked_origin"]
        )
        self.assertEqual(regressions(data, data), [])

    def test_changed_broken_destination_and_page_labels(self):
        before = sample()
        link = dict(line=1, mapId=99, x=0, y=0)
        page = dict(trigger=0, priorityType=1, transfers=[link])
        before["events"] = [dict(id=2, name="Door", x=1, y=0, active=1, pages=[page])]
        after = copy.deepcopy(before)
        after["events"][0]["pages"][0]["transfers"][0]["mapId"] = 88
        (issue,) = regressions(before, after)
        self.assertEqual(
            finding_text(issue, "zh-CN"), "传送目标无效 · M1 · E2 · P1 · (1, 0)"
        )
        self.assertIn("Invalid transfer", finding_text(issue, "en"))

    def test_single_character_recall(self):
        rows = [dict(id="shop", title="车站售票处", at=4, excerpt="车站")]
        self.assertEqual(recall(rows, "票")[0]["task"], "shop")
        self.assertEqual(recall(rows, "灯"), [])

    def test_damage_economy_and_declines(self):
        curves = [[0, 10, 9, 12] for i in range(8)]
        db = {
            "classes": [dict(id=2, name="Test", params=curves)],
            "actors": [dict(id=3, classId=2)],
            "enemies": [dict(id=1, name="Test", gold=12, params=[90, 0, 1, 4])],
        }
        result = balance(db, dict(levels=[1, 3], price=25, enemyId=1))
        self.assertEqual(result["declineCount"], 8)
        self.assertEqual(result["model"]["battlesToBuy"], 3)
        first = result["classes"][0]["levels"][0]
        self.assertEqual(first["outgoing"], {"damage": 32, "hits": 3})
        self.assertIsNone(first["incoming"]["hits"])
        self.assertRaises(ValueError, balance, db, dict(levels=[-1]))
        self.assertRaises(ValueError, balance, db, dict(price=50))

    def test_ineligible_memory(self):
        entries = [
            dict(
                id=d,
                title="风港码头",
                artifacts="",
                excerpt="海岛风港",
                at=i,
                delivery=d,
                changes=1,
            )
            for i, d in enumerate(["已写入", "草稿", "已撤销", "已放弃"])
        ]
        self.assertEqual([m["task"] for m in recall(entries, "风港")], ["已写入"])
        self.assertEqual(recall(entries, "无关"), [])

    def test_hybrid_exact_and_embedding(self):
        chunks = [
            {
                "name": str(i),
                "text": "A12 harbor" if i == 2 else "port",
                "line": 1,
                "score": 1 - i * 0.1,
            }
            for i in range(8)
        ]
        self.assertEqual(
            hybrid_notes({"chunks": chunks}, {"query": "A12"})[0]["name"], "2"
        )

    def test_search_identifiers_and_pagination(self):
        rows = [dict(text="第 １２ 号角色", mapId=2, line=i) for i in range(43)]
        self.assertEqual(search(rows, dict(query="12 角色"))["next"], 40)
        self.assertEqual(len(search(rows, dict(query="１２", offset=40))["matches"]), 3)
        self.assertEqual(search(rows, dict(query="角色", mapId=3))["count"], 0)

    def test_engine_specific_plan(self):
        for version in ("XP", "VXAce", "MV", "MZ"):
            for lang in ("en", "zh-CN", "ko", "ja"):
                plan = blueprint(version, lang, live=True)
                tools = {tool for row in plan for tool in row["requires"]}
                self.assertEqual("growth_scenario" in tools, version in ("MV", "MZ"))
                self.assertEqual("live_quest" in tools, version == "MV")
                self.assertEqual("rgss_playtest" in tools, version in ("XP", "VXAce"))
                self.assertEqual(len({s["title"] for s in plan}), len(plan))
                self.assertTrue(all(0 < len(s["title"]) <= 200 for s in plan))

    def test_files_and_exclusions(self):
        with tempfile.TemporaryDirectory() as folder:
            for name in (
                "Game.rxproj",
                "Game.rvproj2",
                "Game.rpgproject",
                "Game.rmmzproject",
            ):
                file = Path(folder) / name
                file.touch()
                self.assertEqual(project_path(str(file)), str(file.parent.resolve()))
            for name in ("Game.rvproj", "RPG_RT.ldb", "game.pgmmv", "game.exe"):
                file = Path(folder) / name
                file.touch()
                self.assertRaises(ValueError, project_path, str(file))


class DriverTests(unittest.IsolatedAsyncioTestCase):
    async def test_incomplete_tool_stream(self):
        async def frames():
            yield b'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"bad"}]}}]}\n'
            yield b"data: [DONE]\n"

        with self.assertRaises(Unavailable):
            await stream_response(frames(), lambda _: None)
        with self.assertRaises(ValueError):
            validate_response(
                {
                    "choices": [
                        {"finish_reason": "length", "message": {"role": "assistant"}}
                    ]
                },
                False,
            )

    async def test_tools_on_demo(self):
        async with Engine(True) as engine:
            info = await engine.call("open", root="")
            query = lambda action, **args: local(
                engine.call, info, dict(action=action, **args)
            )
            self.assertEqual(
                (await query("search", query="晚报"))["matches"][0]["line"], 2
            )
            self.assertEqual(
                (await query("review_events", mapId=1))["issues"][0]["target"]["mapId"],
                9,
            )
            self.assertEqual((await query("route", mapId=1, eventId=1))["at"]["d"], 4)
            self.assertEqual((await query("review_layers", mapId=1))["count"], 0)
            self.assertEqual(
                (await query("growth_scenario", levels=[2]))["classes"][0]["levels"][0][
                    "stats"
                ]["mhp"],
                30,
            )
            self.assertEqual(len((await query("game_plan"))["stages"]), 12)
            self.assertIn(
                "MV_Help/page/01_08_10",
                (await query("guide", topic="layers"))["manual"],
            )

    async def test_python_tools_in_a_model_turn(self):
        captured = []

        async def respond(request):
            body = await request.json()
            captured.append(body)
            if len(captured) == 1:
                functions = [
                    ("search_project", {"query": "晚报"}),
                    ("review_layers", {"mapId": 1}),
                    ("review_events", {"mapId": 1}),
                    ("growth_scenario", {"levels": [1, 5]}),
                ]
                calls = [
                    dict(
                        id=str(i),
                        type="function",
                        function=dict(name=k, arguments=json.dumps(a)),
                    )
                    for i, (k, a) in enumerate(functions)
                ]
                msg = dict(role="assistant", content=None, tool_calls=calls)
            else:
                msg = dict(role="assistant", content="Done")
            return web.json_response(
                dict(choices=[{"message": msg, "finish_reason": "stop"}])
            )

        app = web.Application()
        app.router.add_post("/", respond)
        runner = web.AppRunner(app)
        await runner.setup()
        self.addAsyncCleanup(runner.cleanup)
        await web.TCPSite(runner, "127.0.0.1", 0).start()
        with (
            tempfile.TemporaryDirectory() as folder,
            patch.dict(os.environ, LOCALAPPDATA=folder),
        ):
            async with Engine() as engine:
                auth = await engine.call(
                    "auth",
                    route="/auth/create",
                    body=dict(id="test", password="local test 12345678"),
                )
                engine.session = auth["session"]
                workspace = Workspace(engine, asyncio.Lock())
                await workspace.init("", True)
                endpoint = f"http://127.0.0.1:{runner.addresses[0][1]}"
                job = await workspace.start(
                    dict(
                        task="1",
                        provider="local",
                        model="local-test",
                        endpoint=endpoint,
                        focus=1,
                        text="查找晚报，review_layers, review_events 和 growth_scenario",
                        rev=workspace.rev,
                    )
                )
                await asyncio.wait_for(job.runner, 12)
                self.assertEqual(
                    job.events[-1]["type"], "done", job.events[-1].get("error")
                )
                self.assertEqual(len(captured), 2)
                rows = [
                    json.loads(m["content"])
                    for m in captured[1]["messages"]
                    if m["role"] == "tool"
                ]
                self.assertEqual(rows[0]["count"], 1)
                self.assertEqual(rows[1]["blocked"] > 0, True)
                self.assertEqual(rows[2]["count"], 1)
                self.assertEqual(rows[3]["classes"][0]["classId"], 1)
                await workspace.load()
                second = await workspace.start(
                    dict(
                        task="2",
                        provider="local",
                        model="local-test",
                        endpoint=endpoint,
                        focus=1,
                        text="继续查找晚报",
                        rev=workspace.rev,
                    )
                )
                await asyncio.wait_for(second.runner, 12)
                self.assertIn("priorWork", json.dumps(captured[-1]["messages"]))


if __name__ == "__main__":
    unittest.main()
