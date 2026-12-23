"""Regression tests for event evidence and numeric readback."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tsukuru.editing import cmd
from tsukuru.events import explore
from tsukuru.player import variables_match
from tsukuru.project import Project
from tsukuru.review import event_targets


class RegressionTests(unittest.TestCase):
    def test_event_numbers_follow_map(self):
        self.assertEqual(
            event_targets("Map 1 event 2, map 3 event 4", [1, 3]), [(1, 2), (3, 4)]
        )
        self.assertEqual(event_targets("地图1 事件3、事件6", [1]), [(1, 3), (1, 6)])
        self.assertEqual(event_targets("M1 E2 / M3", [1, 3]), [(1, 2), (3, None)])

    def test_sparse_variables(self):
        state = dict(variableCount=320, variables={"301": 7}, nonNumeric=[319])
        for k, v in (
            ("301", 0),
            ("319", 0),
            ("321", 0),
            ("0", 0),
            ("1", False),
            ("3.0", 0),
        ):
            self.assertFalse(variables_match(state, {k: v}))
        self.assertFalse(variables_match({"variables": {}}, {"1": 0}))
        self.assertTrue(variables_match(state, {"300": 0, "301": 7, "320": 0}))

    def test_event_arithmetic(self):
        p = Project()
        p.event(1, 1)["pages"][0]["list"] = [
            cmd(122, 1, 1, 0, 0, -5),
            cmd(122, 1, 1, 5, 0, 3),
            cmd(122, 2, 2, 0, 0, 5),
            cmd(122, 2, 2, 5, 0, -3),
            cmd(125, 0, 0, 60000000),
            cmd(125, 0, 0, 60000000),
            cmd(0),
        ]
        state = explore(p, dict(mapId=1, eventId=1))["traces"][0]["state"]
        self.assertEqual(
            (state["variables"]["1"], state["variables"]["2"], state["gold"]),
            (-2, 2, 99999999),
        )
