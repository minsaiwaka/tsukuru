"""Tool registry for offline checks, MCP and model turns."""

from __future__ import annotations

import json
import math
from functools import lru_cache

from .battle import duel
from .design import PARAMS, balance
from .events import explore
from .review import experience, references
from .routes import inspect
from .store import ROOT, check, child
from .tools import analyze, definition, definitions, pos, uint


@lru_cache
def resource(path):
    return json.loads((ROOT / path).read_bytes())


text = {"type": "string", "minLength": 1, "maxLength": 2000}
unit = {"type": "number", "minimum": 0, "maximum": 1}
ids = {"type": "array", "items": pos, "maxItems": 12}
event = {"mapId": pos, "eventId": pos}
arr = {"type": "array", "items": {"type": "object"}, "minItems": 1, "maxItems": 24}
NEW = [
    definition(
        "explore_event",
        "按当前开关和变量重访事件，遍历选项，检查循环、卡死和重复奖励。",
        {
            **event,
            "visits": {"type": "integer", "minimum": 2, "maximum": 8},
            "state": {"type": "object"},
        },
        event,
    ),
    definition(
        "route_trials", "静态探索多条交互路线，逐格阻断并寻找替代路线。", event, event
    ),
    definition(
        "map_layout",
        "分析独立步行区、区域割裂、死胡同与上层构图分布。",
        {"mapId": pos},
        ["mapId"],
    ),
    definition(
        "experience_review",
        "检查初始引导、动线、对话节奏、选项和长等待。",
        {"mapId": pos},
    ),
    definition(
        "battle_trials",
        "一对一随机模拟。指定 HP 伤害技能和装备，报告胜率、分位数及金币净收入。技能 0 使用基础公式。",
        {
            "classId": pos,
            "level": {"type": "integer", "minimum": 1, "maximum": 99},
            "enemyId": pos,
            "skillId": uint,
            "enemySkillId": uint,
            "trials": {"type": "integer", "minimum": 10, "maximum": 3000},
            "seed": uint,
            "hitRate": unit,
            "criticalRate": unit,
            "weapons": ids,
            "armors": ids,
            "price": uint,
            "savings": uint,
            "cost": uint,
            "variables": {"type": "object"},
        },
        ["classId", "level", "enemyId"],
    ),
    definition(
        "rgss_playtest",
        "在 RPG Maker XP 或 VX Ace 副本运行 F12 并读取指定 NPC 台词。",
        {"eventId": pos},
    ),
    definition(
        "playtest_routes",
        "routes 每项为 {steps:[{mapId,eventId,page,choices,expectedGold,switchesOn,expectedVariables}]}，只必填 mapId 和 eventId。分副本模拟输入、重试和核对回执。",
        {"routes": arr, "retries": {"type": "integer", "minimum": 0, "maximum": 2}},
        ["routes"],
    ),
]
SESSION = [
    definition(
        "set_goals",
        "写入前登记必验目标列表。kind 支持 valid_transfers(mapId)、event(mapId,x,y,name)、dialogue(mapId,eventId,page,line,text)、tile(mapId,x,y,layer,value)、transfer、stat、actor、story、learning、file、world(title,start数组,maps数量)、page(mapId,eventId,page,fields)、enemy(enemyId,name,params)。",
        {"goals": arr},
        ["goals"],
    ),
    definition(
        "recall_project",
        "查阅本工程有效设定、制作记录、笔记、冲突和经验。",
        {"query": text},
        ["query"],
    ),
    definition(
        "suggest_fact",
        "向用户提出待确认的项目设定。",
        {"key": text, "value": text},
        ["key", "value"],
    ),
    definition(
        "plan_production",
        "建议包含 title、requires、mapIds、checks 的阶段列表。",
        {"objective": text, "stages": arr},
        ["stages", "objective"],
    ),
    definition(
        "select_tools",
        "按工具名加载完整参数定义。",
        {"names": {"type": "array", "items": text, "maxItems": 20}},
        ["names"],
    ),
]
LEGACY = set(
    "rgss_playtest project inspect_map audit verify sprites references review_story review_game pathfind journey inspect_cell event_contact trace_quest simulate_events map_grid revise_tile revise_page revise_dialogue revise_event draft_event draft_link asset_catalog read_skill knowledge rm_guide database map_layout experience_review route_trials explore_event vault_search vault_read".split()
)
LIVE = {
    "rgss_playtest",
    "playtest_routes",
    "live_quest",
    "live_cues",
    "live_start",
    "live_walk",
    "live_state",
    "live_input",
}


def editing(name):
    return name.startswith(("draft_", "revise_", "stage_"))


def registry(p, session=False, live=False):
    defs = resource("resources/tools.json") + NEW + definitions(p.info())
    return {
        row["name"]: row
        for row in defs + (SESSION if session else [])
        if (
            row["name"] not in LIVE
            or live
            and not p.demo
            and (p.legacy if row["name"] == "rgss_playtest" else p.version == "MV")
        )
        and (
            not p.legacy
            or row["name"] in LEGACY
            or row in SESSION
            or row["name"]
            in ("review_layers", "review_events", "game_plan", "search_project")
        )
    }


def validate(rule, v):
    kind = rule.get("type")
    if not kind:
        return
    ok = {
        "integer": type(v) is int,
        "number": type(v) in (int, float),
        "string": isinstance(v, str),
        "array": isinstance(v, list),
        "object": isinstance(v, dict),
        "boolean": type(v) is bool,
    }
    check(
        ok.get(kind, False) and ("enum" not in rule or v in rule["enum"]),
        "参数类型或取值不匹配。",
    )
    if kind == "object":
        props = rule.get("properties", {})
        for key in rule.get("required", []):
            check(key in v, "缺少参数 " + key)
        for k, val in v.items():
            check(k in props or rule.get("additionalProperties", True), "未知参数 " + k)
            if k in props:
                validate(props[k], val)
    if kind in ("number", "integer"):
        check(
            rule.get("minimum", -1e12) <= v <= rule.get("maximum", 1e12)
            and math.isfinite(v),
            "数值越界。",
        )
    if kind == "string":
        check(
            rule.get("minLength", 0) <= len(v) <= rule.get("maxLength", 64000),
            "文本长度不符。",
        )
    if kind == "array":
        check(
            rule.get("minItems", 0) <= len(v) <= rule.get("maxItems", 4096),
            "数组长度不符。",
        )
        for item in v:
            validate(rule.get("items", {}), item)


def data_for(p, name, a):
    if name == "game_plan":
        return dict(version=p.version, demo=p.demo, language=a.get("language", "en"))
    if name == "growth_scenario":
        return {k.lower(): p.db.get(k, []) for k in ("Actors", "Classes", "Enemies")}
    return p.design(a["mapId"])


def assets(p, name, a):
    from PIL import Image

    if name == "sprites":
        issues = []
        rows = []
        for sprite in p.sheets:
            f = child(
                p.root,
                ("Graphics/Characters/" if p.legacy else "img/characters/")
                + sprite
                + ".png",
            )
            try:
                with Image.open(f) as image:
                    w, h = image.size
                cols, lines = (
                    (4, 4)
                    if p.version == "XP"
                    else (3, 4)
                    if sprite.lstrip("!").startswith("$")
                    else (12, 8)
                )
                if w % cols or h % lines:
                    issues.append(dict(file=sprite, error="角色帧尺寸不整除"))
                rows.append(dict(name=sprite, frame=[w // cols, h // lines]))
            except OSError:
                issues.append(dict(file=sprite, error="图像无法读取"))
        return dict(
            count=len(rows), rows=rows[:80], issueCount=len(issues), issues=issues
        )
    if name == "plugins":
        enabled = []
        issues = []
        if "js/plugins.js" in p.files:
            src = p.original("js/plugins.js").decode("utf-8-sig")
            try:
                plugins = json.loads(
                    src.split("$plugins", 1)[1].split("=", 1)[1].strip().rstrip(";")
                )
                for v in plugins:
                    if v.get("status"):
                        key = v["name"]
                        if key in enabled:
                            issues.append("重复 " + key)
                        if not child(p.root, "js/plugins/" + key + ".js").is_file():
                            issues.append("缺失 " + key)
                        enabled.append(key)
            except (ValueError, KeyError, IndexError, TypeError, AttributeError):
                issues.append("插件清单无法静态解析。")
        return dict(enabled=enabled, issues=issues)
    groups = ["Graphics", "Audio"] if p.legacy else ["img", "audio", "movies"]
    paths = (
        [
            f.relative_to(p.root).as_posix()
            for g in groups
            for f in child(p.root, g).rglob("*")
            if f.is_file() and f.resolve() == f
        ]
        if not p.demo
        else []
    )
    paths += list(p.assets)
    if name == "music_audit":
        paths = [k for k in paths if k.lower().startswith("audio/")]
        used = []
        for mid, m in p.maps.items():
            for k in ("bgm", "bgs"):
                if m.get(k, {}).get("name"):
                    used.append((k, m[k]["name"]))
            for e in filter(None, m["events"]):
                for pg in e["pages"]:
                    for c in pg["list"]:
                        if c["code"] in (241, 245, 249, 250):
                            track = c["parameters"][0].get("name")
                            if track:
                                used.append(
                                    (
                                        {241: "bgm", 245: "bgs", 249: "me", 250: "se"}[
                                            c["code"]
                                        ],
                                        track,
                                    )
                                )
        missing = [
            k + "/" + v
            for k, v in used
            if not any(
                f.lower().startswith("audio/" + k + "/" + v.lower() + ".")
                for f in paths
            )
        ]
        return dict(count=len(paths), references=used[:200], issues=missing[:100])
    return dict(
        count=len(paths), rows=paths[a.get("offset", 0) : a.get("offset", 0) + 100]
    )


def tool(p, name, a):
    if editing(name):
        return p.stage(name, a)
    if name == "project":
        return p.info()
    if name == "search_project":
        return analyze(name, list(p.rows()), a)
    if name in ("review_events", "review_layers", "game_plan", "growth_scenario"):
        return analyze(name, data_for(p, name, a), a)
    if name == "explore_event":
        return explore(p, a)
    if name == "battle_trials":
        return duel(p, a)
    if name in (
        "inspect_cell",
        "event_contact",
        "map_grid",
        "trace_quest",
        "simulate_events",
        "pathfind",
        "journey",
        "map_layout",
        "route_trials",
    ):
        return inspect(p, name, a)
    if name == "references":
        return references(p, a)
    if name == "audit":
        return p.audit()
    if name == "verify":
        return dict(scan=p.audit(), edits=p.edits, files=list(p.outputs()))
    if name == "inspect_map":
        mid = a["mapId"]
        m = p.map(mid)
        if a.get("eventId"):
            return p.event(mid, a["eventId"])
        start = a.get("offset", 0)
        ev = [
            {k: e[k] for k in ("id", "name", "x", "y")} | {"pages": len(e["pages"])}
            for e in filter(None, m["events"])
        ]
        return dict(
            mapId=mid,
            width=m["width"],
            height=m["height"],
            events=ev[start : start + 60],
            nextOffset=start + 60 if len(ev) > start + 60 else None,
        )
    if name in ("review_story", "review_scene", "experience_review"):
        return experience(p, a)
    if name == "review_game":
        result = p.audit()
        if a.get("scope") in ("opening", "events"):
            result["opening"] = experience(p, a)
        if a.get("scope") == "release":
            result["assets"] = {
                k: assets(p, k, {}) for k in ("sprites", "plugins", "music_audit")
            }
        if a.get("scope") == "battle":
            result["enemies"] = [
                dict(
                    id=e["id"],
                    name=e["name"],
                    actions=e.get("actions"),
                    gold=e.get("gold"),
                )
                for e in filter(None, p.db.get("Enemies", []))
            ][:100]
        return result
    if name in ("sprites", "plugins", "asset_catalog", "music_audit"):
        return assets(p, name, a)
    if name == "rm_guide":
        rows = resource("resources/handbook.json")[p.version]
        if not a.get("topic"):
            return dict(
                topics=[dict(key=k, title=v["summary"]) for k, v in rows.items()]
            )
        return rows[a["topic"]]
    if name == "knowledge":
        docs = resource("vendor/references.json")
        if a.get("file"):
            i = max(0, a.get("line", 1) - 1)
            return dict(text="\n".join(docs[a["file"]].splitlines()[i : i + 45]))
        q = a.get("query", "").casefold()
        return dict(
            matches=[
                dict(file=k, line=i, text=s[:220])
                for k, t in docs.items()
                if isinstance(t, str)
                for i, s in enumerate(t.splitlines(), 1)
                if q in s.casefold()
            ][:25]
        )
    if name in ("engine", "engine_compare"):
        symbol = a["symbol"]
        rows = []
        if not p.demo:
            for f in child(p.root, "js").rglob("*.js"):
                if f.resolve() == f and f.stat().st_size < 3000000:
                    rows.extend(
                        dict(file=f.relative_to(p.root).as_posix(), line=i)
                        for i, s in enumerate(
                            f.read_text("utf8", errors="replace").splitlines(), 1
                        )
                        if symbol in s
                    )
        return dict(
            matches=rows[:40],
            reference=resource("vendor/mv-index.json")["methodIndex"].get(
                symbol.replace(".prototype.", ".")
            ),
        )
    if name == "database":
        rows = p.db.get(a["table"], [])
        return dict(
            rows=[
                r
                for r in filter(None, rows)
                if (not a.get("id") or r["id"] == a["id"])
                and a.get("keyword", "").casefold() in r.get("name", "").casefold()
            ][:30]
        )
    if name == "impact":
        return dict(
            files=sorted(p.changed | p.assets.keys()), changes=p.edits, scan=p.audit()
        )
    if name == "tileset_catalog":
        return dict(
            rows=[
                dict(id=i, name=t.get("name"), tiles=len(t["flags"]))
                for i, t in enumerate(p.tiles)
                if t
            ]
        )
    if name == "actor_stats":
        actor = p.db["Actors"][a["actorId"]]
        return balance(
            data_for(p, "growth_scenario", {}),
            dict(
                classId=actor["classId"], levels=a.get("levels", [1, 5, 10, 20, 50, 99])
            ),
        )
    if name == "balance_report":
        rows = [
            dict(
                name=c["name"], value=c["params"][PARAMS.index(a["param"])][a["level"]]
            )
            for c in filter(None, p.db.get("Classes", []))
        ]
        return dict(rows=sorted(rows, key=lambda t: t["value"]), n=len(rows))
    if name == "read_skill":
        key = a["name"]
        if not key.startswith("rm-"):
            key = "rm-" + key
        return dict(
            instructions=child(ROOT / "skills", key + "/SKILL.md").read_text("utf8")
        )
    raise ValueError("工具不可用 " + name)
