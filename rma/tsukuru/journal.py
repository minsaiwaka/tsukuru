"""Project-specific ledger. Model suggestions never replace confirmed facts."""

from __future__ import annotations

import re
import unicodedata
from copy import deepcopy
from uuid import uuid4

from .memory import rank, recall
from .store import check, dump, now, sha


def normalize(k):
    return unicodedata.normalize("NFKC", k).strip().casefold()


def file_versions(p, paths):
    if not paths:
        return {}
    changes = p.outputs() if p.edits else {}
    return {
        f: sha(changes[f]) if f in changes else p.files.get(f) for f in sorted(paths)
    }


def proof(p, evidence, goals=()):
    files = set(p.changed) | set(p.assets)
    for g in goals:
        if type(g.get("mapId")) is int:
            files.add(p.rel(g["mapId"]))
        if type(g.get("toMap")) is int:
            files.add(p.rel(g["toMap"]))
        if g.get("kind") == "valid_transfers" and g.get("mapId") in p.maps:
            for e in p.design(g["mapId"])["events"]:
                for page in e["pages"]:
                    files.update(
                        p.rel(t["mapId"])
                        for t in page["transfers"]
                        if type(t["mapId"]) is int
                    )
        if g.get("kind") in ("stat", "learning", "enemy", "actor", "world"):
            files.update(f for f in p.files if not re.search(r"/Map\d+\.", f))
    for r in evidence:
        if r.get("error"):
            continue
        a = r["args"]
        if type(a.get("mapId")) is int:
            files.add(p.rel(a["mapId"]))
        if r["tool"] == "review_events" and a.get("mapId") in p.maps:
            for e in p.design(a["mapId"])["events"]:
                for page in e["pages"]:
                    files.update(
                        p.rel(t["mapId"])
                        for t in page["transfers"]
                        if type(t["mapId"]) is int
                    )
        if r["tool"] in (
            "review_layers",
            "map_layout",
            "experience_review",
            "inspect_cell",
            "route_trials",
        ):
            files.update(f for f in p.files if "Tilesets." in f or "System." in f)
        if r["tool"] in (
            "audit",
            "search_project",
            "references",
            "review_game",
            "verify",
            "trace_quest",
            "simulate_events",
            "journey",
            "explore_event",
            "live_quest",
            "rgss_playtest",
            "review_story",
            "playtest_routes",
        ):
            files.update(p.files)
        if r["tool"] in (
            "growth_scenario",
            "battle_trials",
            "actor_stats",
            "balance_report",
        ):
            files.update(f for f in p.files if not f.startswith("data/Map"))
    # Demo records refer to in-memory data, including its known bad transfer.
    if p.demo:
        return {
            "demo": sha(
                dump([p.maps, p.db, sorted((k, sha(v)) for k, v in p.assets.items())])
            )
        }
    return file_versions(p, files)


def changed(p, record):
    versions = record.get("versions", {})
    if not versions:
        return []
    current = proof(p, []) if "demo" in versions else file_versions(p, versions)
    return [f for f, v in versions.items() if v != current.get(f)]


def template():
    return dict(
        revision="",
        pins="",
        goal=None,
        stages=[],
        past=[],
        facts=[],
        notes={},
        lessons=[],
        aliases=[],
        limit=24,
    )


class Book:
    def __init__(self, store, p):
        self.store = store
        self.key = "journal-" + sha(p.root or "demo")
        self.data = store.get(self.key)
        if self.data is None:
            old = store.get("production-" + sha(p.root or "demo"), {})
            self.data = template()
            self.data["pins"] = old.get("pins", "")
            for note in store.get("vault-" + sha(p.root or "demo"), {}).get(
                "notes", []
            ):
                self.data["notes"][note["name"]] = dict(text=note["body"], time=0)
            if old.get("stages"):
                self.data["stages"] = [
                    dict(s, key=sha(dump([i, s]))) for i, s in enumerate(old["stages"])
                ]
                goals = [
                    x["data"].get("goal")
                    for x in old.get("events", [])
                    if x.get("data", {}).get("goal")
                ]
                if goals:
                    self.data["goal"] = {**goals[-1], "phase": "paused"}
        self.rows = []
        for f in store.work.glob("*.json"):
            if re.fullmatch(r"[a-f0-9-]{36}", f.stem):
                self.index(f.stem, store.get(f.stem), p)

    def index(self, sid, row, p):
        self.rows = [e for e in self.rows if e["sid"] != sid]
        if row.get("root", "") != p.root:
            return
        for m in row.get("messages", []):
            if (
                m.get("state") != "已完成"
                or m.get("delivery") in ("已放弃", "已撤销")
                or not m.get("taskId")
            ):
                continue
            self.rows.append(
                dict(
                    sid=sid,
                    id=m["taskId"],
                    title=m.get("title", ""),
                    excerpt=m.get("content", "")[:900],
                    at=m.get("finished", 0),
                    delivery=m.get("delivery", ""),
                    changes=m.get("changes", 0),
                    versions=m.get("versions", {}),
                    stage=m.get("stage") or {},
                    legacy="versions" not in m,
                )
            )
        self.rows.sort(key=lambda x: -x["at"])

    def commit(self, data):
        data["revision"] = uuid4().hex
        self.store.save(self.key, data)
        self.data = data

    def concept(self, key):
        names = {normalize(key)}
        while True:
            n = len(names)
            for group in self.data["aliases"]:
                group = set(map(normalize, group))
                if names & group:
                    names.update(group)
            if n == len(names):
                return min(names)

    def facts(self):
        groups = {}
        for row in self.data["facts"]:
            if row["status"] in ("current", "pending"):
                groups.setdefault(self.concept(row["key"]), []).append(row)
        return dict(
            current=[
                r for rows in groups.values() for r in rows if r["status"] == "current"
            ],
            pending=[
                r for rows in groups.values() for r in rows if r["status"] == "pending"
            ],
            conflicts=[
                k
                for k, v in groups.items()
                if len({normalize(r["value"]) for r in v}) > 1
            ],
            history=self.data["facts"],
        )

    def update(self, p, b, model=False):
        doc = deepcopy(self.data)
        op = b["operation"]
        check(doc["revision"] == b["revision"], "记录已变化，重新载入后再试。")
        if model:
            check(op == "propose", "只允许提出候选设定。")
        if op in ("fact", "propose"):
            k = b["key"].strip()
            v = b["value"].strip()
            check(0 < len(k) <= 120 and 0 < len(v) <= 2000, "设定名或内容长度异常。")
            rows = [
                r
                for r in doc["facts"]
                if self.concept(r["key"]) == self.concept(k)
                and r["status"] in ("current", "pending")
            ]
            check(
                not any(normalize(r["value"]) == normalize(v) for r in rows),
                "设定已存在。",
            )
            doc["facts"].append(
                dict(
                    id=uuid4().hex,
                    key=k,
                    value=v,
                    source=b.get("source", "手工录入")[:240],
                    time=now(),
                    version=1
                    + sum(
                        self.concept(r["key"]) == self.concept(k) for r in doc["facts"]
                    ),
                    status="pending" if rows or model else "current",
                )
            )
        elif op in ("accept", "reject", "retire"):
            row = next((v for v in doc["facts"] if v["id"] == b["id"]), None)
            check(
                row and row["status"] == ("current" if op == "retire" else "pending"),
                "设定版本已变化。",
            )
            if op == "accept":
                for other in doc["facts"]:
                    if (
                        self.concept(row["key"]) == self.concept(other["key"])
                        and other["status"] == "current"
                    ):
                        other.update(
                            status="superseded", replacedBy=row["id"], closed=now()
                        )
            row.update(
                status={"accept": "current", "reject": "rejected", "retire": "retired"}[
                    op
                ],
                reviewed=now(),
            )
        elif op == "alias":
            parts = [w.strip() for w in b["value"].split("=") if w.strip()]
            check(
                2 <= len(parts) <= 8 and all(len(v) <= 64 for v in parts),
                "输入两个以上的同义词，用 = 分隔。",
            )
            check(len(set(map(normalize, parts))) == len(parts), "同义词不能重复。")
            related = set(map(self.concept, parts))
            currents = [
                r
                for r in doc["facts"]
                if r["status"] == "current" and self.concept(r["key"]) in related
            ]
            for r in currents[1:]:
                r.update(status="pending")
            doc["aliases"].append(parts)
        elif op == "note":
            name = b["name"].strip()
            check(0 < len(name) <= 160 and len(b["value"]) <= 100000, "笔记内容过长。")
            doc["notes"][name] = dict(text=b["value"], time=now())
        elif op == "feedback":
            text = b["value"].strip()
            check(0 < len(text) <= 1200, "反馈长度无效。")
            doc["lessons"].append(
                dict(
                    id=uuid4().hex,
                    source=b.get("source", "人工反馈"),
                    time=now(),
                    text=text,
                )
            )
        elif op == "forget":
            doc["lessons"] = [r for r in doc["lessons"] if r["id"] != b["id"]]
        elif op == "pins":
            doc["pins"] = b["pins"][:4000]
        elif op in ("create", "edit"):
            check(
                bool(b.get("objective", "").strip()) and 1 <= len(b["stages"]) <= 32,
                "需要制作目标和 1–32 个阶段。",
            )
            if op == "edit":
                check(doc["goal"], "还没有制作计划。")
            if op == "create":
                check(not doc["goal"], "请先归档已有计划。")
            stages = []
            for step in b["stages"]:
                title = step["title"].strip()
                req = step.get("requires", [])
                check(
                    title
                    and len(title) <= 240
                    and isinstance(req, list)
                    and len(req) <= 10
                    and all(isinstance(n, str) for n in req),
                    "阶段名称或工具无效。",
                )
                parsed = list(
                    dict.fromkeys(
                        int(i)
                        for i in re.findall(
                            r"(?:地图|マップ|맵|\bmap|\bM)\s*#?\s*0*(\d+)", title, re.I
                        )
                    )
                )
                ids = step.get("mapIds") or parsed
                if not ids and set(req) & {
                    "inspect_map",
                    "inspect_cell",
                    "review_events",
                    "review_layers",
                    "explore_event",
                    "map_layout",
                    "route_trials",
                    "experience_review",
                    "map_grid",
                }:
                    ids = [p.focus]
                checks = step.get("checks", [])
                check(
                    isinstance(checks, list)
                    and len(checks) <= 64
                    and all(
                        isinstance(g, dict) and isinstance(g.get("kind"), str)
                        for g in checks
                    ),
                    "验收条件应为对象列表。",
                )
                check(
                    isinstance(ids, list)
                    and all(type(i) is int and i > 0 for i in ids),
                    "地图编号无效。",
                )
                entry = dict(
                    title=title, requires=req, mapIds=ids, checks=step.get("checks", [])
                )
                entry["key"] = sha(dump([entry, [s["key"] for s in stages]]))
                stages.append(entry)
            doc["stages"] = stages
            doc["limit"] = max(2, min(int(b.get("limit", 24)), 36))
            doc["goal"] = dict(
                id=doc["goal"]["id"] if doc["goal"] else uuid4().hex,
                phase="active",
                objective=b["objective"][:400],
            )
        elif op == "clear":
            if doc["goal"]:
                doc["past"].append(
                    dict(**doc["goal"], stages=doc["stages"], closed=now())
                )
            doc.update(goal=None, stages=[])
        elif op in ("pause", "resume", "complete"):
            check(
                doc["goal"]
                and (
                    op != "complete"
                    or self.view(p, b["sid"])["done"] == len(doc["stages"])
                ),
                "还有未通过的阶段。",
            )
            doc["goal"]["phase"] = {
                "pause": "paused",
                "resume": "active",
                "complete": "complete",
            }[op]
        else:
            raise ValueError("未知记录操作。")
        self.commit(doc)

    def view(self, p, sid):
        d = self.data
        g = d.get("goal")
        stages = []
        idx = -1
        done = 0
        if g:
            for i, step in enumerate(d["stages"]):
                match = next(
                    (
                        e
                        for e in self.rows
                        if e["stage"].get("goal") == g["id"]
                        and e["stage"].get("key") == step["key"]
                        and e["stage"].get("passed")
                    ),
                    None,
                )
                state = "waiting" if idx != -1 else "next"
                drift = []
                if state == "next" and match:
                    drift = changed(p, match)
                    if match["changes"] and match["delivery"] != "已写入":
                        state = "draft" if match["sid"] == sid else "other"
                    elif drift:
                        state = "changed"
                    else:
                        state = "done"
                        done += 1
                if state not in ("done", "draft") and idx < 0:
                    idx = i
                stages.append(dict(**step, state=state, changed=drift))
        return dict(
            revision=d["revision"],
            limit=d["limit"],
            goal=g,
            stages=stages,
            next=idx,
            done=done,
            pins=d["pins"],
        )

    def lookup(self, p, sid, q, continuing=False):
        terms = [q]
        for group in self.data["aliases"]:
            if any(normalize(v) in normalize(q) for v in group):
                terms.extend(group)
        q = " ".join(terms)
        rows = [e for e in self.rows if e["sid"] != sid]
        index = {r["id"]: r for r in rows}
        prior = recall(rows, q, continuing)
        for m in prior:
            item = index[m["task"]]
            drift = changed(p, item)
            if drift or item["legacy"]:
                m.update(note="旧记录待核对 · " + item["title"], changed=drift)
        facts = self.facts()
        current = facts["current"]

        def best(items, text, limit=6):
            order = rank(q, [text(i) for i in items])
            return [items[i] for i in order[:limit]]

        notes = [dict(name=k, text=v["text"]) for k, v in self.data["notes"].items()]
        selected = best(current, lambda r: r["key"] + " " + r["value"], 10)
        for row in reversed(current):
            if row not in selected and len(selected) < 10:
                selected.append(row)
        return dict(
            pins=self.data["pins"],
            facts=selected,
            conflicts=facts["conflicts"],
            priorWork=prior,
            notes=[
                dict(name=v["name"], excerpt=v["text"][:600])
                for v in best(notes, lambda i: i["name"] + " " + i["text"])
            ],
            lessons=best(self.data["lessons"], lambda r: r["text"])
            or self.data["lessons"][-3:],
        )
