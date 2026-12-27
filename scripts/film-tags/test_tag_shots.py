"""python3 scripts/film-tags/test_tag_shots.py"""
import os
import re
import sys
import unittest

sys.path.insert(0, os.path.dirname(__file__))
import tag_shots  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


class Parse(unittest.TestCase):
    def test_plain_json(self):
        self.assertEqual(tag_shots.parse_reply('{"action": "Ball screen"}'), {"action": "Ball screen"})

    def test_json_inside_chatter(self):
        self.assertEqual(tag_shots.parse_reply('Sure!\n```json\n{"action": "Isolation"}\n```'), {"action": "Isolation"})

    def test_unknown_labels_and_nulls_become_none(self):
        self.assertEqual(tag_shots.parse_reply('{"action": "Pick and roll"}'), {"action": None})
        self.assertEqual(tag_shots.parse_reply('{"action": null}'), {"action": None})

    def test_no_json(self):
        self.assertIsNone(tag_shots.parse_reply("I could not tell."))
        self.assertIsNone(tag_shots.parse_reply(""))
        self.assertIsNone(tag_shots.parse_reply("{not json}"))


class Prompt(unittest.TestCase):
    def test_names_every_option_and_the_hint(self):
        p = tag_shots.build_prompt("#12, a made three-pointer in Q2")
        for label in tag_shots.ACTIONS:
            self.assertIn(label, p)
        self.assertIn("#12", p)


class SameLists(unittest.TestCase):
    """The worker and the app must offer the same labels."""

    def read(self):
        return open(os.path.join(ROOT, "src/lib/film/tags.ts")).read()

    def test_actions(self):
        block = re.search(r"export const ACTIONS = \[(.*?)\] as const", self.read(), re.S).group(1)
        self.assertEqual(re.findall(r'"([^"]+)"', block), tag_shots.ACTIONS)


if __name__ == "__main__":
    unittest.main()
