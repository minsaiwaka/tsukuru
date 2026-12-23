"""Deterministic design checks on normalized snapshots. No project scripts run here."""

from collections import Counter, defaultdict, deque
from math import ceil, isfinite


def require(test, error):
    if not test:
        raise ValueError(error)


def integer(v, low=0, high=99999999):
    return type(v) is int and low <= v <= high


def requirements(page):
    c = page.get("conditions") or {}
    required = set()
    for key in ("switch1", "switch2", "item", "actor", "selfSwitch"):
        if c.get(key + "Valid"):
            required.add(
                (key.rstrip("12"), c.get(key + ("Ch" if key == "selfSwitch" else "Id")))
            )
    variables = {c["variableId"]: c["variableValue"]} if c.get("variableValid") else {}
    return required, variables


def covers(later, earlier):
    """Every state enabling the earlier page also enables the later one."""
    flags, variables = requirements(later)
    old, thresholds = requirements(earlier)
    return flags <= old and all(
        k in thresholds and thresholds[k] >= v for k, v in variables.items()
    )


def event_review(m, args):
    rows = []
    active = defaultdict(list)
    targets = Counter()
    triggers = Counter()
    for event in m["events"]:
        eid = event["id"]
        loc = {"eventId": eid, "name": event["name"], "x": event["x"], "y": event["y"]}
        pages = event["pages"]
        selected = event["active"]
        if selected:
            page = pages[selected - 1]
            triggers[page["trigger"]] += 1
            if page.get("priorityType") == 1 and not page.get("through"):
                active[(event["x"], event["y"])].append(eid)
        for i, page in enumerate(pages):
            at = dict(loc, page=i + 1)
            for j in range(len(pages) - 1, i, -1):
                if covers(pages[j], page):
                    rows.append(dict(at, code="shadowed_page", byPage=j + 1))
                    break
            if (
                page["trigger"] == 3
                and page.get("length", 0) > 1
                and not page.get("canExit")
            ):
                rows.append(dict(at, code="autorun_loop", active=selected == i + 1))
            if (
                page["trigger"] == 4
                and page.get("length", 0) > 1
                and not page.get("canWait")
            ):
                rows.append(dict(at, code="parallel_no_wait"))
            for link in page.get("transfers", []):
                target = link["mapId"]
                targets[target] += 1
                shape = m["sizes"].get(str(target))
                if not shape or not (
                    integer(link["x"], 0, shape[0] - 1)
                    and integer(link["y"], 0, shape[1] - 1)
                ):
                    rows.append(
                        dict(
                            at, code="invalid_transfer", target=link, line=link["line"]
                        )
                    )
    for (x, y), ids in active.items():
        if len(ids) > 1:
            rows.append({"code": "event_overlap", "x": x, "y": y, "events": ids})
    return report(
        m,
        args,
        rows,
        events=len(m["events"]),
        pages=sum(len(e["pages"]) for e in m["events"]),
        activeTriggers=dict(triggers),
        transfers=dict(targets),
    )


def report(m, args, rows, **fields):
    start = args.get("offset", 0)
    require(integer(start), "无效的起始位置。")
    if args.get("_internal") is True:
        return rows
    return dict(
        mapId=m["mapId"],
        **fields,
        count=len(rows),
        issues=rows[start : start + 40],
        next=start + 40 if start + 40 < len(rows) else None,
        summary=f"Map #{m['mapId']} · {len(rows)} 项待核查",
    )


DIRS = ((0, 1, 1, 8), (-1, 0, 2, 4), (1, 0, 4, 2), (0, -1, 8, 1))


def layer_review(m, args):
    w, h = m["width"], m["height"]
    size = w * h
    data = m["data"]
    version = m["version"]
    flags = m.get("flags") or []
    depth = 3 if version in ("XP", "VXAce") else 4
    require(len(data) >= depth * size, "地图图层数据不完整。")
    layers = [Counter() for _ in range(depth)]
    overrides = defaultdict(list)
    occupied = set()
    for event in m["events"]:
        if not event["active"]:
            continue
        page = event["pages"][event["active"] - 1]
        if page.get("through"):
            continue
        key = event["y"] * w + event["x"]
        if page.get("priorityType") == 1:
            occupied.add(key)
        elif page.get("priorityType") == 0 and page.get("tileId"):
            overrides[key].append(page["tileId"])
    masks = []
    rows = []
    regions = Counter()
    bad = Counter()
    for i in range(size):
        x, y = i % w, i // w
        stack = []
        for layer in range(depth):
            tile = data[layer * size + i]
            layers[layer][tile] += 1
            if not integer(tile, 0, len(flags) - 1) or not integer(
                flags[tile], 0, 0xFFFF
            ):
                bad[(layer, tile)] += 1
                if bad[(layer, tile)] == 1:
                    rows.append(
                        {
                            "code": "unknown_tile",
                            "layer": layer,
                            "x": x,
                            "y": y,
                            "tile": tile,
                        }
                    )
            stack.append(tile)
        mask = 0 if version == "XP" else 15
        for tile in [*overrides.get(i, ()), *reversed(stack)]:
            if not integer(tile, 0, len(flags) - 1) or not integer(
                flags[tile], 0, 0xFFFF
            ):
                mask = None
                break
            flag = flags[tile]
            if version == "XP":
                mask |= flag & 15
                if not flag & 16 or mask == 15:
                    break
            elif not flag & 16:
                mask = flag & 15
                break
        masks.append(mask)
        if version != "XP" and len(data) >= 6 * size:
            shadow, region = data[4 * size + i], data[5 * size + i]
            if not integer(shadow, 0, 15):
                rows.append(
                    {"code": "shadow_range", "layer": 4, "x": x, "y": y, "tile": shadow}
                )
            if not integer(region, 0, 255):
                rows.append(
                    {"code": "region_range", "layer": 5, "x": x, "y": y, "tile": region}
                )
            elif region:
                regions[region] += 1
    for row in rows:
        if row["code"] == "unknown_tile":
            row["cells"] = bad[(row["layer"], row["tile"])]
    if args.get("_grid") is True:
        return masks, occupied
    spawn = m["start"]
    origin = args.get("from")
    if origin is None and spawn[0] == m["mapId"]:
        origin = {"x": spawn[1], "y": spawn[2]}
    reachable = None
    if origin is not None:
        require(
            isinstance(origin, dict)
            and integer(origin.get("x"), 0, w - 1)
            and integer(origin.get("y"), 0, h - 1),
            "起点超出地图。",
        )
        pos = origin["x"] + origin["y"] * w
        seen = {pos}
        queue = deque([pos])
        scroll = m.get("scrollType", 0)
        if pos in occupied or masks[pos] in (15, None):
            rows.append(dict(code="blocked_origin", **origin))
        while queue:
            i = queue.popleft()
            if masks[i] is None:
                continue
            for dx, dy, out, back in DIRS:
                x, y = i % w + dx, i // w + dy
                if scroll & 2:
                    x %= w
                if scroll & 1:
                    y %= h
                dest = y * w + x
                if not (0 <= x < w and 0 <= y < h) or dest in seen or dest in occupied:
                    continue
                if (
                    not masks[i] & out
                    and masks[dest] is not None
                    and not masks[dest] & back
                ):
                    seen.add(dest)
                    queue.append(dest)
        reachable = len(seen)
        for e in m["events"]:
            if not e["active"]:
                continue
            page = e["pages"][e["active"] - 1]
            if (
                page["trigger"] == 1
                and page["priorityType"] == 0
                and e["y"] * w + e["x"] not in seen
            ):
                rows.append(
                    {
                        "code": "unreachable_touch",
                        "x": e["x"],
                        "y": e["y"],
                        "eventId": e["id"],
                        "page": e["active"],
                    }
                )
    return report(
        m,
        args,
        rows,
        width=w,
        height=h,
        layers=[
            {"layer": i, "filled": size - c[0], "distinct": len(c) - int(0 in c)}
            for i, c in enumerate(layers)
        ],
        regions=dict(regions),
        blocked=masks.count(15),
        unknown=masks.count(None),
        reachable=reachable,
        origin=origin,
        scope="static_walk_no_transfers_or_dynamic_events",
    )


PARAMS = ("mhp", "mmp", "atk", "def", "mat", "mdf", "agi", "luk")


def balance(db, args):
    """Sensitivity model with explicit assumptions, independent of scripted damage."""
    classes = [c for c in db["classes"] if c and c.get("params")]
    require(classes, "当前工程没有可读取的职业成长曲线。")
    levels = args.get("levels", [1, 5, 10, 20, 30, 50, 75, 99])
    require(
        isinstance(levels, list)
        and 1 <= len(levels) <= 30
        and all(integer(n, 1, 99) for n in levels),
        "等级应在 1–99 之间。",
    )
    levels = sorted(set(levels))
    selected = args.get("classId")
    if selected is not None:
        classes = [c for c in classes if c["id"] == selected]
        require(classes, "找不到指定职业。")
    enemy = None
    if "enemyId" in args:
        enemy = next(
            (e for e in db["enemies"] if e and e.get("id") == args["enemyId"]), None
        )
        require(enemy and len(enemy.get("params", [])) >= 4, "找不到指定敌人。")
    price = args.get("price")
    require(price is None or integer(price, 1), "目标价格必须为正整数。")
    require(price is None or enemy, "估算购买次数需要选择敌人。")
    factor = args.get("attackFactor", 4)
    guard = args.get("defenseFactor", 2)
    require(
        all(
            isinstance(v, (float, int))
            and not isinstance(v, bool)
            and isfinite(v)
            and 0 <= v <= 100
            for v in [factor, guard]
        ),
        "伤害系数超出范围。",
    )

    def hits(hp, atk, defense):
        damage = max(0, int(atk * factor - defense * guard))
        return {"damage": damage, "hits": ceil(hp / damage) if damage else None}

    rows = []
    drops = []
    start = args.get("offset", 0)
    require(integer(start), "无效的起始位置。")
    for c in classes[start : start + 12]:
        curves = c["params"]
        require(len(curves) == 8, "职业参数不完整。")
        times = []
        for level in levels:
            stats = [curve[level] if len(curve) > level else None for curve in curves]
            require(all(integer(i) for i in stats), "等级曲线缺值或超出范围。")
            item = {"level": level, "stats": dict(zip(PARAMS, stats))}
            if enemy:
                foe = enemy["params"]
                item["outgoing"] = hits(foe[0], stats[2], foe[3])
                item["incoming"] = hits(stats[0], foe[2], stats[3])
            times.append(item)
        for k, curve in enumerate(curves):
            for level in range(levels[0] + 1, levels[-1] + 1):
                if (
                    integer(curve[level])
                    and integer(curve[level - 1])
                    and curve[level] < curve[level - 1]
                ):
                    drops.append(
                        {
                            "classId": c["id"],
                            "param": PARAMS[k],
                            "level": level,
                            "before": curve[level - 1],
                            "after": curve[level],
                        }
                    )
        rows.append(
            {
                "classId": c["id"],
                "name": c["name"],
                "levels": times,
                "actors": [
                    a["id"] for a in db["actors"] if a and a.get("classId") == c["id"]
                ],
            }
        )
    model = None
    if enemy:
        reward = enemy.get("gold", 0)
        model = {
            "enemy": enemy["name"],
            "enemyId": enemy["id"],
            "attackFactor": factor,
            "defenseFactor": guard,
            "exp": enemy.get("exp"),
            "gold": reward,
            "price": price,
            "battlesToBuy": ceil(price / reward) if reward and price else None,
            "scope": "max(0, floor(atk × attackFactor − def × defenseFactor)), base stats only; no equipment, traits, scripts, skills, variance or critical hits",
        }
    return {
        "classes": rows,
        "model": model,
        "declines": drops[:40],
        "declineCount": len(drops),
        "next": start + 12 if start + 12 < len(classes) else None,
        "summary": f"{len(rows)} 个职业 · {len(drops)} 处成长回落",
    }


FINDING_LABELS = {
    "shadowed_page": (
        "后页覆盖",
        "Shadowed page",
        "後のページが優先",
        "뒤 페이지 우선",
    ),
    "autorun_loop": (
        "自动执行可能循环",
        "Possible autorun loop",
        "自動実行のループ候補",
        "자동 실행 반복 가능",
    ),
    "parallel_no_wait": (
        "并行页未发现等待",
        "No wait in parallel page",
        "並列処理にウェイトなし",
        "병렬 처리 대기 없음",
    ),
    "invalid_transfer": (
        "传送目标无效",
        "Invalid transfer",
        "無効な移動先",
        "이동 대상 오류",
    ),
    "event_overlap": (
        "同格阻挡事件",
        "Overlapping blockers",
        "通行不可イベント重複",
        "차단 이벤트 중복",
    ),
    "unknown_tile": (
        "图块标记缺失",
        "Missing tile flags",
        "タイル設定なし",
        "타일 설정 누락",
    ),
    "shadow_range": (
        "阴影值越界",
        "Invalid shadow",
        "影の値が範囲外",
        "그림자 범위 초과",
    ),
    "region_range": (
        "区域值越界",
        "Invalid region",
        "リージョン範囲外",
        "영역 범위 초과",
    ),
    "blocked_origin": (
        "起点受阻",
        "Blocked origin",
        "開始地点が通行不可",
        "시작 지점 차단",
    ),
    "unreachable_touch": (
        "初始状态无法步行到达",
        "Unreachable on foot at start",
        "初期状態で徒歩到達不可",
        "초기 도보 접근 불가",
    ),
}


def finding_text(row, language):
    column = {"zh-CN": 0, "ja": 2, "ko": 3}.get(language, 1)
    label = FINDING_LABELS[row["code"]][column]
    fields = [f"M{row['mapId']}"]
    if row.get("eventId"):
        fields.append(f"E{row['eventId']}")
    if row.get("events"):
        fields.extend(f"E{i}" for i in row["events"])
    if row.get("page"):
        page = f"P{row['page']}"
        if row.get("byPage"):
            page += f" → P{row['byPage']}"
        fields.append(page)
    if "layer" in row:
        fields.append(f"L{row['layer']}")
    fields.append(f"({row['x']}, {row['y']})")
    return " · ".join([label, *fields])


def regressions(before, after):
    """Compare findings on changed maps, independent of display pagination."""

    def findings(m):
        if not m:
            return {}
        opts = {"_internal": True}
        rows = event_review(m, opts) + layer_review(m, opts)
        return {
            (
                r["code"],
                r.get("eventId"),
                r.get("page"),
                r.get("x"),
                r.get("y"),
                r.get("layer"),
                r.get("tile"),
                r.get("line"),
                r.get("byPage"),
                tuple(r.get("events", [])),
                tuple(sorted(r.get("target", {}).items())),
            ): r
            for r in rows
            if r["code"] != "parallel_no_wait"
        }

    old = findings(before)
    return [
        {"mapId": after["mapId"], **item}
        for k, item in findings(after).items()
        if k not in old
    ]
