"""Reproducible MV/MZ duel and economy estimates using a small expression grammar."""

import ast
import math
import random
import re
import statistics
from functools import lru_cache
from operator import add, mod, mul, sub, truediv

from .design import PARAMS
from .project import at
from .store import check

OPS = {ast.Add: add, ast.Sub: sub, ast.Mult: mul, ast.Div: truediv, ast.Mod: mod}


@lru_cache(maxsize=256)
def formula(text):
    check(0 < len(text) <= 500, "技能公式过长。")
    try:
        expr = ast.parse(
            re.sub(r"\b([ab])\.def\b", r"\1.defense", text.strip()), mode="eval"
        ).body
    except SyntaxError:
        raise ValueError("技能公式需在游戏中验证。") from None
    check(sum(1 for _ in ast.walk(expr)) <= 96, "技能公式过于复杂。")

    def run(a, b, variables):
        def calc(t):
            if isinstance(t, ast.Constant) and type(t.value) in (int, float):
                v = t.value
            elif (
                isinstance(t, ast.Attribute)
                and isinstance(t.value, ast.Name)
                and t.value.id in ("a", "b")
                and t.attr in (*PARAMS, "hp", "mp", "defense")
            ):
                v = (a if t.value.id == "a" else b)[
                    "def" if t.attr == "defense" else t.attr
                ]
            elif (
                isinstance(t, ast.Subscript)
                and isinstance(t.value, ast.Name)
                and t.value.id == "v"
                and isinstance(t.slice, ast.Constant)
                and type(t.slice.value) is int
            ):
                v = variables.get(str(t.slice.value), 0)
            elif isinstance(t, ast.BinOp) and type(t.op) in OPS:
                v = OPS[type(t.op)](calc(t.left), calc(t.right))
            elif isinstance(t, ast.UnaryOp) and type(t.op) in (ast.USub, ast.UAdd):
                v = (-1 if isinstance(t.op, ast.USub) else 1) * calc(t.operand)
            elif (
                isinstance(t, ast.Call)
                and not t.keywords
                and isinstance(t.func, ast.Attribute)
                and isinstance(t.func.value, ast.Name)
                and t.func.value.id == "Math"
                and t.func.attr in ("max", "min", "floor", "ceil", "abs")
            ):
                values = [calc(v) for v in t.args]
                if t.func.attr in ("max", "min"):
                    v = (max if t.func.attr == "max" else min)(values)
                else:
                    check(len(values) == 1, "公式参数不匹配。")
                    v = {"floor": math.floor, "ceil": math.ceil, "abs": abs}[
                        t.func.attr
                    ](values[0])
            else:
                raise ValueError("技能含未支持的运算，请在编辑器中实测。")
            check(type(v) in (int, float) and abs(v) <= 1e10, "公式数值越界。")
            return v

        return max(0, calc(expr))

    return run


def stats(p, a):
    c = at(p.db["Classes"], a["classId"])
    lv = a.get("level", 1)
    check(c and 1 <= lv <= 99, "职业或等级无效。")
    row = {k: c["params"][j][lv] for j, k in enumerate(PARAMS)}
    for key, table in [("weapons", "Weapons"), ("armors", "Armors")]:
        for i in a.get(key, []):
            equip = at(p.db.get(table, []), i)
            check(equip, "装备不存在。")
            for j, k in enumerate(PARAMS):
                row[k] += equip["params"][j]
    return row


def duel(p, a):
    hero = stats(p, a)
    foe = at(p.db.get("Enemies", []), a["enemyId"])
    check(foe and hero["mhp"] > 0 and foe["params"][0] > 0, "请选择有效敌人。")
    enemy = dict(zip(PARAMS, foe["params"]))
    rng = random.Random(a.get("seed", 42))
    n = a.get("trials", 400)
    check(type(n) is int and 10 <= n <= 3000, "试验次数应在 10–3000 之间。")

    def skill(i):
        if i == 0:
            return dict(
                name="基础攻击",
                cost=0,
                hit=1,
                crit=True,
                var=0,
                expr="a.atk*4-b.def*2",
                repeats=1,
            )
        sk = at(p.db.get("Skills", []), i)
        check(
            sk
            and sk.get("damage", {}).get("type") == 1
            and sk.get("scope", 1) in (1, 2),
            "仅支持对敌 HP 伤害技能。",
        )
        dmg = sk["damage"]
        expr = dmg["formula"]
        return dict(
            name=sk["name"],
            expr=expr,
            cost=sk.get("mpCost", 0),
            hit=sk.get("successRate", 100) / 100,
            crit=dmg.get("critical", False),
            var=dmg.get("variance", 0),
            repeats=max(1, min(10, sk.get("repeats", 1))),
        )

    primary = skill(a.get("skillId", 0))
    fallback = skill(0)
    actions = [(skill(a["enemySkillId"]), 1)] if "enemySkillId" in a else []
    if not actions:
        options = [v for v in foe.get("actions", []) if v.get("conditionType", 0) == 0]
        cutoff = max((v["rating"] for v in options), default=0) - 3
        actions = [
            (skill(v["skillId"]), v["rating"] - cutoff)
            for v in options
            if v["rating"] > cutoff
        ] or [(fallback, 1)]
    wins = losses = hits = 0
    turns = []
    remaining = []
    hit = a.get("hitRate", 0.95)
    crit = a.get("criticalRate", 0.04)
    variables = a.get("variables", {})

    def strike(u, t, sk):
        nonlocal hits
        if u["mp"] < sk["cost"]:
            sk = fallback
        u["mp"] -= sk["cost"]
        for _ in range(sk["repeats"]):
            if rng.random() >= sk["hit"] * hit:
                continue
            raw = formula(sk["expr"])(u, t, variables)
            if sk["crit"] and rng.random() < crit:
                raw *= 3
            amp = int(raw * sk["var"] / 100)
            t["hp"] -= math.floor(
                raw + rng.randint(0, amp) + rng.randint(0, amp) - amp + 0.5
            )
            hits += 1
            if t["hp"] <= 0:
                break

    for _ in range(n):
        h = dict(hero, hp=hero["mhp"], mp=hero["mmp"])
        e = dict(enemy, hp=enemy["mhp"], mp=enemy["mmp"])
        for j in range(1, 61):
            order = [
                (h, e, primary),
                (
                    e,
                    h,
                    rng.choices(
                        [z[0] for z in actions], weights=[z[1] for z in actions]
                    )[0],
                ),
            ]
            order.sort(
                key=lambda z: z[0]["agi"] + rng.randrange(max(1, 5 + z[0]["agi"] // 4)),
                reverse=True,
            )
            for u, t, sk in order:
                strike(u, t, sk)
                if t["hp"] <= 0:
                    break
            if min(h["hp"], e["hp"]) <= 0:
                break
        wins += int(e["hp"] <= 0)
        losses += int(h["hp"] <= 0)
        turns.append(j)
        remaining.append(max(h["hp"], 0))
    rate = wins / n
    z = 1.96
    den = 1 + z * z / n
    center = (rate + z * z / (2 * n)) / den
    delta = z * math.sqrt(rate * (1 - rate) / n + z * z / (4 * n * n)) / den
    income = foe.get("gold", 0) * rate - a.get("cost", 0)
    gap = max(0, a.get("price", 0) - a.get("savings", 0))
    return dict(
        trials=n,
        seed=a.get("seed", 42),
        winRate=round(rate, 4),
        wilson95=[round(max(0, center - delta), 4), round(min(1, center + delta), 4)],
        wins=wins,
        losses=losses,
        timeouts=n - wins - losses,
        medianTurns=statistics.median(turns),
        p90Turns=sorted(turns)[math.ceil(n * 0.9) - 1],
        meanRemainingHP=round(statistics.mean(remaining), 1),
        netGoldPerAttempt=round(income, 2),
        attemptsAtMeanIncome=0
        if not gap
        else math.ceil(gap / income)
        if income > 0
        else None,
        stats=hero,
        skill=primary,
        enemyActions=[s["name"] for s, _ in actions],
        scope="1v1 · 60 回合上限 · 双方共用命中与暴击参数 · 仅基础装备值和无条件敌方行动 · 未计属性、插件与状态效果",
    )
