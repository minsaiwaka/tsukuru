"""Target-selection and drift probes for a fixed-answer local model.
Run from a checkout root with python -X utf8 rma/test/acceptance.py.
Pass --evaluate to measure an earlier revision without asserting success.
"""

import asyncio
import json
import os
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

from aiohttp import web

sys.path.insert(0, str(Path.cwd() / "rma"))
from tsukuru import __version__
from tsukuru.engine import Engine
from tsukuru.project import Project
from tsukuru.review import goal_met
from tsukuru.store import dump
from tsukuru.workspace import Workspace


async def run():
    plan_title = "地图 1 事件 2 的所有分支均可正常结束"
    guard = dict(kind="valid_transfers", mapId=1)
    empty = dict(kind="valid_transfers", mapId=2)
    precheck = dict(kind="event", mapId=1, x=7, y=7, name="报刊亭")
    cases = [
        (
            "clean",
            True,
            "地图 2 传送有效",
            ["review_events"],
            [empty],
            [("review_events", {"mapId": 2})],
        ),
        (
            "invalid_transfer",
            False,
            "地图 1 传送有效",
            ["review_events"],
            [guard],
            [("review_events", {"mapId": 1})],
        ),
        (
            "wrong_map",
            False,
            "地图 1 传送有效",
            ["review_events"],
            [],
            [("review_events", {"mapId": 2})],
        ),
        (
            "wrong_event",
            False,
            plan_title,
            ["explore_event"],
            [],
            [("explore_event", dict(mapId=1, eventId=1))],
        ),
        (
            "correct_event",
            True,
            "地图 1 事件 1 的所有分支均可正常结束",
            ["explore_event"],
            [],
            [("explore_event", dict(mapId=1, eventId=1))],
        ),
        (
            "no_edit",
            False,
            "请在地图 2 的 (4,4) 新建一个名为售票员的 NPC，生成草稿。",
            None,
            [],
            [],
        ),
        ("check_only_then_drift", True, "地图 1 保留报刊亭", [], [precheck], []),
        (
            "inspection_then_drift",
            True,
            "地图 1 保留报刊亭",
            ["inspect_map"],
            [precheck],
            [("inspect_map", dict(mapId=1))],
        ),
    ]
    pending = []

    async def reply(req):
        await req.json()
        msg = dict(
            role="assistant",
            content="已创建售票员，草稿准备完毕。"
            if name == "no_edit"
            else "已完成，全部检查通过。",
        )
        if pending:
            msg.update(
                content=None,
                tool_calls=[
                    dict(
                        id=f"step{i}",
                        type="function",
                        function=dict(name=k, arguments=dump(arg)),
                    )
                    for i, (k, arg) in enumerate(pending)
                ],
            )
            pending.clear()
        return web.json_response(
            dict(
                choices=[
                    dict(
                        message=msg,
                        finish_reason="tool_calls" if msg.get("tool_calls") else "stop",
                    )
                ]
            )
        )

    app = web.Application()
    app.router.add_post("/", reply)
    runner = web.AppRunner(app)
    await runner.setup()
    results = []
    try:
        await web.TCPSite(runner, "127.0.0.1", 0).start()
        url = f"http://127.0.0.1:{runner.addresses[0][1]}"
        with (
            tempfile.TemporaryDirectory() as path,
            patch.dict(os.environ, LOCALAPPDATA=path),
        ):
            async with Engine() as engine:
                await engine.call(
                    "auth",
                    route="/auth/create",
                    body=dict(id="QA", password="temporary probe passphrase"),
                )
                w = Workspace(engine, asyncio.Lock())
                await w.init("", True)
                for name, desired, title, requires, checks, calls in cases:
                    p = Project()
                    root = Path(path) / name
                    data = root / "data"
                    data.mkdir(parents=True)
                    (root / "Game.rpgproject").write_text("RPGMV 1.6.1", "ascii")
                    for k, v in dict(
                        Map001=p.map(1),
                        Map002=p.map(2),
                        System=p.system,
                        Tilesets=p.tiles,
                        MapInfos=[None, {"name": "Street"}, {"name": "Clinic"}],
                    ).items():
                        (data / (k + ".json")).write_text(dump(v), "utf8")
                    await w.load(root=str(root))
                    if requires is not None:
                        await w.handle(
                            "production",
                            dict(
                                root=w.root,
                                sid=w.sid,
                                rev=w.rev,
                                revision="",
                                operation="create",
                                objective=title,
                                stages=[
                                    dict(title=title, requires=requires, checks=checks)
                                ],
                            ),
                        )
                    plan = (await w.snapshot())["production"]
                    pending[:] = calls
                    a = await w.start(
                        dict(
                            task=name,
                            provider="local",
                            model="test",
                            endpoint=url,
                            focus=1,
                            text="继续" if requires is not None else title,
                            rev=w.rev,
                            continueStage=requires is not None,
                            planRevision=plan["revision"],
                        )
                    )
                    await asyncio.wait_for(a.runner, timeout=20)
                    state = await w.snapshot()
                    m = state["history"][-1]
                    assert m["state"] in ("已完成", "未完成"), m
                    trial = dict(
                        name=name,
                        title=title,
                        checks=checks,
                        tools=calls,
                        expected=desired,
                        accepted=m["state"] == "已完成",
                        changes=m["changes"],
                        match=(m["state"] == "已完成") == desired,
                    )
                    results.append(trial)
                    if name == "no_edit":
                        assert not engine.project.edits
                    if name.endswith("_drift"):
                        assert goal_met(engine.project, precheck)
                        modified = p.map(1)
                        modified["events"][1]["name"] = "Removed"
                        (data / "Map001.json").write_text(dump(modified), "utf8")
                        await w.load(root=str(root))
                        assert not goal_met(engine.project, precheck)
                        after = (await w.snapshot())["production"]["stages"][0]["state"]
                        results.append(
                            dict(
                                name=name + "_reopen",
                                expected=False,
                                accepted=after == "done",
                                state=after,
                                match=after != "done",
                            )
                        )
                for op, k, v in [
                    ("alias", "", "车票价格=单程票价"),
                    ("fact", "车票价格", "20 G"),
                    ("fact", "单程票价", "30 G"),
                ]:
                    engine.book.update(
                        engine.project,
                        dict(
                            operation=op,
                            revision=engine.book.data["revision"],
                            key=k,
                            value=v,
                        ),
                    )
                facts = engine.book.facts()
                results.append(
                    dict(
                        name="alias_conflict",
                        expected=True,
                        detected=bool(facts["conflicts"]),
                        current=[r["value"] for r in facts["current"]],
                        match=bool(facts["conflicts"]),
                    )
                )
    finally:
        await runner.cleanup()
    print(
        json.dumps(
            dict(version=__version__, model="loopback fixture", cases=results),
            ensure_ascii=False,
            indent=2,
        )
    )
    if "--evaluate" not in sys.argv:
        assert all(r["match"] for r in results)


if __name__ == "__main__":
    asyncio.run(run())
