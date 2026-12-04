"""Carry the Release Group's Sleep When Idle box into every bench's config.json.

The agent's bench_sleep cron reads sleep_when_idle from each bench's config. Bench merges the group's
bench_config into every bench it creates, so the flag lives there. It is written again on every save
because the dashboard's update_config rewrites bench_config with http_timeout only.
"""

from __future__ import annotations

import json

import frappe


def sync_sleep_flag(doc, method=None):
	config = json.loads(doc.bench_config or "{}")
	# Written as False once it was ever on: Bench merges with dict.update, so a dropped key would leave
	# True in the benches.
	if doc.sleep_when_idle or "sleep_when_idle" in config:
		config["sleep_when_idle"] = bool(doc.sleep_when_idle)
		doc.bench_config = json.dumps(config, indent=4)


def push_sleep_flag(doc, method=None):
	# A new group has no benches yet; they get the flag from bench_config when created.
	if not doc.flags.in_insert and doc.has_value_changed("sleep_when_idle"):
		frappe.enqueue_doc(doc.doctype, doc.name, "update_benches_config", enqueue_after_commit=True)
