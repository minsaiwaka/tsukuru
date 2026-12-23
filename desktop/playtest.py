"""Optional live smoke test. Uses an installed MV runtime and a temporary blank map."""

import asyncio
import json
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "rma"))
from tsukuru.player import Player, copy_tree, install, runtime
from tsukuru.project import Project


async def main():
    home = install("MV") / "NewData"
    if not runtime().exists():
        raise SystemExit("Set RMA_MV_HOME to the installation folder")
    with tempfile.TemporaryDirectory() as folder:
        dest = Path(folder) / "Gate"
        dest.mkdir()
        for f in ("js", "data", "fonts", "icon", "img", "index.html", "package.json"):
            copy_tree(home / f, dest / f)
        (dest / "Game.rpgproject").write_text("RPGMV 1.6.1")
        html = dest / "index.html"
        html.write_text(
            html.read_text("utf8").replace(
                "</body>",
                "<script>AudioManager.loadStaticSe=AudioManager.playStaticSe=AudioManager.playBgm=AudioManager.playBgs=AudioManager.playMe=AudioManager.playSe=function(){};</script></body>",
            ),
            "utf8",
        )
        path = dest / "data/Map001.json"
        m = json.loads(path.read_bytes())
        n = m["width"] * m["height"]
        m["data"] = [2816] * n + [0] * (n * 5)
        m["events"] = [None]
        path.write_text(json.dumps(m), "utf8")
        p = Project(dest)
        mid, x, y = p.start
        for i, offset in enumerate([-2, 2], 1):
            p.stage(
                "draft_event",
                dict(
                    type="npc",
                    name=f"Gate {i}",
                    text=f"Test {i}",
                    mapId=mid,
                    x=x + offset,
                    y=y,
                ),
            )
            p.event(mid, i)["pages"][0]["list"].insert(
                0, dict(code=125, indent=0, parameters=[0, 0, i * 15])
            )
        player = Player()
        try:
            result = await player.invoke(
                p,
                "playtest_routes",
                dict(
                    routes=[
                        dict(
                            steps=[
                                dict(mapId=mid, eventId=i, page=1, expectedGold=i * 15)
                            ]
                        )
                        for i in (1, 2)
                    ]
                ),
            )
            print(json.dumps(result, ensure_ascii=False)[:3200])
            assert result["verified"]
            mismatch = await player.invoke(
                p,
                "playtest_routes",
                dict(
                    routes=[dict(steps=[dict(mapId=mid, eventId=1, expectedGold=999)])],
                    retries=1,
                ),
            )
            attempts = mismatch["runs"][0]
            assert (
                not mismatch["verified"]
                and len(attempts) == 2
                and all(
                    "金币回执不匹配" in t["stop"] and t["state"]["gold"] == 15
                    for t in attempts
                )
            )
            print("Mismatch and retry rejected:", [t["state"]["pid"] for t in attempts])
        finally:
            await player.close()


if __name__ == "__main__":
    asyncio.run(main())
