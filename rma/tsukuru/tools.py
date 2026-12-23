"""Local, read-only workflows shared by the UI, CLI and MCP."""

from __future__ import annotations

from itertools import groupby
from pathlib import Path
from unicodedata import normalize

MARKERS = {
    ".rxproj": "XP",
    ".rvproj2": "VX Ace",
    ".rpgproject": "MV",
    ".rmmzproject": "MZ",
}
PLANNED = {".rvproj": "VX", ".lmt": "2000 / 2003", ".ldb": "2000 / 2003"}
SEARCH = {
    "name": "search_project",
    "description": "跨地图查找事件、台词、选项、注释、公共事件、开关、变量及数据库名称。返回页码、行号和坐标。多个关键词以空格分隔。",
    "parameters": {
        "type": "object",
        "properties": {
            "query": {"type": "string", "minLength": 1, "maxLength": 160},
            "offset": {"type": "integer", "minimum": 0},
            "mapId": {"type": "integer", "minimum": 1},
        },
        "required": ["query"],
        "additionalProperties": False,
    },
}


def check(ok, message):
    if not ok:
        raise ValueError(message)


def project_path(value):
    if not value:
        return ""
    check(isinstance(value, str), "无效的工程路径。")
    path = Path(value.strip().strip('"')).expanduser()
    if path.is_file() or path.suffix.lower() in MARKERS and not path.is_dir():
        ext = path.suffix.lower()
        check(ext not in PLANNED, f"RPG Maker {PLANNED.get(ext)} 尚未适配。")
        check(
            ext in MARKERS and path.is_file(), "请选择 XP、VX Ace、MV 或 MZ 工程文件。"
        )
        path = path.parent
    check(path.is_dir(), "找不到工程目录。")
    return str(path.resolve())


def fold(text):
    return normalize("NFKC", text).casefold()


def search(rows, args):
    query = args.get("query")
    offset = args.get("offset", 0)
    map_id = args.get("mapId")
    check(
        isinstance(query, str) and 0 < len(query.strip()) <= 160,
        "请输入 1–160 字的关键词。",
    )
    check(type(offset) is int and offset >= 0, "无效的起始位置。")
    check(map_id is None or type(map_id) is int and map_id >= 1, "无效的地图编号。")
    needle = fold(query.strip())
    words = needle.split()
    matches = []
    for row in rows:
        if map_id and row.get("mapId") != map_id:
            continue
        text = fold(row["text"])
        if all(word in text for word in words):
            rank = (
                0
                if text == needle
                else 1
                if text.startswith(needle)
                else 2
                if needle in text
                else 3
            )
            matches.append((rank, row))
    matches.sort(key=lambda item: item[0])
    page = []
    for _, row in matches[offset : offset + 40]:
        text = row["text"]
        if len(text) > 300:
            start = max(0, fold(text).find(words[0]) - 65)
            text = (
                ("…" if start else "")
                + text[start : start + 300]
                + ("…" if start + 300 < len(text) else "")
            )
        page.append({**row, "text": text})
    return {
        "count": len(matches),
        "matches": page,
        "next": offset + 40 if offset + 40 < len(matches) else None,
    }


async def local(call, info, args):
    action = args.get("action")

    async def inspect(name, **values):
        return await call("inspect", name=name, args=values)

    if action in ("review_events", "review_layers", "growth_scenario", "game_plan"):
        return await run_tool(call, action, args)
    if action in (
        "explore_event",
        "route_trials",
        "experience_review",
        "battle_trials",
        "map_layout",
    ):
        return await call(
            "invoke",
            name=action,
            args={
                k: v
                for k, v in args.items()
                if k not in ("sid", "root", "action", "rev", "language", "focus")
            },
        )
    if action == "search":
        return search(await call("rows"), args)
    if action == "guide":
        return await inspect("rm_guide", topic=args["topic"])
    if action == "audit":
        audit = await inspect("audit")
        sprites = await inspect("sprites")
        plugins = await inspect("plugins") if info["version"] in ("MV", "MZ") else None
        return {"audit": audit, "sprites": sprites, "plugins": plugins}
    if action == "references":
        return await inspect(
            "references",
            kind=args.get("kind"),
            id=args.get("id"),
            offset=args.get("offset", 0),
        )
    if action == "route":
        step = {k: args.get(k) for k in ("mapId", "eventId")}
        result = await inspect("trace_quest", steps=[step])
        for item in result.get("steps", []):
            for leg in item.get("route", {}).get("legs", []):
                leg["directions"] = [
                    {"d": key, "count": len(list(group))}
                    for key, group in groupby(leg["moves"])
                ]
        return result
    if action == "map":
        return await inspect(
            "inspect_map", mapId=args.get("mapId"), offset=args.get("offset", 0)
        )
    if action == "verify":
        return await inspect("verify")
    raise ValueError("未知的工程检查。")


def definition(name, description, props, required=()):
    return {
        "name": name,
        "description": description,
        "parameters": {
            "type": "object",
            "properties": props,
            "required": list(required),
            "additionalProperties": False,
        },
    }


pos = {"type": "integer", "minimum": 1}
uint = {"type": "integer", "minimum": 0}
base = {"mapId": pos, "offset": uint}
factor = {"type": "number", "minimum": 0, "maximum": 100}
EVENTS = definition(
    "review_events",
    "检查指定地图各页优先级和条件遮蔽、自动执行、并行事件、重叠及传送落点。",
    base,
    ["mapId"],
)
LAYERS = definition(
    "review_layers",
    "统计各图层及区域，检查越界图块、阴影、双向通行、出生点和不可达踩踏事件。默认从出生点计算，可指定 from。",
    {
        **base,
        "from": {
            "type": "object",
            "properties": {"x": uint, "y": uint},
            "additionalProperties": False,
            "required": ["x", "y"],
        },
    },
    ["mapId"],
)
GROWTH = definition(
    "growth_scenario",
    "按等级比较八项职业成长，指定敌人后估算基础攻防所需命中次数及攒钱战斗数。仅估算，不代表游戏脚本。",
    {
        "classId": pos,
        "enemyId": pos,
        "price": pos,
        "levels": {
            "type": "array",
            "items": {**pos, "maximum": 99},
            "minItems": 1,
            "maxItems": 30,
        },
        "attackFactor": factor,
        "defenseFactor": factor,
        "offset": uint,
    },
)
PLAN = definition(
    "game_plan",
    "按引擎生成从立项到发布的可编辑阶段及验收工具，供 plan_production 使用。仅要求实机时设 live。",
    {"live": {"type": "boolean"}},
)


def definitions(info):
    return [SEARCH, EVENTS, LAYERS, PLAN] + (
        [GROWTH] if info["version"] in ("MV", "MZ") else []
    )


def analyze(name, data, args):
    from .design import balance, event_review, layer_review
    from .memory import hybrid_notes, recall
    from .plan import blueprint

    if name == "regressions":
        from .design import regressions

        return regressions(data["before"], data["after"])[:16]
    args = {k: v for k, v in args.items() if not k.startswith("_")}
    if name == "recall":
        return recall(data, args["query"], args.get("continuing", False))
    if name == "hybrid":
        return hybrid_notes(data, args)
    if name == "game_plan":
        return {
            "stages": blueprint(
                data["version"],
                data.get("language", "en"),
                demo=data.get("demo", False),
                live=args.get("live") is True,
            )
        }
    return {
        "search_project": search,
        "growth_scenario": balance,
        "review_events": event_review,
        "review_layers": layer_review,
    }[name](data, args)


async def run_tool(call, name, args):
    if name == "search_project":
        data = await call("rows")
    else:
        data = await call("design", name=name, args=args)
    return analyze(name, data, args)
