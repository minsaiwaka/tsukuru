"""Project edits shared by the agent, manual tools and draft replay."""

import copy
import io
import json
import re

from .design import PARAMS
from .project import at
from .store import ROOT, check, child

DEFAULT = json.loads((ROOT / "resources/sample.json").read_bytes())["maps"]["1"][
    "events"
][1]["pages"][0]


def cmd(n, *args, d=0):
    return dict(code=n, indent=d, parameters=list(args))


def say(p, text, d=0, speaker=""):
    check(text and len(text) <= 4000, "请输入对白。")
    out = []
    for j, line in enumerate(text.split("\n")):
        if j % 4 == 0:
            out.append(
                cmd(101, "", 0, 0, 2, *([speaker] if p.version == "MZ" else []), d=d)
            )
        out.append(cmd(401, line, d=d))
    return out


def choices(p, opts):
    check(1 <= len(opts) <= (4 if p.legacy else 6), "选项数量超限。")
    result = [cmd(102, [o["label"] for o in opts], -1, 0, 2, 0)]
    for i, o in enumerate(opts):
        result.extend([cmd(402, i, o["label"]), *say(p, o["reply"], 1), cmd(0, d=1)])
    return [*result, cmd(404)]


def page(a, lines, conditions=None, trigger=0):
    pg = copy.deepcopy(DEFAULT)
    pg.update(
        trigger=trigger,
        priorityType=0 if trigger in [1, 3] else 1,
        list=lines + [cmd(0)],
    )
    pg["conditions"].update(conditions or {})
    pg["image"].update(
        characterName=a.get("character", ""), characterIndex=a.get("characterIndex", 0)
    )
    return pg


def cell(m, x, y):
    check(0 <= x < m["width"] and 0 <= y < m["height"], "坐标越界。")
    return x + y * m["width"]


def place(p, a, pages):
    mid = a["mapId"]
    m = p.edit_map(mid)
    x, y = a["x"], a["y"]
    cell(m, x, y)
    check(
        not any(e and (e["x"], e["y"]) == (x, y) for e in m["events"]), "此格已有事件。"
    )
    eid = len(m["events"])
    check(1 <= eid <= 999, "事件数量或索引异常。")
    m["events"].append(dict(id=eid, name=a["name"], note="", x=x, y=y, pages=pages))
    return f"M{mid} E{eid} · " + a["name"]


def transfer(p, a):
    k, x, y = a["toMap"], a["toX"], a["toY"]
    cell(p.map(k), x, y)
    return cmd(201, 0, k, x, y, 2, 0)


def draft_event(p, a):
    if a["type"] == "transfer":
        return place(p, a, [page(a, [transfer(p, a)], trigger=1)])
    lines = say(p, a["text"])
    if a.get("choices"):
        lines += choices(p, a["choices"])
    pages = []
    if a.get("repeatText"):
        lines.append(cmd(123, "A", 0))
        pages = [
            page(
                a, say(p, a["repeatText"]), dict(selfSwitchValid=True, selfSwitchCh="A")
            )
        ]
    return place(p, a, [page(a, lines), *pages])


def quest(p, a, battle):
    var = a["variableId"]
    check(0 < var < len(p.system.get("variables", [])), "变量 ID 不存在。")

    def cond(v):
        return dict(variableValid=True, variableId=var, variableValue=v)

    def setvar(v, d=0):
        return cmd(122, var, var, 0, 0, v, d=d)

    def line(k, d=0):
        return say(p, a[k], d)

    g = a["giver"]
    t = a["target"]
    result = [
        place(
            p,
            g,
            [
                page(g, line("offer") + [setvar(1)]),
                page(g, line("reminder"), cond(1)),
                page(
                    g,
                    line("complete") + [cmd(125, 0, 0, a["gold"]), setvar(3)],
                    cond(2),
                ),
                page(g, line("after"), cond(3)),
            ],
        )
    ]
    if battle:
        check(at(p.db.get("Troops", []), a["troopId"]), "敌群不存在。")
        lines = line("challenge") + [
            cmd(301, 0, a["troopId"], True, True),
            cmd(601),
            *line("win", 1),
            setvar(2, 1),
            cmd(0, d=1),
            cmd(602),
            *line("escape", 1),
            cmd(0, d=1),
            cmd(603),
            cmd(314, 0, 0, d=1),
            *line("lose", 1),
            cmd(0, d=1),
            cmd(604),
        ]
        intro = dict(a["intro"], name="开场")
        result.append(
            place(
                p,
                intro,
                [
                    page({}, say(p, intro["text"]) + [cmd(123, "A", 0)], trigger=3),
                    page({}, [], dict(selfSwitchValid=True)) | {"through": True},
                ],
            )
        )
    else:
        lines = line("contact") + [setvar(2)]
    result.append(
        place(
            p,
            t,
            [
                page(t, say(p, a.get("before", "…"))),
                page(t, lines, cond(1)),
                page({}, [], cond(2)) | {"through": True},
            ],
        )
    )
    return " / ".join(result)


def tile(p, m, x, y, z, value, before=None):
    check(
        type(value) is int
        and z
        in (
            (0, 1, 2)
            if p.version == "XP"
            else (0, 1, 2, 4, 5)
            if p.legacy
            else range(6)
        ),
        "该层不可用。",
    )
    i = cell(m, x, y) + z * m["width"] * m["height"]
    limit = (
        16
        if z == 4
        else 256
        if z == 5
        else len(at(p.tiles, m["tilesetId"], {}).get("flags", []))
    )
    check(0 <= value < limit, "图块、阴影或区域编号越界。")
    check(before is None or before == m["data"][i], "原图块已变化。")
    m["data"][i] = value


def effects(e):
    typ = e["type"]
    frames = e.get("frames", 30)
    target = e.get("target", 0)
    if typ in ("se", "bgs", "voice"):
        return cmd(
            245 if typ == "bgs" else 250,
            dict(name=e["name"], volume=e.get("volume", 85), pitch=100, pan=0),
        )
    return {
        "black": cmd(221),
        "lit": cmd(222),
        "wait": cmd(230, frames),
        "stop_bgs": cmd(246, 1),
        "flash": cmd(224, [255, 255, 255, 128], frames, True),
        "shake": cmd(225, 4, 5, frames, True),
        "balloon": cmd(213, target, e.get("id", 1), True),
        "animation": cmd(212, target, e.get("id", 1), True),
    }[typ]


def picture(e):
    return cmd(
        231,
        e.get("slot", e.get("id", 1)),
        e["name"],
        0,
        0,
        e["x"],
        e["y"],
        100,
        100,
        255,
        0,
    )


def scene(p, a):
    lines = []
    for b in a["beats"]:
        k = b["type"]
        if k == "say":
            lines += say(p, b["text"], speaker=b.get("speaker", ""))
        elif k == "choice":
            lines += choices(p, b["options"])
        elif k == "switch":
            lines.append(cmd(121, b["id"], b["id"], 0 if b["value"] else 1))
        elif k == "variable":
            lines.append(cmd(122, b["id"], b["id"], 0, 0, b["value"]))
        elif k == "picture":
            lines.append(picture(b))
        elif k == "erase":
            lines.append(cmd(235, b["id"]))
        elif k == "common":
            lines.append(cmd(117, b["id"]))
        else:
            lines.append(effects(b))
    pages = []
    if a.get("repeatText"):
        lines.append(cmd(123, "A", 0))
        pages = [page(a, say(p, a["repeatText"]), dict(selfSwitchValid=True))]
    return place(p, a, [page(a, lines), *pages])


def edit(p, name, a):
    mid = a.get("mapId")
    if p.legacy:
        check(
            name
            in (
                "draft_event",
                "revise_event",
                "revise_tile",
                "revise_dialogue",
                "revise_page",
                "draft_link",
            ),
            "RGSS 工程仅支持地图和事件修改。",
        )
    if name == "draft_world":
        check(
            p.version == "MV"
            and not p.demo
            and list(p.maps) == [1]
            and child(p.root, ".tsukuru-template").is_file()
            and not p.edits,
            "仅可用于刚创建的 MV 空白工程。",
        )
        src = p.map(1)
        size = src["width"] * src["height"]
        check(
            not any(src["events"])
            and len(set(src["data"][:size])) == 1
            and not any(src["data"][size:]),
            "地图已有内容。",
        )
        check(all(at(p.db["Actors"], i) for i in a["party"]), "队员不存在。")
        p.system = p.edit_db("System")
        p.infos = p.edit_db("MapInfos")
        p.infos[:] = [None]
        for i, settings in enumerate(a["maps"], 1):
            m = copy.deepcopy(src)
            n = settings["width"] * settings["height"]
            check(i == 1 or not child(p.root, p.rel(i)).exists(), "地图已存在。")
            m.update(
                {k: settings[k] for k in ("width", "height", "tilesetId")},
                data=[settings["floor"]] * n + [0] * (5 * n),
                displayName=settings["name"],
            )
            tile(p, m, 0, 0, 0, settings["floor"])
            for k in ("battleback1", "battleback2"):
                if k in settings:
                    m[k + "Name"] = settings[k]
                    m["specifyBattleback"] = True
            p.maps[i] = m
            p.changed.add(p.rel(i))
            p.infos.append(
                dict(
                    id=i,
                    expanded=False,
                    name=settings["name"],
                    order=i,
                    parentId=0,
                    scrollX=0,
                    scrollY=0,
                )
            )
        start = a["start"]
        cell(p.map(start["mapId"]), start["x"], start["y"])
        p.title = a["title"]
        p.start = [start[k] for k in ("mapId", "x", "y")]
        p.system.update(
            gameTitle=p.title,
            startMapId=p.start[0],
            startX=p.start[1],
            startY=p.start[2],
            partyMembers=a["party"],
        )
        if "currency" in a:
            p.system["currencyUnit"] = a["currency"]
        if "titleImage" in a:
            p.system["title1Name"] = a["titleImage"]
        return p.title
    if name == "draft_event":
        return draft_event(p, a)
    if name == "draft_link":

        def door(x, y):
            return draft_event(
                p,
                dict(
                    **x,
                    type="transfer",
                    toMap=y["mapId"],
                    toX=y["landX"],
                    toY=y["landY"],
                ),
            )

        return door(a["a"], a["b"]) + " / " + door(a["b"], a["a"])
    if name in ("draft_quest", "draft_battle_quest"):
        return quest(p, a, name == "draft_battle_quest")
    if name == "draft_scene":
        return scene(p, a)
    if name in ("revise_tile", "draft_tiles", "draft_room", "draft_encounter"):
        m = p.edit_map(mid)
        if name == "revise_tile":
            tile(p, m, a["x"], a["y"], a["layer"], a["after"], a["before"])
        elif name == "draft_encounter":
            check(at(p.db.get("Troops", []), a["troopId"]), "敌群不存在。")
            m.setdefault("encounterList", []).append(
                dict(
                    troopId=a["troopId"],
                    weight=a["weight"],
                    regionSet=[a["region"]] if a["region"] else [],
                )
            )
        else:
            if name == "draft_room":
                w, h = m["width"], m["height"]
                for y in range(h):
                    for x in range(w):
                        tile(
                            p,
                            m,
                            x,
                            y,
                            0,
                            a["wall"]
                            if x in (0, w - 1) or y in (0, h - 1)
                            else a["floor"],
                        )
                for ob in a["props"]:
                    tile(p, m, ob["x"], ob["y"], 2, ob["tile"])
            for box in a.get("rectangles", a.get("zones", [])):
                cell(m, box["x"] + box["w"] - 1, box["y"] + box["h"] - 1)
                for y in range(box["y"], box["y"] + box["h"]):
                    for x in range(box["x"], box["x"] + box["w"]):
                        tile(p, m, x, y, box.get("layer", 0), box["tile"])
        return f"M{mid} · {name}"
    if name.startswith("revise_") or name in ("stage_portrait", "draft_effects"):
        p.edit_map(mid)
        e = p.event(mid, a["eventId"])
        pg = at(e["pages"], a.get("page", 1) - 1)
        check(pg, "事件页不存在。")
        lines = pg["list"]
        idx = a.get("line", 1) - 1
        c = at(lines, idx)
        if name == "revise_page":
            check(all(pg.get(k) == v for k, v in a["before"].items()), "事件页已变化。")
            pg.update(a["after"])
        elif name == "revise_costume":
            pages = [
                q for q in e["pages"] if q["image"].get("characterName") == a["old"]
            ]
            check(pages and a["old"], "没有匹配的行走图。")
            for q in pages:
                q["image"].update(
                    characterName=a["character"], characterIndex=a["index"]
                )
        elif name == "revise_picture":
            check(c and c["code"] == 231, "该行没有图片指令。")
            v = c["parameters"]
            v[1] = a["name"]
            v[3:8] = [0, a["x"], a["y"], a["scale"], a["scale"]]
        elif name in ("stage_portrait", "draft_effects"):
            check(c, "指定行不存在。")
            ins = (
                [picture(a), cmd(230, a["frames"])]
                if name == "stage_portrait"
                else [effects(i) for i in a["effects"]]
            )
            for t in ins:
                t["indent"] = c["indent"]
            lines[idx:idx] = ins
        elif a.get("type") == "transfer":
            check(
                c and c["code"] == 201 and c["parameters"][0] == 0, "该行不是固定传送。"
            )
            c["parameters"][1:4] = transfer(p, a)["parameters"][1:4]
        else:
            check(
                c and c["code"] == 401 and c["parameters"][0] == a["oldText"],
                "对白行不匹配。",
            )
            lines[idx : idx + 1] = [
                cmd(401, v, d=c["indent"]) for v in a["text"].split("\n")
            ]
        return f"M{mid} E{e['id']} · {name}"
    if name in ("draft_learning", "draft_curve"):
        c = p.edit_db("Classes")[a["classId"]]
        if name == "draft_learning":
            check(at(p.db.get("Skills", []), a["skillId"]), "技能不存在。")
            c.setdefault("learnings", []).append(
                dict(level=a["level"], skillId=a["skillId"], note="")
            )
            c["learnings"].sort(key=lambda v: v["level"])
        else:
            curve = c["params"][PARAMS.index(a["param"])]
            lo = a["levelFrom"]
            hi = a["levelTo"]
            check(
                1 <= lo <= hi <= 99 and (hi != lo or a["to"] == a["from"]),
                "等级区间无效。",
            )
            for i in range(lo, hi + 1):
                curve[i] = round(
                    a["from"] + (i - lo) * (a["to"] - a["from"]) / max(1, hi - lo)
                )
        return c["name"] + " · " + name
    if name == "draft_actor":
        rows = p.edit_db("Actors")
        i = a["actorId"]
        check(i <= len(rows), "角色编号应连续。")
        row = copy.deepcopy(at(rows, a.get("cloneFrom", i)))
        check(row, "请指定要复制的角色。")
        row.update({k: v for k, v in a.items() if k not in ("actorId", "cloneFrom")})
        row["id"] = i
        check(
            at(p.db["Classes"], row["classId"])
            and row["initialLevel"] <= row["maxLevel"],
            "职业或等级不匹配。",
        )
        rows[i : i + 1] = [row]
        return row["name"]
    if name == "draft_foe":
        rows = p.edit_db("Enemies")
        i = a.get("enemyId", len(rows))
        check(i <= len(rows), "敌人编号应连续。")
        r = dict(
            id=i,
            name=a["name"],
            battlerName=a["battler"],
            battlerHue=a.get("hue", 0),
            params=a["params"],
            gold=a.get("gold", 0),
            exp=a.get("exp", 0),
            actions=[
                dict(
                    skillId=t,
                    conditionType=0,
                    conditionParam1=0,
                    conditionParam2=0,
                    rating=5,
                )
                for t in a.get("skills", [1])
            ],
            traits=[],
            dropItems=[dict(kind=0, dataId=1, denominator=1) for _ in range(3)],
            note="",
        )
        rows[i : i + 1] = [r]
        return r["name"]
    return asset(p, name, a)


def asset(p, name, a):
    filename = a.get("title", a.get("name", ""))
    check(
        not re.search(r'[\\/:*?"<>|\x00-\x1f]', filename) and ".." not in filename,
        "文件名无效。",
    )
    if name == "draft_document":
        rel = f"Tsukuru_{filename}.md"
        data = a["content"].encode()
    elif name == "draft_ui":
        filename = "TsukuruUI"
        rel = "js/plugins/TsukuruUI.js"
        check(p.version == "MV" and a, "需指定 MV 窗口参数。")
        rows = []
        for key, (method, lo, hi) in {
            "fontSize": ("standardFontSize", 12, 56),
            "padding": ("standardPadding", 0, 48),
            "opacity": ("standardBackOpacity", 0, 255),
        }.items():
            if key in a:
                check(type(a[key]) is int and lo <= a[key] <= hi, "窗口参数越界。")
                rows.append(
                    "Window_Base.prototype."
                    + method
                    + " = function() { return "
                    + str(a[key])
                    + "; };"
                )
        data = "\n".join(rows).encode()
    elif name == "draft_hud":
        rel = "js/plugins/TsukuruHUD.js"
        data = (ROOT / "resources/TsukuruHUD.js").read_bytes()
    elif name == "draft_plugin":
        check(re.fullmatch(r"[a-zA-Z][\w-]*", filename), "请使用英文插件文件名。")
        rel = f"js/plugins/{filename}.js"
        data = a["source"].encode()
    elif name in ("draft_pixel", "draft_character"):
        from PIL import Image, ImageDraw

        if name == "draft_pixel":
            h = len(a["rows"])
            w = len(a["rows"][0])
            scale = a.get("scale", 1)
            check(
                1 <= w * h * scale * scale <= 4000000
                and all(len(r) == w for r in a["rows"]),
                "像素矩阵无效。",
            )
            image = Image.new("RGBA", (w, h))
            pen = ImageDraw.Draw(image)
            for y, row in enumerate(a["rows"]):
                for x, v in enumerate(row):
                    if v != ".":
                        pen.point((x, y), fill=a["palette"][int(v, 16)])
            image = image.resize((w * scale, h * scale), Image.Resampling.NEAREST)
        else:
            image = Image.new("RGBA", (48, 80))
            pen = ImageDraw.Draw(image)
            for r in range(4):
                for f in range(3):
                    x = f * 16
                    y = r * 20
                    for j in range(2):
                        foot = 19 - int(f != 1 and j == f // 2)
                        pen.rectangle(
                            (x + 4 + 4 * j, y + 15, x + 7 + 4 * j, y + foot),
                            a.get("boots", "#332628"),
                        )
                    pen.rectangle((x + 3, y + 10, x + 12, y + 16), a["coat"])
                    pen.rectangle((x + 4, y + 10, x + 11, y + 11), a["accent"])
                    pen.rounded_rectangle((x + 2, y + 1, x + 13, y + 10), 3, a["hair"])
                    if r != 3:
                        dx = [0, -2, 2][r]
                        pen.rectangle(
                            (x + 4 + dx, y + 5, x + 11 + dx, y + 9),
                            a.get("skin", "#f3c8a5"),
                        )
                        for xx in [5, 10] if not r else [5 if r == 1 else 10]:
                            pen.line(
                                (x + xx + dx, y + 6, x + xx + dx, y + 7), "#262026"
                            )
            image = image.resize(
                (a.get("width", 48) * 3, a.get("height", 48) * 4),
                Image.Resampling.NEAREST,
            )
        char = name == "draft_character" or a.get("kind") == "character"
        rel = ("img/characters/$" if char else "img/pictures/") + filename + ".png"
        stream = io.BytesIO()
        image.save(stream, format="PNG")
        data = stream.getvalue()
    else:
        raise ValueError("此类型无法写入。")
    check(filename or name == "draft_hud", "请输入文件名。")
    check(
        rel not in p.assets and (p.demo or not child(p.root, rel).exists()),
        "目标文件已存在。",
    )
    p.assets[rel] = data
    return rel
