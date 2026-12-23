"""Concrete evidence, exact postconditions and independent acceptance."""

import re

from .design import PARAMS
from .editing import cell
from .project import at
from .store import check


def goal_met(p, g):
    try:
        for field in (
            "mapId",
            "eventId",
            "classId",
            "actorId",
            "skillId",
            "level",
            "page",
            "line",
        ):
            if field in g and (type(g[field]) is not int or g[field] < 1):
                return False
        return bool(check_goal(p, g))
    except (KeyError, IndexError, ValueError, TypeError, AttributeError):
        return False


def check_goal(p, g):
    k = g["kind"]
    mid = g.get("mapId")
    eid = g.get("eventId")
    if k == "file":
        return g["file"] in p.assets and bool(p.assets[g["file"]])
    if k == "world":
        return (
            p.title == g["title"] and p.start == g["start"] and len(p.maps) == g["maps"]
        )
    if k == "enemy":
        foe = p.db["Enemies"][g["enemyId"]]
        return foe["name"] == g["name"] and foe["params"] == g["params"]
    if k == "page":
        pg = p.event(mid, eid)["pages"][g["page"] - 1]
        return bool(g["fields"]) and all(pg.get(k) == v for k, v in g["fields"].items())
    if k == "actor":
        return p.db["Actors"][g["actorId"]]["name"] == g["name"]
    if k == "learning":
        return any(
            v["skillId"] == g["skillId"] and v["level"] == g["level"]
            for v in p.db["Classes"][g["classId"]]["learnings"]
        )
    if k == "stat":
        return (
            p.db["Classes"][g["classId"]]["params"][PARAMS.index(g["param"])][
                g["level"]
            ]
            == g["value"]
        )
    m = p.map(mid)
    if k == "tile":
        check(type(g["layer"]) is int and g["layer"] in range(6), "图层无效。")
        return (
            m["data"][cell(m, g["x"], g["y"]) + m["width"] * m["height"] * g["layer"]]
            == g["value"]
        )
    if k == "encounter":
        return any(
            t["troopId"] == g["troopId"]
            and t["weight"] == g["weight"]
            and (g["region"] in t["regionSet"] if g["region"] else not t["regionSet"])
            for t in m["encounterList"]
        )
    if k == "event":
        return any(
            e and (e["x"], e["y"], e["name"]) == (g["x"], g["y"], g["name"])
            for e in m["events"]
        )
    if k == "valid_transfers":
        for e in filter(None, m["events"]):
            for pg in e["pages"]:
                for c in pg["list"]:
                    if c["code"] == 201:
                        x = c["parameters"]
                        if x[0] != 0:
                            return False
                        cell(p.map(x[1]), x[2], x[3])
        return True
    page = at(p.event(mid, eid)["pages"], g["page"] - 1)
    cs = page["list"]
    if k == "story":
        return (
            any(g["phrase"] in c["parameters"][0] for c in cs if c["code"] == 401)
            == g["present"]
        )
    c = at(cs, g["line"] - 1)
    if k == "dialogue":
        return c["code"] == 401 and c["parameters"][0] == g["text"]
    if k == "transfer":
        cell(p.map(g["toMap"]), g["toX"], g["toY"])
        return c["code"] == 201 and c["parameters"][:4] == [
            0,
            g["toMap"],
            g["toX"],
            g["toY"],
        ]
    return False


def event_targets(title, maps):
    """Group explicit event numbers under the map named in the same clause."""
    grouped = {}
    current = None
    for token in re.finditer(
        r"(?:地图|マップ|맵|\bmap|\bM)\s*#?\s*(\d+)|(?:事件|イベント|이벤트|\bevent|\bE)\s*#?\s*(\d+)",
        title,
        re.I,
    ):
        if token[1]:
            current = int(token[1])
        else:
            grouped.setdefault(current, set()).add(int(token[2]))
    return [
        (m, e)
        for m in maps or [None]
        for e in sorted(grouped.get(m) or grouped.get(None) or {None})
    ]


def assess(p, stage, receipts, goals, base_edits):
    issues = []
    successful = []
    for g in [*stage.get("checks", []), *goals]:
        try:
            ok = goal_met(p, g)
        except (KeyError, IndexError, TypeError, ValueError):
            ok = False
        if not ok:
            issues.append(f"目标未满足 · {g.get('kind', '?')}")
    for tool in stage.get("requires", []):
        edits = tool.startswith(("draft_", "revise_", "stage_"))
        matches = [
            r
            for r in receipts
            if r["tool"] == tool and (edits or r["revision"] == p.rev)
        ]
        targets = (
            stage.get("mapIds", [])
            if tool
            in (
                "review_layers",
                "review_events",
                "inspect_map",
                "inspect_cell",
                "map_grid",
                "map_layout",
                "revise_tile",
                "draft_event",
                "explore_event",
                "route_trials",
                "experience_review",
                "revise_page",
                "revise_dialogue",
                "revise_event",
            )
            else []
        )
        pairs = [(m, None) for m in targets or [None]]
        if tool in (
            "explore_event",
            "route_trials",
            "revise_event",
            "revise_dialogue",
            "revise_page",
        ):
            pairs = event_targets(stage.get("title", ""), targets)
        for mid, eid in pairs:
            valid = [
                r
                for r in matches
                if (mid is None or r["args"].get("mapId") == mid)
                and (eid is None or r["args"].get("eventId") == eid)
            ]
            tag = tool + (f" · M{mid}" if mid else "") + (f" E{eid}" if eid else "")
            if not valid:
                issues.append("缺少本版本检查 · " + tag)
                continue
            last = valid[-1]
            if not last.get("passed"):
                issues.append(tag + " · " + last.get("reason", "未通过"))
                continue
            if edits and len(p.edits) <= base_edits:
                issues.append(tag + " · 缺少改动")
                continue
            successful.append(tool)
    if len(p.edits) > base_edits:
        required_maps = {
            g["mapId"]
            for g in [*goals, *stage.get("checks", [])]
            if type(g.get("mapId")) is int
        }
        edited = {x.get("mapId") for x in p.edits[base_edits:] if x.get("mapId")}
        missing = edited - required_maps
        if missing:
            issues.append(
                "缺少目标地图的验收条件 · " + ", ".join(map(str, sorted(missing)))
            )
    if (
        not stage.get("requires")
        and not goals
        and not stage.get("checks")
        and len(p.edits) == base_edits
    ):
        issues.append("需要明确的验收条件。")
    return list(dict.fromkeys(issues)), successful


def receipt(name, args, r, p):
    bad = r.get("error", "")
    if name in ("review_layers", "review_events", "explore_event") and r.get(
        "count", 0
    ):
        bad = f"{r['count']} 项待核查"
    if name in (
        "audit",
        "review_game",
        "review_story",
        "review_scene",
        "experience_review",
    ) and r.get("errors"):
        bad = f"{r['errors']} 个错误"
    if r.get("complete") is False or r.get("risks") or r.get("verified") is False:
        bad = r.get("stop") or "未完成"
    if name == "review_game" and r.get("opening", {}).get("errors"):
        bad = "开场检查有未解决问题"
    if name == "verify" and r["scan"]["errors"]:
        bad = "工程仍有错误"
    if name in ("sprites", "plugins") and r.get("issues"):
        bad = "有待检查的资源"
    if name in ("live_quest", "playtest_routes", "rgss_playtest") and not r.get(
        "verified"
    ):
        bad = "缺少实机回执"
    if name == "battle_trials" and r.get("timeouts"):
        bad = "存在超时战斗"
    return dict(
        tool=name, args=args, revision=p.rev, passed=not bad, reason=str(bad)[:220]
    )


def references(p, a):
    kind = a["kind"]
    key = a["id"]
    rows = []

    def add(loc, why, mode="read"):
        rows.append(dict(**loc, reason=why, mode=mode))

    def commands(cs, loc):
        for j, c in enumerate(cs, 1):
            x = c["parameters"]
            k = c["code"]
            ref = dict(**loc, line=j)
            if (k, kind) in ((121, "switch"), (122, "variable")) and x[0] <= key <= x[
                1
            ]:
                add(ref, "control", "write")
            if (
                k == 111
                and len(x) > 1
                and ((x[0], kind) in ((0, "switch"), (1, "variable"), (4, "actor")))
                and x[1] == key
            ):
                add(ref, "branch")
            if k == 117 and kind == "common" and x[0] == key:
                add(ref, "call")
            if k == 201 and not x[0] and kind == "map" and x[1] == key:
                add(ref, "transfer")
            if k == 129 and kind == "actor" and x[0] == key:
                add(ref, "party")
            if k == 122 and x[3] == 1 and kind == "variable" and x[4] == key:
                add(ref, "operand")
            if k == 201 and x[0] == 1 and kind == "variable" and key in x[1:4]:
                add(ref, "destination")

    for mid, m in p.maps.items():
        for e in filter(None, m["events"]):
            for j, pg in enumerate(e["pages"], 1):
                loc = dict(mapId=mid, eventId=e["id"], page=j, x=e["x"], y=e["y"])
                c = pg["conditions"]
                for k in ("switch1", "switch2") if kind == "switch" else (kind,):
                    if c.get(k + "Valid") and c.get(k + "Id") == key:
                        add(loc, "page")
                commands(pg["list"], loc)
    for ce in filter(None, p.common):
        if kind == "switch" and ce.get("switchId") == key:
            add(dict(commonId=ce["id"]), "trigger")
        commands(ce["list"], dict(commonId=ce["id"]))
    if kind == "class":
        for actor in filter(None, p.db.get("Actors", [])):
            if actor.get("classId") == key:
                add(dict(actorId=actor["id"]), "class")
    off = a.get("offset", 0)
    return dict(
        count=len(rows),
        rows=rows[off : off + 60],
        next=off + 60 if len(rows) > off + 60 else None,
    )


def experience(p, a):
    from .routes import Grid, layout, route

    ids = [a["mapId"]] if a.get("mapId") else list(p.maps)
    issues = []
    checks = []
    speech = 0
    choices = 0
    longest = 0
    opening = []
    timing = []
    empty = []
    duplicates = []
    speakers = set()
    for mid in ids:
        grid = Grid(p, mid)
        m = grid.m
        metrics = layout(grid)
        if metrics["components"] > 1:
            checks.append(
                f"M{mid} · {metrics['components']} 个独立步行区，核对传送和回程。"
            )
        if not metrics["upperTileDensity"]:
            checks.append(f"M{mid} · 上层为空，检查关键路口的地标。")
        for e in m["events"]:
            if a.get("eventId") and e["id"] != a["eventId"]:
                continue
            if mid == p.start[0] and e["active"] and len(opening) < 50:
                page = e["pages"][e["active"] - 1]
                if page["trigger"] < 3:
                    r = route(p, p.start, mid, grid.approaches(e, page))
                    opening.append(dict(eventId=e["id"], steps=r.get("distance")))
            for j, page in enumerate(e["pages"], 1):
                if a.get("page") and j != a["page"]:
                    continue
                pictures = {}
                dark = False
                face = ""
                span = 0
                loc = f"M{mid} E{e['id']} P{j}"
                for c in page["list"]:
                    args = c["parameters"]
                    code = c["code"]
                    if code == 231:
                        pictures[args[0]] = args[1]
                    if code == 235:
                        pictures.pop(args[0], None)
                    if code in (221, 222):
                        dark = code == 221
                    if code == 101:
                        face = args[0]
                        if a.get("portrait") and a["portrait"] not in pictures.values():
                            issues.append(loc + " · 对白期间未显示指定立绘")
                        if a.get("face") and a["face"] != face:
                            issues.append(loc + " · 指定头像不匹配")
                        if dark:
                            checks.append(loc + " · 黑屏时出现对话")
                    if c["code"] == 102:
                        choices += 1
                        span = 0
                        labels = [str(t).strip() for t in c["parameters"][0]]
                        if any(not item for item in labels) or len(set(labels)) != len(
                            labels
                        ):
                            duplicates.append(loc)
                    if (
                        c["code"] == 101
                        and len(c["parameters"]) > 4
                        and c["parameters"][4]
                    ):
                        speakers.add(c["parameters"][4])
                    if c["code"] == 401 and not str(c["parameters"][0]).strip():
                        empty.append(loc)
                    if c["code"] in (201, 301, 353, 354):
                        span = 0
                    if c["code"] == 401:
                        speech += 1
                        span += 1
                        longest = max(longest, span)
                        if len(c["parameters"][0]) > a.get("columns", 54):
                            checks.append(loc + " · 长对白，检查换行。")
                    if c["code"] == 230 and c["parameters"][0] >= 180:
                        timing.append(dict(site=loc, frames=c["parameters"][0]))
                if dark:
                    checks.append(loc + " · 确认下一事件恢复画面")
                if pictures:
                    checks.append(
                        loc
                        + " · 确认图片保留时长，槽位 "
                        + ", ".join(map(str, pictures))
                    )
                if span >= 12:
                    checks.append(loc + f" · 连续 {span} 行对白，核对玩家介入时机。")
    if a.get("eventId") and a.get("mapId"):
        e = p.event(a["mapId"], a["eventId"])
        if a.get("page"):
            check(at(e["pages"], a["page"] - 1), "目标事件页不存在。")
    for goal in a.get("checks", []):
        if not goal_met(p, dict(goal, kind="story")):
            issues.append(
                f"M{goal['mapId']} E{goal['eventId']} P{goal['page']} · 剧情约定不匹配 · {goal['phrase']}"
            )
    if duplicates:
        checks.append("选项重复或空白 · " + "、".join(duplicates[:10]))
    if empty:
        checks.append("空白对白行 · " + "、".join(empty[:10]))
    if opening and all(r["steps"] is None for r in opening):
        issues.append("出生地图没有可走到的初始交互。")
    return dict(
        errors=len(issues),
        issues=issues,
        review=checks[:60],
        speakers=sorted(speakers),
        opening=opening,
        lines=speech,
        choices=choices,
        longestDialogue=longest,
        longWaits=timing[:50],
        scope="初始状态和指令统计，供试玩复核",
    )
