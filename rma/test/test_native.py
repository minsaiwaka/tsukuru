"""Integration tests using disposable projects, the interpreter and encrypted records."""

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tsukuru.battle import duel, formula
from tsukuru.catalog import registry, tool
from tsukuru.editing import cmd, page
from tsukuru.events import explore
from tsukuru.journal import Book, changed, proof
from tsukuru.plan import blueprint
from tsukuru.project import Project
from tsukuru.review import assess, goal_met, receipt
from tsukuru.rgss import extract, pack, string, unpack
from tsukuru.store import Store, atomic, dump, sha


class ProjectTest(unittest.TestCase):
    def setUp(self):
        self.p = Project()
        self.event = self.p.event(1, 1)
        self.a = dict(mapId=1, eventId=1)

    def explore(self, commands, trigger=0):
        self.event["pages"] = [page({}, commands, trigger=trigger)]
        return explore(self.p, self.a)

    def test_postconditions_and_wrong_target(self):
        self.assertFalse(goal_met(self.p, dict(kind="valid_transfers", mapId=1)))
        self.assertTrue(goal_met(self.p, dict(kind="valid_transfers", mapId=2)))
        r = receipt("review_events", dict(mapId=2), dict(count=0), self.p)
        st = dict(requires=["review_events"], mapIds=[1])
        self.assertTrue(assess(self.p, st, [r], [], 0)[0])
        st["mapIds"] = [2]
        self.assertEqual(assess(self.p, st, [r], [], 0)[0], [])
        self.p.stage(
            "draft_event", dict(type="npc", mapId=2, x=3, y=3, name="店主", text="欢迎")
        )
        self.assertTrue(assess(self.p, st, [r], [], 0)[0])
        target = dict(mapId=2, eventId=1, page=1, line=2, kind="dialogue", text="欢迎")
        self.assertTrue(goal_met(self.p, target))
        self.assertTrue(assess(self.p, {}, [], [dict(target, text="再见")], 0)[0])

    def test_page_order(self):
        self.event["pages"] = [
            page({}, [cmd(125, 0, 0, 7), cmd(123, "A", 0)]),
            page(
                {}, [cmd(401, "已获得")], dict(selfSwitchValid=True, selfSwitchCh="A")
            ),
        ]
        r = explore(self.p, self.a)
        self.assertTrue(r["complete"])
        self.assertEqual([t["page"] for t in r["traces"]], [1, 2, 2])
        self.assertEqual(r["traces"][-1]["state"]["gold"], 7)

    def test_choice_and_cancel(self):
        r = self.explore(
            [
                cmd(102, ["拿", "留"], -2),
                cmd(402, 0),
                cmd(125, 0, 0, 8, d=1),
                cmd(0, d=1),
                cmd(402, 1),
                cmd(121, 9, 9, 0, d=1),
                cmd(403),
                cmd(401, "取消", d=1),
                cmd(404),
                cmd(122, 1, 1, 0, 0, 4),
            ]
        )
        paths = [v for v in r["traces"] if v["visit"] == 1]
        self.assertEqual(len(paths), 3)
        self.assertEqual([v["state"]["gold"] for v in paths], [8, 0, 0])
        self.assertTrue(all(v["state"]["variables"]["1"] == 4 for v in paths))
        self.assertEqual(paths[1]["state"]["switches"], [9])
        self.assertEqual(paths[2]["lines"], ["取消"])
        self.assertIn("repeated_reward", {x["code"] for x in r["issues"]})

    def test_lock_and_exit(self):
        self.assertEqual(
            self.explore([cmd(112), cmd(413)])["issues"][0]["code"], "deadlock"
        )
        self.assertTrue(self.explore([cmd(112), cmd(113, d=1), cmd(413)])["complete"])
        self.assertEqual(
            self.explore([cmd(230, 15)], 3)["issues"][0]["code"], "autorun_cycle"
        )

    def test_conditional_and_common(self):
        self.p.common = [None, dict(list=[cmd(126, 1, 0, 0, 1), cmd(0)])]
        r = self.explore(
            [
                cmd(111, 8, 1),
                cmd(401, "已有", d=1),
                cmd(411),
                cmd(117, 1, d=1),
                cmd(412),
            ]
        )
        self.assertTrue(r["complete"])
        self.assertEqual(r["traces"][-1]["lines"], ["已有"])

    def test_unhandled_branch(self):
        self.assertFalse(self.explore([cmd(355, "custom()")])["complete"])
        self.assertFalse(self.explore([cmd(201, 0, 9, 1, 1)])["complete"])

    def test_battle_outcomes(self):
        r = self.explore(
            [
                cmd(301, 0, 1, True, True),
                cmd(601),
                cmd(401, "赢", d=1),
                cmd(602),
                cmd(401, "逃", d=1),
                cmd(603),
                cmd(401, "败", d=1),
                cmd(604),
            ]
        )
        self.assertEqual([v["lines"][0] for v in r["traces"][:3]], ["赢", "逃", "败"])

    def test_route_detour(self):
        r = tool(self.p, "route_trials", self.a)
        self.assertTrue(r["complete"])
        self.assertGreater(len(r["routes"]), 1)
        self.assertEqual(r["routes"][0]["distance"], 6)
        self.assertTrue(tool(self.p, "map_layout", self.a)["components"])
        self.assertGreater(tool(self.p, "experience_review", self.a)["lines"], 0)

    def test_combat(self):
        args = dict(
            classId=1, enemyId=1, level=5, seed=1234, trials=120, price=300, cost=2
        )
        r = duel(self.p, args)
        self.assertEqual(r, duel(self.p, args))
        self.assertEqual(r["wins"] + r["losses"] + r["timeouts"], 120)
        self.assertLessEqual(r["wilson95"][0], r["winRate"])
        self.assertGreaterEqual(r["wilson95"][1], r["winRate"])
        self.assertEqual(r["netGoldPerAttempt"], round(24 * r["wins"] / 120 - 2, 2))
        self.p.db["Skills"] = [
            None,
            dict(name="零伤害", damage=dict(type=1, formula="0")),
        ]
        zero = duel(self.p, dict(args, skillId=1))
        self.assertEqual(zero["wins"], 0)
        self.assertIsNone(zero["attemptsAtMeanIncome"])

    def test_formula(self):
        self.assertEqual(
            formula("Math.max(0, a.atk * 4 - b.def * 2) + v[3]")(
                {"atk": 20}, {"def": 11}, {"3": 2}
            ),
            60,
        )
        with self.assertRaises(ValueError):
            formula("a.custom()")({}, {}, {})

    def test_codec(self):
        item = string("攻撃")
        blob = pack([item, item, 13, 200, -300, 0, None, True, False])
        self.assertEqual(pack(unpack(blob)), blob)
        self.assertEqual(extract(unpack(blob))[0], "攻撃")
        with self.assertRaises(ValueError):
            unpack(blob[:-1])

    def test_tools_match_plan(self):
        for v in ("XP", "VXAce", "MV", "MZ"):
            self.p.version = v
            self.p.demo = False
            self.p.legacy = v in ("XP", "VXAce")
            tools = registry(self.p, True, True)
            for s in blueprint(v, "zh-CN", live=True):
                self.assertFalse(set(s["requires"]) - tools.keys(), s)

    def test_fork_rolls_back(self):
        before = dump(self.p.maps)
        with self.assertRaises(ValueError):
            self.p.stage(
                "draft_event",
                dict(type="npc", mapId=1, name="越界", text="测试", x=10000, y=10),
            )
        self.assertEqual(dump(self.p.maps), before)
        self.assertFalse(self.p.edits)


class DurableTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        env = patch.dict(os.environ, LOCALAPPDATA=tmp.name)
        env.start()
        self.addCleanup(env.stop)
        self.store = Store("Test")
        self.store.key = os.urandom(32)
        p = Project()
        self.root = Path(tmp.name) / "sample"
        data = self.root / "data"
        data.mkdir(parents=True)
        (self.root / "Game.rpgproject").write_text("RPGMV 1.6.1")
        for name, obj in dict(
            System=p.system,
            Tilesets=p.tiles,
            MapInfos=[None, {"name": "A"}, {"name": "B"}],
            Map001=p.map(1),
            Map002=p.map(2),
            **p.db,
        ).items():
            (data / (name + ".json")).write_text(dump(obj), "utf8")
        self.p = Project(self.root)
        self.book = Book(self.store, self.p)

    def update(self, op, **kw):
        self.book.update(
            self.p, dict(operation=op, revision=self.book.data["revision"], **kw)
        )

    def test_fact_conflict_history(self):
        self.update("fact", key="门票", value="20", source="策划")
        self.update("propose", key="门票", value="30", source="模型")
        f = self.book.facts()
        self.assertEqual(f["conflicts"], ["门票"])
        self.assertEqual(f["current"][0]["value"], "20")
        self.update("accept", id=f["pending"][0]["id"])
        f = Book(self.store, self.p).facts()
        self.assertEqual(f["current"][0]["value"], "30")
        self.assertFalse(f["conflicts"])
        self.assertEqual(f["history"][0]["replacedBy"], f["current"][0]["id"])
        self.assertNotIn(
            "门票".encode(),
            (self.store.root / self.store.keypath(self.book.key)).read_bytes(),
        )
        with self.assertRaises(ValueError):
            self.book.update(
                self.p,
                dict(operation="retire", id=f["current"][0]["id"], revision="old"),
            )

    def test_notes_and_feedback(self):
        self.update("alias", value="翡翠港=故乡")
        self.update("note", name="路线", value="从翡翠港出发")
        self.update("feedback", value="回到翡翠港要有提示")
        r = Book(self.store, self.p).lookup(self.p, "", "故乡")
        self.assertEqual(r["notes"][0]["name"], "路线")
        self.assertEqual(len(r["lessons"]), 1)
        self.update("forget", id=r["lessons"][0]["id"])
        self.assertFalse(self.book.data["lessons"])

    def test_migrate(self):
        self.store.save(
            "vault-" + sha(self.p.root), dict(notes=[dict(name="城北", body="渡口")])
        )
        self.assertEqual(Book(self.store, self.p).data["notes"]["城北"]["text"], "渡口")

    def change(self, mid):
        self.p.stage(
            "draft_event",
            dict(mapId=mid, x=2, y=2, name="NPC", type="npc", text="你好"),
        )

    def test_apply_and_readback(self):
        f = self.root / "data/Map002.json"
        old = f.read_bytes()
        self.change(2)
        self.assertEqual(old, f.read_bytes())
        proof1 = proof(self.p, [])
        key = self.p.save(self.store, True)
        self.assertEqual(old, self.store.read(key + "/before/data/Map002.json"))
        opened = Project(self.root)
        self.assertFalse(changed(opened, dict(versions=proof1)))
        self.assertEqual(opened.event(2, 1)["name"], "NPC")
        f.write_bytes(old)
        self.assertTrue(changed(Project(self.root), dict(versions=proof1)))

    def test_edit_race(self):
        self.change(2)
        file = self.root / "data/Map002.json"
        file.write_bytes(file.read_bytes() + b" ")
        with self.assertRaises(ValueError):
            self.p.save(self.store, True)

    def test_rollback(self):
        self.change(1)
        self.change(2)
        before = Project(self.root).files

        def fault(path, data, create=False):
            if path.name == "Map002.json":
                raise OSError("test interruption")
            atomic(path, data, create)

        with patch("tsukuru.project.atomic", side_effect=fault):
            with self.assertRaises(OSError):
                self.p.save(self.store, True)
        self.assertEqual(Project(self.root).files, before)

    def test_mz(self):
        (self.root / "Game.rpgproject").rename(self.root / "Game.rmmzproject")
        self.p = Project(self.root)
        self.change(2)
        self.p.save(self.store, True)
        self.assertEqual(
            len(Project(self.root).event(2, 1)["pages"][0]["list"][0]["parameters"]), 5
        )


if __name__ == "__main__":
    unittest.main()
