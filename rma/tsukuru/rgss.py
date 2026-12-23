"""Data-only Ruby Marshal 4.8 codec and XP / VX Ace map adapter."""

import re
import struct

from .store import check, child


class Node:
    def __init__(self, tag, **fields):
        self.tag = tag
        self.iv = None
        vars(self).update(fields)


class Items(list):
    iv = None


def string(s, utf8=True):
    node = Node('"', raw=s.encode() if isinstance(s, str) else s)
    if utf8:
        node.iv = {"E": True}
    return node


def unpack(data):
    pos = 0
    refs = []
    syms = []
    budget = 3500000

    def take(n):
        nonlocal pos
        check(0 <= n <= len(data) - pos, "RGSS 数据截断。")
        pos += n
        return data[pos - n : pos]

    def number():
        k = int.from_bytes(take(1), "little", signed=True)
        if not k:
            return 0
        if abs(k) > 4:
            return k - 5 if k > 0 else k + 5
        return int.from_bytes(take(abs(k)), "little") - (1 << (-8 * k) if k < 0 else 0)

    def count():
        n = number()
        check(0 <= n <= min(len(data) - pos, 2000000), "RGSS 集合长度无效。")
        return n

    def ref(pool):
        i = number()
        check(0 <= i < len(pool), "RGSS 引用失效。")
        return pool[i]

    def sym(ch=None):
        ch = ch or take(1)
        if ch == b";":
            return ref(syms)
        check(ch == b":", "RGSS 符号无效。")
        s = take(number()).decode()
        syms.append(s)
        return s

    def fields(d):
        return {sym(): read(d + 1) for _ in range(count())}

    def read(d):
        nonlocal budget
        budget -= 1
        check(d < 140 and budget > 0, "RGSS 数据超限。")
        ch = take(1)
        t = chr(ch[0])
        if t in "0TF":
            return {"0": None, "T": True, "F": False}[t]
        if t == "i":
            return number()
        if t == "@":
            return ref(refs)
        if t in ":;":
            return Node(":", name=sym(ch))
        if t == "I":
            obj = read(d + 1)
            check(isinstance(obj, (Node, Items)), "RGSS 附加属性无效。")
            obj.iv = fields(d)
            return obj
        obj = Items() if t == "[" else Node(t)
        refs.append(obj)
        if t == "[":
            obj.extend(read(d + 1) for _ in range(count()))
        elif t in "{}":
            obj.pairs = {read(d + 1): read(d + 1) for _ in range(count())}
            if t == "}":
                obj.default = read(d + 1)
        elif t == "o":
            obj.name = sym()
            obj.fields = fields(d)
        elif t in 'u"f':
            if t == "u":
                obj.name = sym()
            obj.raw = take(number())
        elif t == "l":
            obj.sign = take(1)
            obj.raw = take(2 * number())
        else:
            raise ValueError("未知 RGSS 数据类型 " + t)
        return obj

    check(take(2) == b"\x04\x08", "未知的 Marshal 版本。")
    result = read(0)
    check(pos == len(data), "RGSS 存在尾部数据。")
    return result


def pack(root):
    buf = bytearray(b"\x04\x08")
    refs = {}
    syms = {}

    def number(n):
        if -123 <= n <= 122:
            buf.append((n + (5 if n > 0 else -5 if n < 0 else 0)) % 256)
            return
        k = max(1, ((n if n > 0 else ~n).bit_length() + 7) // 8)
        check(k <= 4, "整数过大。")
        buf.append(k if n > 0 else 256 - k)
        buf.extend((n % (1 << (k * 8))).to_bytes(k, "little"))

    def sym(k):
        if k in syms:
            buf.extend(b";")
            number(syms[k])
            return
        syms[k] = len(syms)
        buf.extend(b":")
        b = k.encode()
        number(len(b))
        buf.extend(b)

    def fields(m):
        number(len(m))
        for k, v in m.items():
            sym(k)
            write(v)

    def write(v):
        if v is None:
            buf.extend(b"0")
            return
        if type(v) is bool:
            buf.extend(b"T" if v else b"F")
            return
        if type(v) is int:
            buf.extend(b"i")
            number(v)
            return
        if isinstance(v, Node) and v.tag == ":":
            sym(v.name)
            return
        if id(v) in refs:
            buf.extend(b"@")
            number(refs[id(v)])
            return
        refs[id(v)] = len(refs)
        iv = getattr(v, "iv", None)
        if iv is not None:
            buf.extend(b"I")
        tag = "[" if isinstance(v, list) else v.tag
        buf.extend(tag.encode())
        if tag == "[":
            number(len(v))
            for item in v:
                write(item)
        elif tag in "{}":
            number(len(v.pairs))
            for k, val in v.pairs.items():
                write(k)
                write(val)
            if tag == "}":
                write(v.default)
        elif tag == "o":
            sym(v.name)
            fields(v.fields)
        elif tag in 'uf"l':
            if tag == "u":
                sym(v.name)
            if tag == "l":
                buf.extend(v.sign)
            number(len(v.raw) // (2 if tag == "l" else 1))
            buf.extend(v.raw)
        else:
            raise ValueError("不支持此 RGSS 类型。")
        if iv is not None:
            fields(iv)

    write(root)
    return bytes(buf)


def table(t):
    check(t.name == "Table" and len(t.raw) >= 20, "缺少 RGSS Table。")
    _, x, y, z, n = struct.unpack_from("<5I", t.raw)
    check(
        x * y * z == n and n <= 4000000 and len(t.raw) == 20 + n * 2,
        "RGSS Table 长度错误。",
    )
    return (x, y, z), list(struct.unpack_from("<" + str(n) + "H", t.raw, 20))


def extract(v, depth=0):
    if depth > 14:
        return None
    if isinstance(v, list):
        return [extract(x, depth + 1) for x in v]
    if not isinstance(v, Node):
        return v
    if v.tag == '"':
        return v.raw.decode("utf8", "replace")
    if v.tag == "o":
        return {
            re.sub("_(.)", lambda m: m[1].upper(), k.lstrip("@")): extract(x, depth + 1)
            for k, x in v.fields.items()
        }
    return None


def event(raw, xp):
    e = extract(raw)
    for pg in e["pages"]:
        pg["conditions"] = pg.pop("condition")
        pg["image"] = pg.pop("graphic")
        if xp:
            pg["priorityType"] = (
                2 if pg.get("alwaysOnTop") else int(bool(pg["image"]["characterName"]))
            )
            lines = []
            for c in pg["list"]:
                if c["code"] == 101:
                    lines.append(
                        dict(code=101, parameters=["", 0, 0, 2], indent=c["indent"])
                    )
                    c["code"] = 401
                lines.append(c)
            pg["list"] = lines
    return e


def load(p):
    def data(k):
        return unpack(p.read("Data/" + k + p.suffix))

    xp = p.version == "XP"
    p.system = extract(data("System"))
    if not p.system.get("gameTitle"):
        title = re.search(
            r"(?im)^Title=(.*)$", p.read("Game.ini").decode("utf8", "replace")
        )
        if title:
            p.system["gameTitle"] = title[1].strip()
    for mid, r in data("MapInfos").pairs.items():
        check(0 < mid <= 999, "地图编号越界。")
        p.infos.extend([None] * max(0, mid + 1 - len(p.infos)))
        p.infos[mid] = dict(id=mid, **extract(r))
    p.tiles = []
    for t in data("Tilesets"):
        if not t:
            p.tiles.append(None)
            continue
        flags = table(t.fields["@passages" if xp else "@flags"])[1]
        if xp:
            flags = [
                (v & 207) | (16 if n else 0)
                for v, n in zip(flags, table(t.fields["@priorities"])[1])
            ]
        p.tiles.append(dict(name=extract(t.fields["@name"]), flags=flags))
    p.common = extract(data("CommonEvents"))
    for name in (
        "Actors",
        "Classes",
        "Items",
        "Weapons",
        "Armors",
        "Skills",
        "Enemies",
        "Troops",
        "States",
        "Animations",
    ):
        if child(p.root, "Data/" + name + p.suffix).exists():
            p.db[name] = extract(data(name))
    for f in sorted(child(p.root, "Data").glob("Map[0-9][0-9][0-9]" + p.suffix)):
        mid = int(f.stem[3:])
        r = data(f.stem).fields
        (w, h, z), cells = table(r["@data"])
        n = w * h
        check(
            w == r["@width"] and h == r["@height"] and z == (3 if xp else 4),
            "地图尺寸不匹配。",
        )
        layers = cells[: 3 * n] + [0] * (3 * n)
        for i, v in enumerate(cells[3 * n :]):
            layers[4 * n + i] = v & 15
            layers[5 * n + i] = v >> 8
        events = [None]
        for i, raw in r["@events"].pairs.items():
            check(0 < i <= 999 and raw.fields["@id"] == i, "事件索引不匹配。")
            events.extend([None] * max(0, i + 1 - len(events)))
            events[i] = event(raw, xp)
        p.maps[mid] = dict(
            width=w,
            height=h,
            tilesetId=r["@tileset_id"],
            scrollType=r.get("@scroll_type", 0),
            displayName=extract(r.get("@display_name")),
            data=layers,
            events=events,
        )


def new_event(e, xp):
    def val(x):
        if isinstance(x, str):
            return string(x, not xp)
        if isinstance(x, list):
            return [val(v) for v in x]
        return x

    def obj(klass, **fields):
        return Node(
            "o",
            name="RPG::" + klass,
            fields={
                "@" + re.sub("[A-Z]", lambda m: "_" + m[0].lower(), k): val(v)
                for k, v in fields.items()
            },
        )

    pages = []
    for pg in e["pages"]:
        cs = []
        skip = False
        for j, c in enumerate(pg["list"]):
            if skip:
                skip = False
                continue
            params = c["parameters"]
            if xp and c["code"] == 101:
                params = pg["list"][j + 1]["parameters"]
                skip = True
            if c["code"] == 102:
                params = [params[0], 0]
            cs.append(
                obj(
                    "EventCommand",
                    code=c["code"],
                    indent=c["indent"],
                    parameters=params,
                )
            )
        cond = {
            k: v
            for k, v in pg["conditions"].items()
            if not xp or not k.startswith(("actor", "item"))
        }
        graphic = dict(pg["image"])
        if xp:
            graphic.pop("characterIndex", None)
            graphic.update(characterHue=0, opacity=255, blendType=0, pattern=0)
        pages.append(
            obj(
                "Event::Page",
                condition=obj("Event::Page::Condition", **cond),
                graphic=obj("Event::Page::Graphic", **graphic),
                trigger=pg["trigger"],
                through=pg["through"],
                moveType=0,
                moveSpeed=3,
                moveFrequency=3,
                walkAnime=True,
                stepAnime=False,
                directionFix=False,
                moveRoute=obj(
                    "MoveRoute",
                    repeat=True,
                    skippable=False,
                    list=[obj("MoveCommand", code=0, parameters=[])],
                    **({} if xp else {"wait": False}),
                ),
                list=cs,
                **(
                    {"alwaysOnTop": pg["priorityType"] == 2}
                    if xp
                    else {"priorityType": pg["priorityType"]}
                ),
            )
        )
    return obj("Event", name=e["name"], id=e["id"], x=e["x"], y=e["y"], pages=pages)


def encode(p, mid):
    xp = p.version == "XP"
    m = p.map(mid)
    raw = unpack(p.original(p.rel(mid)))
    t = raw.fields["@data"]
    _, cells = table(t)
    n = m["width"] * m["height"]
    cells[: 3 * n] = m["data"][: 3 * n]
    if not xp:
        for i in range(n):
            cells[3 * n + i] = (
                (cells[3 * n + i] & 240)
                | m["data"][4 * n + i]
                | m["data"][5 * n + i] << 8
            )
    t.raw = t.raw[:20] + struct.pack("<" + str(len(cells)) + "H", *cells)
    events = raw.fields["@events"].pairs
    for e in filter(None, m["events"]):
        row = events.get(e["id"])
        if not row:
            events[e["id"]] = new_event(e, xp)
            continue
        old = event(row, xp)
        if old == e:
            continue
        for orig, b, pg in zip(
            old["pages"], e["pages"], row.fields["@pages"], strict=True
        ):
            for k, rk in (
                ("trigger", "@trigger"),
                ("through", "@through"),
                ("priorityType", "@priority_type"),
            ):
                if b[k] != orig[k]:
                    if xp and k == "priorityType":
                        pg.fields["@always_on_top"] = b[k] == 2
                    else:
                        pg.fields[rk] = b[k]
            check(len(orig["list"]) == len(b["list"]), "RGSS 仅支持逐行修订。")
            i = 0
            for cmd in pg.fields["@list"]:
                if xp and cmd.fields["@code"] == 101:
                    i += 1
                if b["list"][i] != orig["list"][i]:
                    params = b["list"][i]["parameters"]
                    if b["list"][i]["code"] == 401:
                        cmd.fields["@parameters"][0] = string(params[0], not xp)
                    elif b["list"][i]["code"] == 201:
                        cmd.fields["@parameters"][1:4] = params[1:4]
                    else:
                        raise ValueError("未知 RGSS 编辑。")
                i += 1
    result = pack(raw)
    check(len(unpack(result).fields["@events"].pairs) == len(events), "RGSS 回读失败。")
    return result
