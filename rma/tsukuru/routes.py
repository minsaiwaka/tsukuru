"""Walkable faces, transfers, detours and observable level composition."""

from collections import Counter, deque

from .design import DIRS, layer_review
from .events import execute, state_for
from .project import active, at
from .store import check

DIR = {k: v for k, v in zip((2, 4, 6, 8), DIRS)}


class Grid:
    def __init__(self, p, mid, state=None):
        m = p.design(mid, state)
        self.m = m
        self.mid = mid
        self.w = m["width"]
        self.h = m["height"]
        self.size = self.w * self.h
        self.mask, self.busy = layer_review(m, {"_grid": True})
        self.transfers = {}
        self.hazards = set()
        for e in m["events"]:
            if not e["active"]:
                continue
            pg = e["pages"][e["active"] - 1]
            cmds = [c for c in pg["list"] if c["code"] not in (0, 108, 408)]
            if pg["trigger"] in (1, 2) and pg.get("priorityType") != 1:
                pos = (e["x"], e["y"])
                if any(c["code"] == 201 for c in cmds):
                    self.hazards.add(pos)
                    if len(cmds) == 1 and not cmds[0]["parameters"][0]:
                        self.transfers[pos] = tuple(cmds[0]["parameters"][1:4])

    def index(self, xy):
        return xy[1] * self.w + xy[0]

    def inside(self, xy):
        return 0 <= xy[0] < self.w and 0 <= xy[1] < self.h

    def stack(self, xy):
        check(self.inside(xy), "坐标越界。")
        return [
            self.m["data"][self.index(xy) + z * self.size]
            for z in range(3 if self.m["version"] in ("XP", "VXAce") else 4)
        ]

    def counter(self, xy):
        return self.inside(xy) and any(
            (at(self.m["flags"], i, 0) & 128) for i in self.stack(xy)
        )

    def step(self, xy, d):
        dx, dy, _, _ = DIR[d]
        x = xy[0] + dx
        y = xy[1] + dy
        if self.m.get("scrollType", 0) & 2:
            x %= self.w
        if self.m.get("scrollType", 0) & 1:
            y %= self.h
        return x, y

    def exits(self, xy):
        i = self.index(xy)
        a = self.mask[i]
        if a is None:
            return
        for d in (8, 4, 6, 2):
            _, _, out, back = DIR[d]
            q = self.step(xy, d)
            if not self.inside(q) or a & out:
                continue
            j = self.index(q)
            if (
                j not in self.busy
                and self.mask[j] is not None
                and not self.mask[j] & back
            ):
                yield d, q

    def approaches(self, event, page):
        target = event["x"], event["y"]
        if page["trigger"] in (3, 4):
            return {}
        if page.get("priorityType", 1) != 1:
            return {target: (2, "here" if page["trigger"] == 0 else "touch")}
        targets = {}
        for d in DIR:
            near = self.step(target, 10 - d)
            if self.inside(near):
                targets[near] = (d, "front" if page["trigger"] == 0 else "bump")
                if page["trigger"] == 0 and self.counter(near):
                    targets[self.step(near, 10 - d)] = (d, "counter")
        return targets


def route(p, origin, mid, targets, state=None, avoid=()):
    start = tuple(origin)
    grids = {}

    def grid(k):
        if k not in grids:
            grids[k] = Grid(p, k, state)
        return grids[k]

    check(grid(start[0]).inside(start[1:]), "起点越界。")
    queue = deque([start])
    prev = {start: None}
    banned = set(avoid)
    while queue and len(prev) <= 200000:
        here = queue.popleft()
        k = here[0]
        xy = here[1:]
        g = grid(k)
        if k == mid and xy in targets:
            d, action = targets[xy]
            steps = []
            while prev[here]:
                parent, move, dst = prev[here]
                steps.append((parent, move, dst, here))
                here = parent
            legs = []
            for src, move, dst, arrival in reversed(steps):
                if (
                    not legs
                    or legs[-1]["mapId"] != src[0]
                    or tuple(legs[-1]["to"]) != src[1:]
                ):
                    legs.append({"mapId": src[0], "from": list(src[1:]), "moves": []})
                leg = legs[-1]
                leg["moves"].append(move)
                leg["to"] = list(dst)
                if arrival != (src[0], *dst):
                    leg["transfer"] = list(arrival)
            return dict(
                complete=True,
                legs=legs,
                at=dict(mapId=mid, x=xy[0], y=xy[1], d=d),
                action=action,
                distance=len(steps),
                points=[list(start)] + [list(t[3]) for t in reversed(steps)],
            )
        for direction, q in g.exits(xy):
            dest = (k, *q)
            if dest in banned:
                continue
            if q in g.hazards and not (k == mid and q in targets):
                dest = g.transfers.get(q)
                if not dest or dest[0] not in p.maps:
                    continue
                other = grid(dest[0])
                if (
                    not other.inside(dest[1:])
                    or other.index(dest[1:]) in other.busy
                    or other.mask[other.index(dest[1:])] in (15, None)
                ):
                    continue
            if dest not in prev:
                prev[dest] = (here, direction, q)
                queue.append(dest)
    return dict(
        complete=False, stop="搜索预算耗尽" if queue else "找不到可达站位", points=[]
    )


def locate(v):
    return [v[k] for k in ("mapId", "x", "y")]


def trace(p, args, walk=True):
    s = state_for(p, args)
    pos = locate(args["from"]) if args.get("from") else p.start
    start = s["gold"]
    rows = []

    def result(stop=""):
        return dict(
            steps=rows,
            complete=not stop,
            stop=stop,
            at=rows[-1].get("route", {}).get("at") if rows else None,
            risks=[stop] if stop else [],
            state=s,
            goldDelta=s["gold"] - start,
            scope="static" if walk else "commands",
        )

    for step in args["steps"]:
        mid, eid = step["mapId"], step["eventId"]
        event = p.event(mid, eid)
        page = active(event, s, mid)
        if not page:
            return result("没有生效的事件页。")
        row = dict(mapId=mid, eventId=eid, page=page)
        rows.append(row)
        if walk:
            g = Grid(p, mid, s)
            r = route(p, pos, mid, g.approaches(event, event["pages"][page - 1]), s)
            if not r["complete"]:
                return result(r["stop"])
            row.update(action=r["action"], route=r)
            pos = locate(r["at"])
        branches = execute(p, mid, eid, s, step.get("choice"), step.get("outcome"))
        if len(branches) != 1:
            return result("需要指定选项或战斗结果。")
        end = branches[0]
        row.update(lines=end["lines"], path=end["path"], rewards=end["rewards"])
        if end["stop"]:
            return result(end["stop"])
        s = end["state"]
        pos = end.get("landing") or pos
    return result()


def inspect(p, name, a):
    mid = a.get("mapId", p.focus)
    state = state_for(p, a)
    if name == "journey":
        src = locate(a["from"])
        dest = locate(a["to"])
        r = route(p, src, dest[0], {tuple(dest[1:]): (2, "walk")}, state)
        if a.get("roundTrip") and r["complete"]:
            r["return"] = route(p, dest, src[0], {tuple(src[1:]): (2, "walk")}, state)
            r["complete"] = r["return"]["complete"]
        return r
    if name in ("trace_quest", "simulate_events"):
        return trace(p, a, name == "trace_quest")
    g = Grid(p, mid, state)
    if name == "map_grid":
        return dict(
            width=g.w,
            height=g.h,
            rows=[
                "".join(
                    "?"
                    if g.mask[y * g.w + x] is None
                    else "#"
                    if g.mask[y * g.w + x] == 15 or y * g.w + x in g.busy
                    else "."
                    for x in range(g.w)
                )
                for y in range(g.h)
            ],
        )
    if name == "pathfind":
        return route(
            p, [mid, a["x"], a["y"]], mid, {(a["toX"], a["toY"]): (2, "walk")}, state
        )
    if name in ("inspect_cell", "event_contact"):
        xy = a["x"], a["y"]
        stack = g.stack(xy)
        i = g.index(xy)
        if name == "event_contact":
            e = p.event(mid, a["eventId"])
            pg = active(e, state, mid)
            target = g.approaches(e, e["pages"][pg - 1]).get(xy) if pg else None
            return dict(
                active=pg,
                contact=bool(
                    target
                    and (target[0] == a["direction"] or target[1] in ("here", "touch"))
                ),
            )
        return dict(
            mapId=mid,
            x=xy[0],
            y=xy[1],
            layers=stack,
            flags=[at(g.m["flags"], v) for v in stack],
            shadow=g.m["data"][i + 4 * g.size],
            region=g.m["data"][i + 5 * g.size],
            counter=g.counter(xy),
            directions=[d for d, _ in g.exits(xy)],
            blocked=i in g.busy,
            events=[e["id"] for e in g.m["events"] if (e["x"], e["y"]) == xy],
        )
    if name == "route_trials":
        e = p.event(mid, a["eventId"])
        page = active(e, state, mid)
        check(page, "当前事件没有生效页。")
        targets = g.approaches(e, e["pages"][page - 1])
        origin = locate(a["from"]) if a.get("from") else p.start
        first = route(p, origin, mid, targets, state)
        routes = [first] if first["complete"] else []
        tested = []
        for blocked in first["points"][1:-1][:18]:
            if len(routes) >= 3:
                break
            alt = route(p, origin, mid, targets, state, [tuple(blocked)])
            tested.append(dict(blocked=blocked, success=alt["complete"]))
            if alt["complete"] and not any(
                alt["points"] == r["points"] for r in routes
            ):
                routes.append(alt)
        return dict(
            complete=bool(routes), routes=routes, detours=tested, scope="static"
        )
    return layout(g)


def layout(g):
    connected = []
    visited = set()
    regions = Counter()
    dead = 0
    thirds = [0] * 9
    density = 0
    for i, mask in enumerate(g.mask):
        x = i % g.w
        y = i // g.w
        if any(g.stack((x, y))[1:]):
            thirds[(3 * y // g.h) * 3 + 3 * x // g.w] += 1
            density += 1
        if mask is None or mask == 15 or i in g.busy or i in visited:
            continue
        queue = deque([(x, y)])
        visited.add(i)
        count = 0
        zones = set()
        while queue:
            pt = queue.popleft()
            count += 1
            num = g.index(pt)
            region = g.m["data"][num + 5 * g.size]
            zones.add(region)
            edges = list(g.exits(pt))
            dead += int(len(edges) == 1)
            for _, n in edges:
                j = g.index(n)
                if j not in visited:
                    visited.add(j)
                    queue.append(n)
        regions.update(zones)
        connected.append(dict(cells=count, regions=sorted(zones)))
    return dict(
        mapId=g.mid,
        components=len(connected),
        areas=sorted(connected, key=lambda r: -r["cells"])[:30],
        fragmentedRegions={i: n for i, n in regions.items() if i and n > 1},
        deadEnds=dead,
        upperTileDensity=round(density / g.size, 3),
        upperTilesByThird=thirds,
        scope="static geometry",
    )
