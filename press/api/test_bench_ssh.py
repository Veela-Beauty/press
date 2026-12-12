# Copyright (c) 2026, Frappe and contributors
# For license information, please see license.txt
"""Bench SSH access API. Needs no bench and no site, and never opens a connection:

python3 press/api/test_bench_ssh.py
"""

import importlib.util
import json
import logging
import shlex
import subprocess
import sys
import types
import unittest
from pathlib import Path
from unittest.mock import patch


class Thrown(Exception):
	pass


def _stub_frappe():
	stub = types.ModuleType("frappe")

	def whitelist(methods=None, **kwargs):
		def mark(function):
			function.http_methods = methods
			return function

		return mark

	def only_for(role):
		if role not in stub.roles:
			raise PermissionError(role)

	def throw(message, *args, **kwargs):
		raise Thrown(message)

	def get_all(doctype, filters, fields=None, pluck=None):
		stub.queries.append(doctype)
		((field, want),) = filters.items()
		values = want[1] if isinstance(want, tuple) else [want]
		assert not isinstance(want, tuple) or want[0] == "in"
		rows = [row for row in stub.tables[doctype] if row[field] in values]
		return [row[pluck] for row in rows] if pluck else [{f: row[f] for f in fields} for row in rows]

	def logger(name):
		# at ERROR, as the live site hands it out
		made = logging.getLogger(f"stub-{name}")
		made.setLevel(logging.ERROR)
		return made

	stub.whitelist, stub.only_for, stub.throw, stub.get_all = whitelist, only_for, throw, get_all
	stub.logger, stub.session = logger, types.SimpleNamespace(user="admin@example.com")
	stub.log_error = lambda **kwargs: stub.errors.append(kwargs)
	return stub


def _load():
	"""The module by its path, against the stub; a bench's own frappe is put back afterwards."""
	stub = _stub_frappe()
	real = sys.modules.get("frappe")
	sys.modules["frappe"] = stub
	try:
		spec = importlib.util.spec_from_file_location(
			"bench_ssh_under_test", Path(__file__).with_name("bench_ssh.py")
		)
		module = importlib.util.module_from_spec(spec)
		spec.loader.exec_module(module)
	finally:
		if real is None:
			del sys.modules["frappe"]
		else:
			sys.modules["frappe"] = real
	return module, stub


api, frappe = _load()

HOST = "203.0.0.9"
KEY = "SHA256:AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdefg"
STATE = {
	"version": 1,
	"now": "2026-12-12T07:30:00+01:00",
	"door": {
		"on": True,
		"blocked_packets": 12,
		"blocked_since": "2026-12-12T06:35:00+01:00",
		"lists_age_days": 0,
	},
	"extras": [
		{
			"address": "185.213.154.30",
			"who": "Marco, VPN",
			"added": "2026-12-12T07:00:00+01:00",
			"expires": None,
		}
	],
	"signins": [],
	"proxy_signins": {"7": 1, "30": 2},
	"collecting_since": "2026-12-12T06:35:00+01:00",
}


def reply(stdout="", code=0, stderr=""):
	return subprocess.CompletedProcess(args=[], returncode=code, stdout=stdout, stderr=stderr)


class BenchSshCase(unittest.TestCase):
	def setUp(self):
		frappe.roles = {"System Manager"}
		frappe.conf = {"bench_ssh_gate_host": HOST}
		frappe.local = types.SimpleNamespace(request_ip="41.233.108.21")
		frappe.errors = []
		frappe.queries = []
		frappe.tables = {"User": [], "SSH Certificate": [], "Deleted Document": []}
		patcher = patch.object(api.subprocess, "run", return_value=reply("DONE added\n"))
		self.run_ssh = patcher.start()
		self.addCleanup(patcher.stop)

	def remote(self):
		"""The command as the server's shell reads it, and the local ssh arguments before it."""
		command = self.run_ssh.call_args[0][0]
		at = command.index("--")
		return shlex.split(" ".join(command[at + 2 :])), command[: at + 2]

	def state(self, **changes):
		self.run_ssh.return_value = reply(json.dumps({**STATE, **changes}))
		return api.get_state()

	def refused(self, function, *args):
		with self.assertRaises(Thrown) as caught:
			function(*args)
		return caught


class TestGate(BenchSshCase):
	def test_only_a_system_manager_passes_and_nothing_is_run_for_others(self):
		for roles in (set(), {"Press Admin", "Press Member"}, {"System User"}):
			frappe.roles = roles
			for call in (
				lambda: api.get_state(),
				lambda: api.add_address("185.213.154.30", "1d", "Marco"),
				lambda: api.remove_address("185.213.154.30"),
			):
				self.assertRaises(PermissionError, call)
		self.run_ssh.assert_not_called()

	def test_changes_are_post_only_and_the_read_is_get(self):
		self.assertEqual(api.get_state.http_methods, ["GET"])
		self.assertEqual(api.add_address.http_methods, ["POST"])
		self.assertEqual(api.remove_address.http_methods, ["POST"])

	def test_without_the_host_it_says_not_set_up_and_runs_nothing(self):
		for conf in ({}, {"bench_ssh_gate_host": "  "}):
			frappe.conf = conf
			self.assertEqual(api.get_state(), {"configured": False, "message": api.NOT_SET_UP})
			self.refused(api.add_address, "185.213.154.30", "1d", "Marco")
			self.refused(api.remove_address, "185.213.154.30")
		self.run_ssh.assert_not_called()


class TestCommand(BenchSshCase):
	def test_add_runs_strict_ssh_with_every_remote_argument_quoted(self):
		who = "Marco's VPN; rm -rf / $(id) `id`"
		api.add_address("185.213.154.30", "7d", who)
		remote, local = self.remote()
		self.assertEqual(remote, ["/usr/local/sbin/bench-geo", "add", "185.213.154.30", "7d", who])
		self.assertEqual(
			local,
			[
				"ssh",
				"-o",
				"BatchMode=yes",
				"-o",
				"StrictHostKeyChecking=yes",
				"-o",
				"ConnectTimeout=5",
				"--",
				f"root@{HOST}",
			],
		)
		options = self.run_ssh.call_args[1]
		self.assertEqual(options["timeout"], 40)
		self.assertNotIn("shell", options)

	def test_remove_and_show(self):
		api.remove_address("185.213.154.0/24")
		self.assertEqual(self.remote()[0], ["/usr/local/sbin/bench-geo", "remove", "185.213.154.0/24"])
		self.state()
		self.assertEqual(self.remote()[0], ["/usr/local/sbin/bench-ssh-state", "show"])
		self.assertEqual(self.run_ssh.call_args[1]["timeout"], 10)


class TestInput(BenchSshCase):
	def test_addresses_taken_in_their_short_form(self):
		for typed, sent in (
			("185.213.154.30", "185.213.154.30"),
			(" 185.213.154.30/32 ", "185.213.154.30"),
			("185.213.154.0/24", "185.213.154.0/24"),
			("41.33.0.0/16", "41.33.0.0/16"),
		):
			self.assertEqual(api.add_address(typed, "1d", "x")["address"], sent)

	def test_addresses_refused_before_anything_is_sent(self):
		for typed in (
			"",
			None,
			"abc",
			"185.213.154.300",
			"185.213.154",
			"185.213.154.30; reboot",
			"185.213.154.30\n10.0.0.1",
			"-o",
			"::1",
			"١٨٥.213.154.30",
			"185.213.154.0/33",
			"185.213.154.30/24",
			"41.0.0.0/15",
			"10.0.0.1",
			"100.64.0.1",
			"127.0.0.1",
			"172.16.5.5",
			"192.168.1.1",
			"224.0.0.1",
		):
			with self.subTest(typed=typed):
				self.refused(api.add_address, typed, "1d", "x")
				self.refused(api.remove_address, typed)
		self.run_ssh.assert_not_called()

	def test_a_range_with_host_bits_is_told_how_to_write_it(self):
		caught = self.refused(api.add_address, "185.213.154.30/24", "1d", "x")
		self.assertEqual(str(caught.exception), "Not a valid range. Write it as 185.213.154.0/24.")

	def test_duration_and_who(self):
		for duration in ("", "2d", "30d", "Never"):
			self.refused(api.add_address, "185.213.154.30", duration, "x")
		for who in ("", "   ", "\u00a0\u200f \t", None, "a" * 81, "bell\x07"):
			with self.subTest(who=who):
				self.refused(api.add_address, "185.213.154.30", "1d", who)
		self.run_ssh.assert_not_called()
		for duration in api.DURATIONS:
			api.add_address("185.213.154.30", duration, "a" * 80)

	def test_who_loses_direction_marks_and_keeps_one_plain_space_between_words(self):
		for typed, sent in (
			("\u200fماركو،\u00a0من\u200e الفندق\u061c", "ماركو، من الفندق"),  # noqa: RUF001
			("\u202aMarco\u202c \u2067Maher\u2069\u202e", "Marco Maher"),
			("  two\nlines\t and\u2028 \u202fthree ", "two lines and three"),
			("\u200f" + "a" * 80, "a" * 80),  # counted after cleaning
		):
			with self.subTest(typed=typed):
				api.add_address("185.213.154.30", "1d", typed)
				self.assertEqual(self.remote()[0][-1], sent)


class TestReplies(BenchSshCase):
	def test_covered_comes_from_the_note_and_not_from_what_was_typed(self):
		note = " (it was already allowed by a country, a server or another extra; this entry keeps it allowed on its own)"
		line = "DONE added 41.1.1.1 (6d 23h left, x), in the live set now"
		self.run_ssh.return_value = reply(
			f"WARNING the saved set could not be rewritten: run refresh\n{line}{note}\n"
		)
		self.assertTrue(api.add_address("41.1.1.1", "7d", "x")["covered"])
		self.run_ssh.return_value = reply(f"DONE added 41.1.1.1 (7d left, {note}), in the live set now\n")
		self.assertFalse(api.add_address("41.1.1.1", "7d", "x")["covered"])

	def test_a_refusal_shows_its_reason(self):
		self.run_ssh.return_value = reply(
			"STOP busy: another bench-geo command holds the lock: nothing changed\n", 1
		)
		caught = self.refused(api.remove_address, "185.213.154.30")
		self.assertEqual(
			str(caught.exception),
			"press-f1 refused: busy: another bench-geo command holds the lock: nothing changed",
		)
		self.run_ssh.return_value = reply(
			"STOP 95.216.141.38/32 is already allowed as a country or server entry, exactly: nothing changed\n",
			1,
		)
		caught = self.refused(api.add_address, "95.216.141.38", "7d", "Dev box")
		self.assertEqual(str(caught.exception), "This address is already allowed. Nothing to add.")

	def test_a_failed_change_never_shows_the_command_or_what_ssh_said(self):
		secret = f"ssh: connect to host {HOST} port 22: Connection refused"
		for failure in (
			reply("", 255, secret),
			reply("", 0),  # ended well but printed nothing
			subprocess.TimeoutExpired(["ssh", f"root@{HOST}"], 40),
			FileNotFoundError("ssh"),
		):
			with self.subTest(failure=failure):
				self.run_ssh.side_effect = [failure]
				frappe.errors = []
				with self.assertRaises(Thrown) as caught:
					api.add_address("185.213.154.30", "1d", "x")
				self.assertEqual(str(caught.exception), api.NOT_CONFIRMED)
				# no chained error: its traceback would hold the command line
				self.assertIsNone(caught.exception.__context__)
				self.assertEqual([e["defer_insert"] for e in frappe.errors], [True])

	def test_a_failed_read_is_answered_as_data(self):
		# a 502 page from the proxy and a refusal both look like errors to the browser: only an answer may say
		# "this person can see the page, press-f1 is the problem"
		for failure, message in (
			(reply("", 255, f"ssh: connect to host {HOST}"), api.READ_FAILED),
			(reply("STOP no state yet", 1), api.READ_FAILED),
			(subprocess.TimeoutExpired(["ssh", f"root@{HOST}"], 10), api.READ_FAILED),
			(FileNotFoundError("ssh"), api.READ_FAILED),
			(reply("", 0), api.UNREADABLE),
			(reply("[]"), api.UNREADABLE),
			(reply(json.dumps({**STATE, "version": 2})), api.UNREADABLE),
			(reply(json.dumps({**STATE, "door": None})), api.UNREADABLE),
			(reply(json.dumps({**STATE, "extras": None})), api.UNREADABLE),
			(reply(json.dumps({**STATE, "signins": ["x"]})), api.UNREADABLE),
		):
			with self.subTest(failure=failure):
				self.run_ssh.side_effect = [failure]
				frappe.errors = []
				self.assertEqual(api.get_state(), {"configured": True, "error": message})
				self.assertEqual([e["defer_insert"] for e in frappe.errors], [True])


class TestChangeLog(BenchSshCase):
	def test_who_added_and_removed_is_written_although_the_site_logs_errors_only(self):
		with self.assertLogs("stub-bench_ssh", level="INFO") as written:
			api.add_address("185.213.154.30", "7d", "Marco")
			api.remove_address("185.213.154.30")
		self.assertEqual(
			[record.getMessage() for record in written.records],
			[
				"added 185.213.154.30 for 7d by admin@example.com",
				"removed 185.213.154.30 by admin@example.com",
			],
		)

	def test_nothing_is_logged_as_done_when_it_was_refused(self):
		self.run_ssh.return_value = reply("STOP busy: nothing changed", 1)
		with patch.object(logging.Logger, "info") as info:
			self.refused(api.add_address, "185.213.154.30", "7d", "Marco")
			self.refused(api.remove_address, "185.213.154.30")
		info.assert_not_called()


class TestState(BenchSshCase):
	def signin(self, key_id=None, fingerprint=KEY):
		return {
			"time": "2026-12-12T07:00:00+01:00",
			"key_id": key_id,
			"fingerprint": fingerprint,
			"bench": "bench-0017-000006-f1",
			"address": "41.0.0.1",
		}

	def people(self, *signins):
		return [row["person"] for row in self.state(signins=list(signins))["signins"]]

	def issue(self, user, fingerprint=KEY, deleted=False):
		# Press stores the fingerprint with base64 padding and without the "SHA256:" that sshd writes
		record = {"ssh_fingerprint": fingerprint.removeprefix("SHA256:") + "=", "user": user}
		if deleted:
			row = {"deleted_doctype": "SSH Certificate", "data": json.dumps(record)}
			frappe.tables["Deleted Document"].append(row)
		else:
			frappe.tables["SSH Certificate"].append(record)

	def test_a_certificate_press_issued_is_shown_with_the_persons_name(self):
		frappe.tables["User"] = [
			{"name": "islam@example.com", "full_name": "Islam Hassan"},
			{"name": "bare@example.com", "full_name": None},
		]
		self.issue("islam@example.com")
		self.issue("bare@example.com", "SHA256:" + "b" * 43)
		self.assertEqual(
			self.people(
				self.signin("islam@example.com"), self.signin("bare@example.com", "SHA256:" + "b" * 43)
			),
			["Islam Hassan", "bare@example.com"],
		)
		# one query for all the certificates; the deleted records are not read when nothing is missing
		self.assertEqual(frappe.queries, ["SSH Certificate", "User"])

	def test_a_certificate_whose_record_was_deleted_still_counts(self):
		self.issue("a@example.com")
		self.issue("a@example.com", "SHA256:" + "d" * 43, deleted=True)
		self.issue("a@example.com", "SHA256:" + "e" * 43, deleted=True)
		signins = [self.signin("a@example.com", "SHA256:" + c * 43) for c in "dede"]
		self.assertEqual(self.people(self.signin("a@example.com"), *signins), ["a@example.com"] * 5)
		self.assertEqual(frappe.queries, ["SSH Certificate", "Deleted Document", "User"])

	def test_a_line_press_did_not_issue_is_dropped_and_counted_in_the_log(self):
		self.issue("a@example.com")
		self.issue("b@example.com", "SHA256:" + "b" * 43)
		self.issue("gone@example.com", "SHA256:" + "d" * 43, deleted=True)
		frappe.tables["Deleted Document"].append(
			{"deleted_doctype": "User SSH Key", "data": json.dumps({"ssh_fingerprint": "x", "user": "a"})}
		)
		forged = (
			self.signin("a@example.com", "SHA256:" + "z" * 43),  # a fingerprint Press never signed
			self.signin("b@example.com"),  # a real fingerprint under someone else's ID
			self.signin("a@example.com", "SHA256:" + "d" * 43),  # the same, from a deleted record
			self.signin(None),
			self.signin("a@example.com", None),
		)
		with self.assertLogs("stub-bench_ssh", level="WARNING") as written:
			self.assertEqual(self.people(*forged, self.signin("a@example.com")), ["a@example.com"])
		self.assertEqual(
			[record.getMessage() for record in written.records],
			["5 sign-in lines match no certificate Press issued: not shown"],
		)

	def test_only_the_shown_fields_go_to_the_browser(self):
		self.issue("x@example.com")
		out = self.state(signins=[self.signin("x@example.com")], something="else")
		self.assertEqual(sorted(out["signins"][0]), ["address", "bench", "person", "time"])
		self.assertNotIn("something", out)
		self.assertEqual(out["extras"], STATE["extras"])
		self.assertEqual(out["proxy_signins"], {"7": 1, "30": 2})

	def test_my_address_only_when_public_ipv4(self):
		self.assertEqual(self.state()["my_address"], "41.233.108.21")
		for ip in (
			"10.0.0.5",
			"127.0.0.1",
			"192.168.1.4",
			"100.100.1.1",
			"2a01:4f9::1",
			"::ffff:41.1.1.1",
			"",
			"junk",
			None,
		):
			with self.subTest(ip=ip):
				frappe.local.request_ip = ip
				self.assertIsNone(self.state()["my_address"])


if __name__ == "__main__":
	unittest.main()
