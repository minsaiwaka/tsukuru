"""Tsukuru desktop, local project checks and MCP entry point."""

import argparse
import asyncio
import json
import sys

from tsukuru import __version__
from tsukuru.engine import Engine
from tsukuru.server import serve
from tsukuru.store import dump
from tsukuru.tools import local, project_path


async def mcp(engine):

    async def handle(method, params):
        if method == "initialize":
            return {
                "protocolVersion": "2025-06-18",
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "tsukuru", "version": __version__},
            }
        if method == "ping":
            return {}
        if method == "tools/list":
            defs = await engine.call("tools")
            return {
                "tools": [
                    {
                        "name": t["name"],
                        "description": t["description"],
                        "inputSchema": t["parameters"],
                    }
                    for t in defs
                ]
            }
        if method == "tools/call":
            try:
                name = params["name"]
                args = params.get("arguments") or {}
                data = await engine.call("invoke", name=name, args=args)
                return {"content": [{"type": "text", "text": dump(data)[:35000]}]}
            except (ValueError, KeyError, TypeError) as exc:
                return {
                    "isError": True,
                    "content": [{"type": "text", "text": str(exc)}],
                }
        raise LookupError("Method not found")

    while raw := await asyncio.to_thread(sys.stdin.buffer.readline):
        reply = {"jsonrpc": "2.0", "id": None}
        try:
            msg = json.loads(raw)
            if (
                not isinstance(msg, dict)
                or msg.get("jsonrpc") != "2.0"
                or not isinstance(msg.get("method"), str)
            ):
                reply["error"] = {"code": -32600, "message": "Invalid Request"}
            elif "id" not in msg:
                continue
            else:
                reply["id"] = msg["id"]
                reply["result"] = await handle(msg["method"], msg.get("params", {}))
        except json.JSONDecodeError:
            reply["error"] = {"code": -32700, "message": "Parse error"}
        except LookupError as e:
            reply["error"] = {"code": -32601, "message": str(e)}
        except (ValueError, TypeError, AttributeError) as e:
            reply["error"] = {"code": -32602, "message": str(e)}
        print(dump(reply), flush=True)


def main():
    parser = argparse.ArgumentParser(
        description="Tsukuru · RPG Maker XP / VX Ace / MV / MZ"
    )
    parser.add_argument(
        "project", nargs="?", default="", help="Game folder or project file"
    )
    parser.add_argument("--version", action="version", version=__version__)
    parser.add_argument("--demo", action="store_true", help="Open the bundled project")
    parser.add_argument(
        "--no-open",
        action="store_true",
        help="Print the local URL without opening a browser",
    )
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--mcp", action="store_true", help="Serve tools on stdin/stdout")
    group.add_argument(
        "--audit", action="store_true", help="Check events, sprites and plugins"
    )
    group.add_argument(
        "--search", metavar="TEXT", help="Search events, dialogue and database records"
    )
    group.add_argument(
        "--route",
        nargs=2,
        type=int,
        metavar=("MAP", "EVENT"),
        help="Simulate reaching an event from New Game",
    )
    group.add_argument(
        "--refs",
        nargs=2,
        metavar=("KIND", "ID"),
        help="Find switch, variable, common, actor, class or map references",
    )
    group.add_argument(
        "--events",
        metavar="MAP",
        type=int,
        help="Review page conditions, autoruns and transfers",
    )
    group.add_argument(
        "--layers", metavar="MAP", type=int, help="Inspect tile layers and reachability"
    )
    group.add_argument(
        "--growth", metavar="CLASS", type=int, help="Compare a class at key levels"
    )
    group.add_argument("--plan", action="store_true", help="Print the project workflow")
    for option in ("explore", "alternatives"):
        group.add_argument("--" + option, nargs=2, type=int, metavar=("MAP", "EVENT"))
    group.add_argument("--battle", nargs=2, type=int, metavar=("CLASS", "ENEMY"))
    for k, v in [
        ("level", 5),
        ("skill", 0),
        ("trials", 500),
        ("seed", 42),
        ("price", 0),
        ("cost", 0),
    ]:
        parser.add_argument("--" + k, type=int, default=v)
    group.add_argument("--layout", type=int, metavar="MAP")
    group.add_argument("--experience", type=int, metavar="MAP")
    opts = parser.parse_args()
    if opts.project and opts.demo:
        parser.error("Choose a project or --demo.")
    standalone = bool(
        opts.mcp
        or opts.audit
        or opts.search is not None
        or opts.route
        or opts.refs
        or opts.events is not None
        or opts.layers is not None
        or opts.growth is not None
        or opts.plan
        or opts.explore
        or opts.alternatives
        or opts.battle
        or opts.layout is not None
        or opts.experience is not None
    )
    if not standalone and not opts.no_open:
        from tsukuru.desktop import launch

        return launch(opts.project, opts.demo)
    return asyncio.run(execute(opts, standalone))


async def execute(opts, standalone):
    async with Engine(standalone) as engine:
        if not standalone:
            return await serve(engine, opts)
        info = await engine.call("open", root=project_path(opts.project))
        if opts.mcp:
            return await mcp(engine)
        cmd = None
        if opts.explore or opts.alternatives:
            mid, eid = opts.explore or opts.alternatives
            cmd = "explore_event" if opts.explore else "route_trials"
            a = dict(mapId=mid, eventId=eid)
        elif opts.battle:
            cmd = "battle_trials"
            a = dict(
                classId=opts.battle[0],
                enemyId=opts.battle[1],
                skillId=opts.skill,
                level=opts.level,
                trials=opts.trials,
                seed=opts.seed,
                price=opts.price,
                cost=opts.cost,
            )
        elif opts.layout is not None or opts.experience is not None:
            cmd = "map_layout" if opts.layout is not None else "experience_review"
            a = dict(mapId=opts.layout if opts.layout is not None else opts.experience)
        if cmd:
            print(
                json.dumps(
                    await engine.call("invoke", name=cmd, args=a),
                    ensure_ascii=False,
                    indent=2,
                )
            )
            return
        if opts.search is not None:
            args = {"action": "search", "query": opts.search}
        elif opts.events is not None:
            args = {"action": "review_events", "mapId": opts.events}
        elif opts.layers is not None:
            args = {"action": "review_layers", "mapId": opts.layers}
        elif opts.growth is not None:
            args = {"action": "growth_scenario", "classId": opts.growth}
        elif opts.plan:
            args = {"action": "game_plan"}
        elif opts.route:
            args = {"action": "route", "mapId": opts.route[0], "eventId": opts.route[1]}
        elif opts.refs:
            args = {
                "action": "references",
                "kind": opts.refs[0],
                "id": int(opts.refs[1]),
            }
        else:
            args = {"action": "audit"}
        print(
            json.dumps(
                await local(engine.call, info, args), ensure_ascii=False, indent=2
            )
        )


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        pass
    except (ValueError, OSError, RuntimeError) as e:
        sys.exit(str(e))
