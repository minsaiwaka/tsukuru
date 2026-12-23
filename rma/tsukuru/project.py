"""Native project reader. All edits are staged; only the desktop can publish them."""

from __future__ import annotations

import copy
import json
import re
import uuid
from pathlib import Path

from .design import event_review, regressions
from .store import ROOT, atomic, base, check, child, dump, sha
from .tools import MARKERS


def at(rows, index, default=None):
    return (
        rows[index]
        if type(index) is int and 0 <= index < len(rows) and rows[index] is not None
        else default
    )


def active(event, state=None, mid=0):
    state = state or {}
    for i in range(len(event["pages"]), 0, -1):
        c = event["pages"][i - 1].get("conditions", {})
        if any(
            c.get(k + "Valid") and c[k + "Id"] not in state.get(group, [])
            for k, group in [
                ("switch1", "switches"),
                ("switch2", "switches"),
                ("actor", "actors"),
                ("item", "items"),
            ]
        ):
            continue
        if (
            c.get("variableValid")
            and state.get("variables", {}).get(str(c["variableId"]), 0)
            < c["variableValue"]
        ):
            continue
        if c.get(
            "selfSwitchValid"
        ) and f"{mid}/{event['id']}/{c['selfSwitchCh']}" not in state.get(
            "selfSwitches", []
        ):
            continue
        return i
    return 0


def exists_link(p):
    return p.is_symlink() or getattr(p, "is_junction", lambda: False)()


class Project:
    def __init__(self, root=""):
        self.root = str(Path(root).resolve()) if root else ""
        self.demo = not self.root
        self.db = {}
        self.maps = {}
        self.files = {}
        self.assets = {}
        self.edits = []
        self.changed = set()
        self.infos = []
        self.common = []
        self.sheets = []
        self.legacy = False
        self.version = "MV"
        if self.demo:
            raw = json.loads((ROOT / "resources/sample.json").read_bytes())
            self.maps = {int(k): m for k, m in raw["maps"].items()}
            self.system = raw["system"]
            self.tiles = raw["tiles"]
            self.db = raw["db"]
        else:
            d = Path(self.root)
            check(
                not d.is_relative_to((base() / "accounts").resolve()),
                "请选择独立游戏工程。",
            )
            markers = [
                f for f in d.iterdir() if f.suffix.lower() in MARKERS and f.is_file()
            ]
            check(len(markers) == 1, "请选择只含一个 XP、VX Ace、MV 或 MZ 入口的目录。")
            self.marker = markers[0]
            self.version = MARKERS[self.marker.suffix.lower()].replace(" ", "")
            self.legacy = self.version in ("XP", "VXAce")
            self.suffix = (
                ".rxdata"
                if self.version == "XP"
                else ".rvdata2"
                if self.legacy
                else ".json"
            )
            if self.legacy:
                from .rgss import load

                load(self)
            else:
                for file in sorted(child(d, "data").glob("*.json")):
                    name = file.stem
                    if not re.fullmatch(
                        r"Map[0-9]{3,4}|System|MapInfos|CommonEvents|Tilesets|Actors|Classes|Skills|Items|Weapons|Armors|States|Enemies|Troops|Animations",
                        name,
                    ):
                        continue
                    obj = json.loads(self.read("data/" + file.name).decode("utf-8-sig"))
                    if name.startswith("Map") and name != "MapInfos":
                        self.maps[int(name[3:])] = obj
                    else:
                        self.db[name] = obj
                check(
                    all(k in self.db for k in ("System", "MapInfos")),
                    "缺少 System.json 或 MapInfos.json。",
                )
                self.system = self.db["System"]
                self.infos = self.db["MapInfos"]
                self.tiles = self.db.get("Tilesets", [])
                self.common = self.db.get("CommonEvents", [])
                if child(d, "js/plugins.js").is_file():
                    self.read("js/plugins.js")
            folder = child(
                d, "Graphics/Characters" if self.legacy else "img/characters"
            )
            self.sheets = [p.stem for p in folder.glob("*.png") if not exists_link(p)]
        check(self.maps, "工程中没有地图。")
        for mid, m in self.maps.items():
            size = m["width"] * m["height"]
            check(
                0 < size <= 1000000
                and len(m["data"]) == 6 * size
                and isinstance(m["events"], list),
                f"地图 {mid} 数据尺寸异常。",
            )
        self.title = self.system.get("gameTitle") or Path(self.root).name
        self.start = [self.system.get(k, 0) for k in ("startMapId", "startX", "startY")]
        self.focus = self.start[0] if self.start[0] in self.maps else min(self.maps)
        self.rev = uuid.uuid4().hex
        self.initial_stamp = self.stamp()

    def read(self, rel):
        f = child(self.root, rel)
        check(f.is_file() and f.stat().st_size <= 48000000, "无效文件 " + rel)
        data = f.read_bytes()
        self.files[rel] = sha(data)
        return data

    def stamp(self):
        if self.demo:
            return "demo"
        rows = []
        for folder in (
            ("Data", "Graphics/Characters")
            if self.legacy
            else ("data", "js", "js/plugins", "img/characters", "img/tilesets")
        ):
            for f in sorted(child(self.root, folder).glob("*")):
                if f.is_file():
                    st = f.stat()
                    rows.append([folder, f.name, st.st_mtime_ns, st.st_size])
        return sha(dump(rows))

    def map(self, mid):
        check(type(mid) is int and mid in self.maps, "地图不存在。")
        return self.maps[mid]

    def name(self, mid):
        return (
            (at(self.infos, mid, {}) or {}).get("name")
            or self.maps[mid].get("displayName")
            or "Map " + str(mid)
        )

    def event(self, mid, eid):
        e = at(self.map(mid)["events"], eid)
        check(e and e["id"] == eid, "事件不存在。")
        return e

    def info(self):
        return dict(
            version=self.version,
            title=self.title,
            demo=self.demo,
            start=self.start,
            maps=[
                dict(
                    id=i,
                    name=self.name(i),
                    width=m["width"],
                    height=m["height"],
                    events=sum(bool(e) for e in m["events"]),
                )
                for i, m in self.maps.items()
            ],
            pending=self.edits,
        )

    def view(self):
        return dict(
            root=self.root,
            info=self.info(),
            focus=self.focus,
            rev=self.rev,
            stamp=self.initial_stamp,
        )

    def state(self):
        return dict(
            actors=self.system.get("partyMembers", []),
            switches=[],
            selfSwitches=[],
            variables={},
            items=[],
            gold=0,
        )

    def design(self, mid, state=None):
        m = self.map(mid)
        events = []
        for e in filter(None, m["events"]):
            pages = []
            for pg in e["pages"]:
                cs = pg["list"]
                pg = {
                    **pg,
                    "tileId": pg.get("image", {}).get("tileId", 0),
                    "length": len(cs),
                    "canExit": any(
                        c["code"]
                        in (
                            117,
                            121,
                            122,
                            123,
                            126,
                            129,
                            201,
                            214,
                            353,
                            354,
                            355,
                            356,
                            357,
                        )
                        for c in cs
                    ),
                    "canWait": any(
                        c["code"]
                        in (101, 102, 103, 104, 117, 201, 230, 301, 355, 356, 357)
                        for c in cs
                    ),
                    "transfers": [
                        dict(
                            line=i,
                            mapId=c["parameters"][1],
                            x=c["parameters"][2],
                            y=c["parameters"][3],
                        )
                        for i, c in enumerate(cs, 1)
                        if c["code"] == 201
                        and len(c["parameters"]) >= 4
                        and not c["parameters"][0]
                    ],
                }
                pages.append(pg)
            events.append(
                {**e, "pages": pages, "active": active(e, state or self.state(), mid)}
            )
        return {
            **m,
            "events": events,
            "version": self.version,
            "mapId": mid,
            "start": self.start,
            "flags": at(self.tiles, m.get("tilesetId"), {}).get("flags", []),
            "sizes": {str(i): [v["width"], v["height"]] for i, v in self.maps.items()},
        }

    def rows(self):
        def lines(cmds, loc):
            for i, c in enumerate(cmds, 1):
                if c["code"] in (401, 405, 108, 408, 102) and c.get("parameters"):
                    for s in (
                        c["parameters"][0] if c["code"] == 102 else [c["parameters"][0]]
                    ):
                        if isinstance(s, str):
                            yield dict(
                                **loc,
                                kind="choice" if c["code"] == 102 else "text",
                                text=s,
                                line=i,
                            )

        for mid, m in self.maps.items():
            yield dict(mapId=mid, kind="map", text=self.name(mid))
            for e in filter(None, m["events"]):
                loc = dict(mapId=mid, eventId=e["id"], x=e["x"], y=e["y"])
                yield dict(**loc, kind="event", text=e["name"])
                for i, pg in enumerate(e["pages"], 1):
                    yield from lines(pg["list"], dict(**loc, page=i))
        for ce in filter(None, self.common):
            yield dict(kind="common", commonId=ce["id"], text=ce["name"])
            yield from lines(ce["list"], dict(commonId=ce["id"]))
        for name, rows in self.db.items():
            if isinstance(rows, list):
                for row in filter(None, rows):
                    if row.get("name"):
                        yield dict(kind=name, text=row["name"], recordId=row["id"])
        for key in ["switches", "variables"]:
            for i, s in enumerate(self.system.get(key, [])):
                if s:
                    yield dict(kind=key, text=s, recordId=i)

    def audit(self):
        issues = []
        notes = []
        pages = 0
        for mid in self.maps:
            m = self.design(mid)
            pages += sum(len(e["pages"]) for e in m["events"])
            for r in event_review(m, {"_internal": True}):
                (issues if r["code"] == "invalid_transfer" else notes).append(
                    f"M{mid} E{r.get('eventId', '')} P{r.get('page', '')} · {r['code']}"
                )
            for e in m["events"]:
                loc = f"M{mid} E{e['id']}"
                if not e["pages"] or not (
                    0 <= e["x"] < m["width"] and 0 <= e["y"] < m["height"]
                ):
                    issues.append(loc + " 事件结构或位置异常")
                for p in e["pages"]:
                    img = p.get("image", {}).get("characterName")
                    if img and img not in self.sheets:
                        notes.append(loc + " 行走图 " + img)
                    for c in p["list"]:
                        if c["code"] == 117 and not at(self.common, c["parameters"][0]):
                            issues.append(loc + " 缺少公共事件")
        return dict(
            maps=len(self.maps),
            pages=pages,
            errors=len(issues),
            warnings=len(notes),
            issues=issues,
            notes=notes,
        )

    def rel(self, mid):
        return (
            ("Data/" if self.legacy else "data/")
            + f"Map{mid:03d}"
            + getattr(self, "suffix", ".json")
        )

    def original(self, rel):
        if rel not in self.files or self.demo:
            return b""
        data = child(self.root, rel).read_bytes()
        check(sha(data) == self.files[rel], "源文件已变化 " + rel)
        return data

    def fork(self):
        p = copy.copy(self)
        p.maps = self.maps.copy()
        p.db = self.db.copy()
        p.assets = self.assets.copy()
        p.edits = self.edits[:]
        p.changed = set(self.changed)
        p.touched = set()
        return p

    def edit_map(self, mid):
        self.map(mid)
        if mid not in self.touched:
            self.maps[mid] = copy.deepcopy(self.maps[mid])
            self.touched.add(mid)
        self.changed.add(self.rel(mid))
        return self.maps[mid]

    def edit_db(self, key):
        check(not self.legacy and key in self.db, "没有可编辑的数据库表。")
        self.db[key] = copy.deepcopy(self.db[key])
        self.changed.add(f"data/{key}.json")
        return self.db[key]

    def outputs(self):
        result = dict(self.assets)
        for rel in self.changed:
            name = Path(rel).stem
            if self.legacy:
                from .rgss import encode

                result[rel] = encode(self, int(name[3:]))
            else:
                value = (
                    self.maps[int(name[3:])]
                    if re.fullmatch(r"Map\d+", name)
                    else self.db[name]
                )
                result[rel] = dump(value).encode()
        return result

    def stage(self, name, args):
        from .editing import edit

        work = self.fork()
        summary = edit(work, name, args)
        work.rev = uuid.uuid4().hex
        self.__dict__.update(work.__dict__)
        self.edits.append(
            dict(
                name=name,
                summary=summary,
                mapId=args.get("mapId"),
                files=sorted(self.changed | self.assets.keys()),
            )
        )
        return dict(summary=summary, changes=1, revision=self.rev)

    def findings(self, prior):
        return [
            row
            for mid in self.maps
            if self.maps[mid] is not prior.maps.get(mid)
            for row in regressions(
                prior.design(mid) if mid in prior.maps else None, self.design(mid)
            )
        ]

    def save(self, store, apply=False):
        check(self.edits and not (apply and self.demo), "需要真实工程和待写入的草稿。")
        check(self.stamp() == self.initial_stamp, "工程已变化，请重新核对。")
        data = self.outputs()
        before = {}
        created = set()
        for rel, content in data.items():
            check(
                rel in self.files or self.demo or not child(self.root, rel).exists(),
                "文件已存在 " + rel,
            )
            before[rel] = self.original(rel)
            if rel not in self.files:
                created.add(rel)
        folder = "output/" + uuid.uuid4().hex
        for rel, content in data.items():
            store.write(folder + "/after/" + rel, content)
            if rel not in created:
                store.write(folder + "/before/" + rel, before[rel])
        store.write(
            folder + "/review.json",
            dump(
                dict(
                    root=self.root, title=self.title, edits=self.edits, files=list(data)
                )
            ).encode(),
        )
        if apply:
            written = []
            try:
                for rel, content in data.items():
                    f = child(self.root, rel)
                    self.original(rel)
                    atomic(f, content, rel in created)
                    written.append(rel)
                    check(f.read_bytes() == content, "写入核对失败。")
                Project(self.root)
            except Exception:
                for rel in reversed(written):
                    f = child(self.root, rel)
                    if f.read_bytes() != data[rel]:
                        continue
                    if rel in created:
                        f.unlink()
                    else:
                        atomic(f, before[rel])
                raise
        return folder
