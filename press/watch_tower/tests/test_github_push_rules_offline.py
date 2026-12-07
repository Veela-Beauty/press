"""Offline tests for press/watch_tower/alerts/github_push_rules.py (no bench, no network).

Run from the repo root: python3 press/watch_tower/tests/test_github_push_rules_offline.py
"""

import importlib.util
import pathlib
import unittest

SPEC = importlib.util.spec_from_file_location(
	"github_push_rules", pathlib.Path(__file__).resolve().parents[1] / "alerts" / "github_push_rules.py"
)
RULES = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(RULES)

SINCE = "2026-12-07T10:00:00Z"
ALLOWED = {"elgogary"}


def push(event_id, pusher, ref="refs/heads/main", at="2026-12-07T11:00:00Z", head="h1", kind="PushEvent"):
	return {"id": event_id, "type": kind, "actor": {"login": pusher}, "created_at": at,
		"payload": {"ref": ref, "head": head, "before": "b0"}}


def run(events, by_github=()):
	return RULES.direct_pushes(events, "main", ALLOWED, SINCE, lambda sha: sha in by_github)


class DirectPushes(unittest.TestCase):
	def test_a_teammate_pushing_to_main_is_reported(self):
		found = run([push("1", "eslam459")])
		self.assertEqual([f["pusher"] for f in found], ["eslam459"])
		self.assertEqual(found[0]["head"], "h1")
		self.assertEqual(found[0]["before"], "b0")

	def test_the_owner_may_push_directly(self):
		self.assertEqual(run([push("1", "elgogary")]), [])

	def test_the_allow_list_ignores_case(self):
		self.assertEqual(run([push("1", "ElGogary")]), [])

	def test_a_bot_pusher_is_ignored(self):
		self.assertEqual(run([push("1", "dependabot[bot]")]), [])

	def test_a_merge_button_commit_is_not_direct_even_by_a_teammate(self):
		self.assertEqual(run([push("1", "MarcoMvher", head="merge1")], by_github={"merge1"}), [])

	def test_other_branches_other_event_types_and_old_events_are_ignored(self):
		events = [
			push("1", "eslam459", ref="refs/heads/before_enhance_map_v2"),
			push("2", "eslam459", kind="PullRequestEvent"),
			push("3", "eslam459", at="2026-12-07T09:59:59Z"),
		]
		self.assertEqual(run(events), [])

	def test_two_teammates_give_two_rows_in_the_order_given(self):
		found = run([push("1", "eslam459", head="a"), push("2", "MarcoMvher", head="b")])
		self.assertEqual([(f["id"], f["pusher"]) for f in found], [("1", "eslam459"), ("2", "MarcoMvher")])

	def test_the_commit_lookup_is_skipped_for_the_owner(self):
		calls = []
		RULES.direct_pushes([push("1", "elgogary")], "main", ALLOWED, SINCE, lambda sha: calls.append(sha) or False)
		self.assertEqual(calls, [])


class CountByPerson(unittest.TestCase):
	def test_counts_per_repo_branch_and_person_busiest_first(self):
		rows = [
			{"repo": "o/b", "branch": "main", "pusher": "marco"},
			{"repo": "o/a", "branch": "main", "pusher": "marco"},
			{"repo": "o/a", "branch": "main", "pusher": "marco"},
			{"repo": "o/a", "branch": "dev", "pusher": "ali"},
		]
		self.assertEqual(
			RULES.count_by_person(rows),
			[("o/a", "main", "marco", 2), ("o/a", "dev", "ali", 1), ("o/b", "main", "marco", 1)],
		)

	def test_no_rows_give_an_empty_table(self):
		self.assertEqual(RULES.count_by_person([]), [])


if __name__ == "__main__":
	unittest.main()
