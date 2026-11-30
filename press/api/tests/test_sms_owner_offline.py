"""Offline tests for the SMS owner rule (0.7.93): the pages list every team's sites and costs, so a Press role inside one
team is not enough; the global System Manager role is needed too.

Runs without a bench: is_platform_owner and _only_owner are lifted out of press/api/messaging.py and run against a stand-in
frappe. Run from the repo root: python3 press/api/tests/test_sms_owner_offline.py
Inside a bench, where the real frappe is importable, these tests skip themselves.
"""

import ast
import pathlib
import types
import unittest

try:
	import frappe  # noqa: F401

	REAL_FRAPPE = True
except ImportError:
	REAL_FRAPPE = False

MESSAGING = pathlib.Path(__file__).resolve().parents[1] / "messaging.py"


class Thrown(Exception):
	pass


class Denied(Exception):
	pass


def load(system_user, roles, admin_in_a_team, user="someone@example.com"):
	source = MESSAGING.read_text(encoding="utf-8")
	wanted = {"_is_system_user", "is_platform_owner", "_only_owner"}  # the selected team is never read
	nodes = [n for n in ast.parse(source).body if isinstance(n, ast.FunctionDef) and n.name in wanted]
	assert {n.name for n in nodes} == wanted
	fake = types.SimpleNamespace(
		PermissionError=Denied,
		get_roles=lambda: roles,
		_=lambda text: text,
		session=types.SimpleNamespace(user=user),
		db=types.SimpleNamespace(
			get_value=lambda *a, **k: "System User" if system_user else "Website User",
			exists=lambda doctype, filters: bool(admin_in_a_team) and filters.get("press_role") == "Platform Admin",
		),
	)

	def throw(message, exc=None):
		raise (exc or Thrown)(message)

	fake.throw = throw
	scope = {"frappe": fake}
	exec(compile(ast.Module(body=nodes, type_ignores=[]), str(MESSAGING), "exec"), scope)
	return scope


@unittest.skipIf(REAL_FRAPPE, "the real frappe is importable here: the bench runs the real tests")
class SmsOwnerRule(unittest.TestCase):
	def test_the_platform_owner_passes(self):
		scope = load(True, ["System Manager", "All"], True)
		self.assertTrue(scope["is_platform_owner"]())
		scope["_only_owner"]()

	def test_a_platform_admin_inside_one_team_without_system_manager_is_refused(self):
		scope = load(True, ["All", "Desk User"], True)
		self.assertFalse(scope["is_platform_owner"]())
		with self.assertRaises(Denied):
			scope["_only_owner"]()

	def test_a_system_manager_who_is_platform_admin_in_no_team_is_refused(self):
		self.assertFalse(load(True, ["System Manager"], False)["is_platform_owner"]())

	def test_the_owner_passes_whichever_team_is_selected(self):
		# Viewer in the selected team, Platform Admin in another: the answer reads the memberships, not the picker
		scope = load(True, ["System Manager", "All"], True, user="owner@example.com")
		self.assertTrue(scope["is_platform_owner"]())

	def test_administrator_passes_with_no_team_row(self):
		self.assertTrue(load(True, ["System Manager"], False, user="Administrator")["is_platform_owner"]())

	def test_a_website_user_is_refused_whatever_their_roles(self):
		self.assertFalse(load(False, ["System Manager"], True)["is_platform_owner"]())

	def test_the_refusal_carries_the_plain_message_not_a_server_error(self):
		scope = load(True, ["All"], False)
		with self.assertRaises(Denied) as caught:
			scope["_only_owner"]()
		self.assertEqual(str(caught.exception), "Only the Platform Admin sees SMS costs and providers.")


if __name__ == "__main__":
	unittest.main()
