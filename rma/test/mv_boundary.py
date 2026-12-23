"""Run from the Tsukuru root on Windows with a local MV installation.
python -X utf8 rma/test/mv_boundary.py > mv.json
Build only a disposable, silent sample project. No downloaded game, no API calls.
"""

import asyncio
import json
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path("rma").resolve()))
from tsukuru import __version__
from tsukuru.editing import cmd
from tsukuru.events import explore
from tsukuru.player import Player, copy_tree, install, runtime
from tsukuru.project import Project


async def main():
    home = install("MV") / "NewData"
    assert runtime().is_file(), "Set RMA_MV_HOME and RMA_MV_RUNTIME"
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp) / "Arithmetic"
        root.mkdir()
        for f in ("js", "data", "fonts", "icon", "img", "index.html", "package.json"):
            copy_tree(home / f, root / f)
        (root / "Game.rpgproject").write_text("RPGMV 1.6.1", "ascii")
        html = root / "index.html"
        html.write_text(
            html.read_text("utf8").replace(
                "</body>",
                "<script>AudioManager.loadStaticSe=AudioManager.playStaticSe=AudioManager.playBgm=AudioManager.playBgs=AudioManager.playMe=AudioManager.playSe=function(){};</script></body>",
            ),
            "utf8",
        )
        sy = root / "data/System.json"
        s = json.loads(sy.read_bytes())
        s["variables"] = [""] + [f"V{i}" for i in range(1, 321)]
        sy.write_text(json.dumps(s), "utf8")
        path = root / "data/Map001.json"
        m = json.loads(path.read_bytes())
        n = m["width"] * m["height"]
        m.update(data=[2816] * n + [0] * (n * 5), events=[None])
        path.write_text(json.dumps(m), "utf8")
        p = Project(root)
        mid, x, y = p.start
        p.stage(
            "draft_event",
            dict(mapId=mid, name="Counter", type="npc", text="Readback", x=x - 2, y=y),
        )
        event = p.event(mid, 1)
        event["pages"][0]["list"][:0] = [
            cmd(122, 300, 300, 0, 0, 5),
            cmd(122, 301, 301, 0, 0, 7),
            cmd(122, 1, 1, 0, 1, 301),  # independent mirror of V301 in V1
            cmd(122, 2, 2, 0, 0, -5),
            cmd(122, 2, 2, 5, 0, 3),  # negative remainder
            cmd(125, 0, 0, 60000000),
            cmd(125, 0, 0, 60000000),
        ]
        static = explore(p, dict(mapId=mid, eventId=1))["traces"][0]["state"]
        cases = [
            ("control_correct", {"300": 5}, True),
            ("control_wrong", {"300": 0}, False),
            ("above_limit_correct", {"301": 7}, True),
            ("above_limit_wrong", {"301": 0}, False),
        ]
        player = Player()
        rows = []
        try:
            for label, expected, oracle in cases:
                step = dict(mapId=mid, eventId=1, page=1, expectedVariables=expected)
                result = await player.invoke(
                    p, "playtest_routes", dict(routes=[dict(steps=[step])])
                )
                run = result["runs"][0][0]
                sample = run["steps"][0] if run["verified"] else run["state"]
                assert (
                    sample.get("variables", {}).get("1") == 7
                    and sample["variables"].get("300") == 5
                ), (label, run.get("stop"))
                rows.append(
                    dict(
                        case=label,
                        expect=expected,
                        correct_decision=oracle,
                        accepted=run["verified"],
                        match=oracle == run["verified"],
                        observed=sample["variables"],
                        gold=sample["gold"],
                        stop=run.get("stop"),
                        pid=sample["pid"],
                    )
                )
        finally:
            await player.close()
        print(
            json.dumps(
                dict(
                    version=__version__,
                    runtime="RPG Maker MV",
                    variable_slots=320,
                    first_visit_prediction=static,
                    actual=rows,
                ),
                indent=2,
                ensure_ascii=False,
            )
        )
        if "--evaluate" not in sys.argv:
            assert all(
                r["match"]
                and r["observed"]["2"] == static["variables"]["2"] == -2
                and r["gold"] == static["gold"] == 99999999
                for r in rows
            )


if __name__ == "__main__":
    asyncio.run(main())
