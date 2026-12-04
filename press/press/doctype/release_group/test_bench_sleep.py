from __future__ import annotations

import json
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

from press.press.doctype.release_group import bench_sleep


class FakeGroup:
	doctype = "Release Group"
	name = "bench-0001"

	def __init__(self, sleep_when_idle, bench_config="{}", changed=True, in_insert=False):
		self.sleep_when_idle = sleep_when_idle
		self.bench_config = bench_config
		self.changed = changed
		self.flags = SimpleNamespace(in_insert=in_insert)

	def has_value_changed(self, fieldname):
		return self.changed and fieldname == "sleep_when_idle"


class TestBenchSleep(TestCase):
	def test_ticked_box_survives_the_dashboard_rewrite(self):
		# update_config_in_release_group leaves bench_config as {"http_timeout": n} before saving.
		doc = FakeGroup(1, json.dumps({"http_timeout": 300}))
		bench_sleep.sync_sleep_flag(doc)
		self.assertEqual(json.loads(doc.bench_config), {"http_timeout": 300, "sleep_when_idle": True})

	def test_unticked_box_is_written_false_once_it_was_on(self):
		doc = FakeGroup(0, json.dumps({"sleep_when_idle": True}))
		bench_sleep.sync_sleep_flag(doc)
		self.assertIs(json.loads(doc.bench_config)["sleep_when_idle"], False)

	def test_never_used_leaves_bench_config_alone(self):
		doc = FakeGroup(0, "")
		bench_sleep.sync_sleep_flag(doc)
		self.assertEqual(doc.bench_config, "")

	def test_only_a_change_pushes_to_the_benches(self):
		with patch.object(bench_sleep.frappe, "enqueue_doc") as enqueue:
			bench_sleep.push_sleep_flag(FakeGroup(1))
			bench_sleep.push_sleep_flag(FakeGroup(1, changed=False))
			bench_sleep.push_sleep_flag(FakeGroup(1, in_insert=True))
		enqueue.assert_called_once_with(
			"Release Group", "bench-0001", "update_benches_config", enqueue_after_commit=True
		)
