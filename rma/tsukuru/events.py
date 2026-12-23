"""Bounded exploration of RPG Maker event interpreter states. No script execution."""

from __future__ import annotations

from collections import deque
from copy import deepcopy

from .project import active, at
from .store import check, dump


class Unknown(ValueError):
    pass


def key(mid, eid, ch):
    return f"{mid}/{eid}/{ch}"


def state_for(p, opts):
    s = {**p.state(), **deepcopy(opts.get("state", {}))}
    for k in ("switches", "variables", "items", "actors", "selfSwitches", "gold"):
        if k in opts:
            s[k] = deepcopy(opts[k])
    if isinstance(s["variables"], list):
        s["variables"] = {str(x["id"]): x["value"] for x in s["variables"]}
    for k in ("switches", "items", "actors", "selfSwitches"):
        s[k] = sorted(set(s[k]))
    s.setdefault("counts", {str(i): 1 for i in s["items"]})
    return s


def flag(s, k, v, on):
    if on and v not in s[k]:
        s[k].append(v)
        s[k].sort()
    if not on and v in s[k]:
        s[k].remove(v)


def condition(x, s, mid, eid):
    k = x[0]
    v = s["variables"]
    if k == 0:
        return (x[1] in s["switches"]) == (x[2] == 0)
    if k == 1:
        a = v.get(str(x[1]), 0)
        b = v.get(str(x[3]), 0) if x[2] else x[3]
        return (a == b, a >= b, a <= b, a > b, a < b, a != b)[x[4]]
    if k == 2:
        return (key(mid, eid, x[1]) in s["selfSwitches"]) == (x[2] == 0)
    if k == 4 and x[2] == 0:
        return x[1] in s["actors"]
    if k == 7:
        return (s["gold"] >= x[1], s["gold"] <= x[1], s["gold"] < x[1])[x[2]]
    if k == 8:
        return x[1] in s["items"]
    raise Unknown(f"条件 {k} 需要引擎状态")


def execute(p, mid, eid, state, choice=None, outcome=None, limit=96):
    e = p.event(mid, eid)
    page = active(e, state, mid)
    if not page:
        return [
            dict(state=state, page=0, stop="无生效页", lines=[], path=[], rewards=[])
        ]
    cmds = e["pages"][page - 1]["list"]
    # Each frame holds a command list, program counter and local choice table.
    q = deque([(deepcopy(state), [(cmds, 0, {})], [], [], [], 0, set())])
    out = []
    budget = 10000
    while q and len(out) < limit:
        s, stack, lines, path, rewards, ticks, seen = q.popleft()
        stop = ""
        fork = False
        landing = None
        erased = False
        terminal = False
        try:
            while stack:
                cs, i, branch = stack[-1]
                if i >= len(cs):
                    stack.pop()
                    continue
                ticks += 1
                budget -= 1
                if ticks > 1024 or budget < 0 or len(stack) > 12:
                    raise Unknown("执行预算耗尽")
                pos = (tuple((id(c), j) for c, j, _ in stack), dump(s), dump(branch))
                if pos in seen:
                    raise Unknown("死锁 · 同一指令与状态重复")
                seen.add(pos)
                c = cs[i]
                code = c["code"]
                x = c.get("parameters", [])
                d = c.get("indent", 0)

                def jump(j):
                    stack[-1] = (cs, j, branch)

                def skip():
                    jump(
                        next(
                            (
                                j
                                for j in range(i + 1, len(cs))
                                if cs[j].get("indent", 0) <= d
                            ),
                            len(cs),
                        )
                    )

                jump(i + 1)
                if code in (401, 405):
                    lines.append(str(x[0]))
                elif code in (102, 301):
                    if code == 102:
                        choices = list(range(len(x[0])))
                        if len(x) > 1 and x[1] == -2:
                            choices.append(-2)
                        elif p.legacy and len(x) > 1 and x[1] == 5:
                            choices.append(-2)
                        selection = choice
                    else:
                        choices = (
                            ["win"]
                            + (["escape"] if len(x) > 2 and x[2] else [])
                            + (["lose"] if len(x) > 3 and x[3] else [])
                        )
                        selection = outcome
                    if selection is not None:
                        if selection not in choices:
                            raise Unknown("分支不存在")
                        choices = [selection]
                    if not choices:
                        raise Unknown("空分支")
                    if len(q) + len(choices) + len(out) > limit:
                        raise Unknown("分支预算耗尽")
                    for option in choices:
                        frames = [(a, b, dict(v)) for a, b, v in stack]
                        frames[-1][2][d] = option
                        q.append(
                            (
                                deepcopy(s),
                                frames,
                                lines[:],
                                path + [dict(line=i + 1, option=option)],
                                rewards[:],
                                ticks,
                                seen.copy(),
                            )
                        )
                    fork = True
                    break
                elif code in (402, 403, 601, 602, 603):
                    option = (
                        x[0]
                        if code == 402
                        else {403: -2, 601: "win", 602: "escape", 603: "lose"}[code]
                    )
                    if branch.get(d) != option:
                        skip()
                elif code == 111:
                    branch[d] = condition(x, s, mid, eid)
                    path.append(dict(line=i + 1, condition=branch[d]))
                    if not branch[d]:
                        skip()
                elif code == 411:
                    if branch.get(d):
                        skip()
                elif code in (404, 412, 604):
                    branch.pop(d, None)
                elif code == 113:
                    end = next(
                        (
                            j
                            for j in range(i + 1, len(cs))
                            if cs[j]["code"] == 413 and cs[j]["indent"] < d
                        ),
                        None,
                    )
                    if end is None:
                        raise Unknown("缺少循环终点")
                    jump(end + 1)
                elif code == 413:
                    begin = next(
                        (
                            j
                            for j in range(i - 1, -1, -1)
                            if cs[j]["code"] == 112 and cs[j]["indent"] == d
                        ),
                        None,
                    )
                    if begin is None:
                        raise Unknown("缺少循环起点")
                    jump(begin + 1)
                elif code == 115:
                    stack.pop()
                elif code == 117:
                    ce = at(p.common, x[0])
                    if not ce:
                        raise Unknown("公共事件不存在")
                    stack.append((ce["list"], 0, {}))
                elif code == 119:
                    dest = next(
                        (
                            j
                            for j, t in enumerate(cs)
                            if t["code"] == 118 and t["parameters"] == x
                        ),
                        None,
                    )
                    if dest is None:
                        raise Unknown("标签不存在")
                    jump(dest + 1)
                elif code in (121, 122):
                    if x[1] - x[0] > 3000:
                        raise Unknown("范围过大")
                    if code == 122:
                        if x[3] not in (0, 1):
                            raise Unknown("变量依赖随机数或脚本")
                        value = x[4] if not x[3] else s["variables"].get(str(x[4]), 0)
                    for j in range(x[0], x[1] + 1):
                        if code == 121:
                            flag(s, "switches", j, x[2] == 0)
                            continue
                        old = s["variables"].get(str(j), 0)
                        val = [
                            lambda: value,
                            lambda: old + value,
                            lambda: old - value,
                            lambda: old * value,
                            lambda: old // value,
                            lambda: (
                                old % (-abs(value) if old < 0 else abs(value))
                                if not p.legacy
                                else old % value
                            ),
                        ][x[2]]()
                        if abs(val) > 10**12:
                            raise Unknown("数值超出预算")
                        s["variables"][str(j)] = val
                elif code == 123:
                    flag(s, "selfSwitches", key(mid, eid, x[0]), x[1] == 0)
                elif code in (125, 126):
                    op, mode, amount = x[:3] if code == 125 else x[1:4]
                    n = (s["variables"].get(str(amount), 0) if mode else amount) * (
                        -1 if op else 1
                    )
                    if code == 125:
                        before = s["gold"]
                        s["gold"] = max(0, before + n)
                        if not p.legacy:
                            s["gold"] = min(s["gold"], 99999999)
                        n = s["gold"] - before
                    else:
                        k = str(x[0])
                        before = s["counts"].get(k, 0)
                        s["counts"][k] = max(0, before + n)
                        if not p.legacy:
                            s["counts"][k] = min(99, s["counts"][k])
                        n = s["counts"][k] - before
                        flag(s, "items", x[0], s["counts"][k] > 0)
                    if n > 0:
                        rewards.append(
                            dict(
                                kind="gold" if code == 125 else f"item:{x[0]}",
                                amount=n,
                                line=i + 1,
                            )
                        )
                elif code == 129:
                    flag(s, "actors", x[0], not x[1])
                elif code == 201:
                    landing = (
                        x[1:4]
                        if not x[0]
                        else [s["variables"].get(str(k), 0) for k in x[1:4]]
                    )
                    dest = p.maps.get(landing[0])
                    if not dest or not (
                        0 <= landing[1] < dest["width"]
                        and 0 <= landing[2] < dest["height"]
                    ):
                        raise Unknown("传送目标无效")
                elif code == 214:
                    erased = True
                elif code in (353, 354):
                    terminal = True
                    break
                elif code not in (
                    0,
                    101,
                    105,
                    108,
                    408,
                    112,
                    118,
                    212,
                    213,
                    221,
                    222,
                    223,
                    224,
                    225,
                    230,
                    231,
                    232,
                    233,
                    234,
                    235,
                    241,
                    242,
                    243,
                    244,
                    245,
                    246,
                    249,
                    250,
                    251,
                    314,
                ):
                    raise Unknown(f"指令 {code} 需实机验证")
        except (Unknown, ArithmeticError, IndexError, KeyError, TypeError) as exc:
            stop = str(exc) or "指令参数异常"
        if not fork:
            out.append(
                dict(
                    page=page,
                    state=s,
                    landing=landing,
                    stop=stop,
                    lines=lines[:40],
                    path=path,
                    rewards=rewards,
                    erased=erased,
                    terminal=terminal,
                )
            )
    return out


def explore(p, args):
    mid = args["mapId"]
    event = p.event(mid, args["eventId"])
    eid = event["id"]
    initial = state_for(p, args)
    visits = args.get("visits", 3)
    check(type(visits) is int and 2 <= visits <= 8, "回访次数应为 2–8。")
    queue = deque([(initial, [], set(), set())])
    traces = []
    issues = []
    seen = set()
    while queue and len(traces) < 128:
        state, prior, history, awards = queue.popleft()
        mark = (dump(state), tuple(sorted(awards)), len(prior))
        if mark in seen:
            continue
        seen.add(mark)
        for r in execute(p, mid, eid, state, limit=64):
            if len(traces) >= 128:
                queue.appendleft((state, prior, history, awards))
                break
            page = r["page"]
            seq = prior + [dict(page=page, path=r["path"])]
            trigger = event["pages"][page - 1]["trigger"] if page else None
            result = dict(visit=len(seq), sequence=seq, **r)
            traces.append(result)

            def issue(kind):
                issues.append(
                    dict(code=kind, trace=len(traces), page=page, visit=len(seq))
                )

            if r["stop"]:
                if page:
                    issue("deadlock" if r["stop"].startswith("死锁") else "unresolved")
                continue
            rewards = {(page, x["line"], x["kind"]) for x in r["rewards"]}
            if awards & rewards:
                issue("repeated_reward")
            if r["terminal"] or r["erased"] or r["landing"]:
                continue
            sig = dump(r["state"])
            if trigger == 3 and sig in history | {dump(state)}:
                issue("autorun_cycle")
                continue
            if len(seq) < visits:
                queue.append(
                    (r["state"], seq, history | {dump(state)}, awards | rewards)
                )
            elif trigger == 3 and active(event, r["state"], mid) == page:
                issue("autorun_unresolved")
    if queue:
        issues.append(dict(code="budget", trace=len(traces)))
    return dict(
        mapId=mid,
        eventId=eid,
        issues=issues,
        count=len(issues),
        traces=traces,
        complete=not issues and bool(traces and traces[0]["page"]),
        scope="bounded event re-entry; battle outcomes are branches",
    )
