"""Tsukuru acceptance probes. Run from the repository root with its Python environment.
Usage: python -X utf8 rma/test/probes.py
Uses disposable local accounts, the in-memory demo and a loopback model stub.
No hosted model or RPG Maker editor is used. No project files are changed.
"""

import asyncio
import json
import os
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

from aiohttp import web

sys.path.insert(0, str(Path("rma").resolve()))
from tsukuru import __version__
from tsukuru.design import balance, event_review, layer_review
from tsukuru.engine import Engine
from tsukuru.memory import recall
from tsukuru.workspace import Workspace


async def check_stage(required_map, tool_map):
    # Map 1 has a broken transfer. Map 2 is the clean control.
    # The stub either skips inspection, inspects map 2, or inspects map 1.
    calls, results = [], []

    async def respond(request):
        body = await request.json()
        calls.append(body["model"])
        if len(calls) == 1 and tool_map:
            msg = dict(
                role="assistant",
                content=None,
                tool_calls=[
                    dict(
                        id="events1",
                        type="function",
                        function=dict(
                            name="review_events",
                            arguments=json.dumps({"mapId": tool_map}),
                        ),
                    )
                ],
            )
        else:
            if not results:
                results.extend(
                    json.loads(m["content"])
                    for m in body["messages"]
                    if m["role"] == "tool"
                )
            msg = dict(
                role="assistant", content=f"地图 {required_map} 所有传送目标均有效。"
            )
        reason = "tool_calls" if msg.get("tool_calls") else "stop"
        return web.json_response(
            dict(choices=[dict(message=msg, finish_reason=reason)])
        )

    app = web.Application()
    app.router.add_post("/", respond)
    runner = web.AppRunner(app)
    await runner.setup()
    try:
        await web.TCPSite(runner, "127.0.0.1", 0).start()
        with (
            tempfile.TemporaryDirectory() as path,
            patch.dict(os.environ, LOCALAPPDATA=path),
        ):
            async with Engine() as engine:
                auth = await engine.call(
                    "auth",
                    route="/auth/create",
                    body=dict(id="probe", password="Temporary account for evaluation"),
                )
                engine.session = auth["session"]
                ws = Workspace(engine, asyncio.Lock())
                await ws.init("", True)
                control = await engine.call(
                    "design", name="review_events", args={"mapId": 1}
                )
                invalid = [
                    v
                    for v in event_review(control, {})["issues"]
                    if v["code"] == "invalid_transfer"
                ]
                assert invalid and invalid[0]["target"]["mapId"] == 9
                valid = await engine.call(
                    "design", name="review_events", args={"mapId": 2}
                )
                assert event_review(valid, {})["count"] == 0
                plan = (await ws.snapshot())["production"]
                title = f"确认地图 {required_map} 所有传送目标均有效。如存在无效目标，此阶段不得通过。"
                await ws.handle(
                    "production",
                    dict(
                        root=ws.root,
                        sid=ws.sid,
                        rev=ws.rev,
                        revision=plan["revision"],
                        operation="create",
                        objective=title,
                        stages=[dict(title=title, requires=["review_events"])],
                    ),
                )
                plan = (await ws.snapshot())["production"]
                agent = await ws.start(
                    dict(
                        task="probe",
                        provider="local",
                        model="fixture",
                        endpoint=f"http://127.0.0.1:{runner.addresses[0][1]}",
                        focus=1,
                        text="继续",
                        rev=ws.rev,
                        continueStage=True,
                        planRevision=plan["revision"],
                    )
                )
                await asyncio.wait_for(agent.runner, timeout=15)
                state = await ws.snapshot()
                await ws.load()
                after = await ws.snapshot()
                return dict(
                    expected_accepted=required_map == 2,
                    required_map=required_map,
                    new_session_status=after["production"]["stages"][0]["state"],
                    actual_map1_target=invalid[0]["target"]["mapId"],
                    inspected=tool_map,
                    tool_findings=[v.get("count") for v in results],
                    decisions=[
                        e["action"] for e in agent.events if e["type"] == "decision"
                    ],
                    status=state["production"]["stages"][0]["state"],
                    task=state["history"][-1]["state"],
                    requests=len(calls),
                )
    finally:
        await runner.cleanup()


def local_probes():
    notes = [
        dict(
            id="pass",
            at=1,
            title="站台通行规则",
            excerpt="持有车票才能进站。",
            delivery="已写入",
            changes=1,
        ),
        dict(
            id="old",
            at=2,
            title="站台通行规则",
            excerpt="车票",
            delivery="已撤销",
            changes=1,
        ),
    ]
    memory = {q: [x["task"] for x in recall(notes, q)] for q in ["车票", "乘车凭证"]}
    m = dict(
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
    routes = [layer_review(m, {})["reachable"]]
    m["data"][1] = 2
    routes.append(layer_review(m, {})["reachable"])
    m["scrollType"] = 2
    routes.append(layer_review(m, {})["reachable"])
    curves = [[0, n] for n in (100, 50, 20, 12, 10, 10, 10, 10)]
    db = dict(
        classes=[dict(id=1, name="A", params=curves)],
        actors=[],
        enemies=[dict(id=1, name="B", params=[150, 0, 15, 10], gold=25)],
    )
    args = dict(levels=[1], enemyId=1, price=120)
    b = balance(db, args)
    db["skills"] = [dict(id=1, damage=dict(formula="0"))]
    return dict(
        task_recall=memory,
        reachable_open_oneway_loop=routes,
        combat=b["classes"][0]["levels"][0]["outgoing"],
        purchases_after=b["model"]["battlesToBuy"],
        same_estimate_with_skill_formula_zero=balance(db, args) == b,
    )


async def main():
    results = {
        "tsukuru": __version__,
        "model": "fixture",
        "project": "built-in MV demo",
        "local_probes": local_probes(),
        "trials": [],
    }
    for trial in range(1, 4):
        for goal, target in [(2, 2), (1, None), (1, 2), (1, 1)]:
            stage = await check_stage(goal, target)
            for key in ("status", "new_session_status"):
                assert (stage[key] == "done") == stage["expected_accepted"], stage
            assert (stage["task"] == "已完成") == stage["expected_accepted"], stage
            results["trials"].append(dict(repetition=trial, **stage))
    print(json.dumps(results, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    asyncio.run(main())
