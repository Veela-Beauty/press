import unittest
from unittest.mock import Mock, patch

import frappe

from press.press.doctype.team import press_role_bridge as bridge
from press.press.doctype.team.press_role_bridge import require_team_role_flag

OWNER = "owner@example.com"
MEMBER = "member@example.com"


def _raise(msg, exc=Exception):
	raise exc(msg)


class TestRequireTeamRoleFlag(unittest.TestCase):
	"""Pure-mock: no site, no DB. The dev toggles let the team owner through;
	every other gate (confidential, admin PIN) still needs a real role flag."""

	def _call(self, user, owner_passes, roles=(), role_rows=()):
		db = Mock()
		db.get_value.return_value = OWNER
		db.sql.return_value = list(role_rows)
		with (
			patch.object(frappe, "session", Mock(user=user)),
			patch.object(frappe, "get_roles", return_value=list(roles)),
			patch.object(frappe, "db", db),
			patch.object(frappe, "throw", side_effect=_raise),
		):
			require_team_role_flag("team1", "admin_access", owner_passes=owner_passes)
		return db

	def test_owner_passes_when_opted_in(self):
		db = self._call(OWNER, owner_passes=True)
		db.sql.assert_not_called()

	def test_owner_without_role_denied_by_default(self):
		with self.assertRaises(frappe.PermissionError):
			self._call(OWNER, owner_passes=False)

	def test_non_owner_without_role_denied_even_when_opted_in(self):
		with self.assertRaises(frappe.PermissionError):
			self._call(MEMBER, owner_passes=True)

	def test_member_with_role_flag_passes(self):
		self._call(MEMBER, owner_passes=False, role_rows=[("role1",)])

	def test_system_manager_passes(self):
		db = self._call(MEMBER, owner_passes=False, roles=["System Manager"])
		db.get_value.assert_not_called()


class _Doc(frappe._dict):
	def set(self, key, value):
		self[key] = value


class TestPerMemberRole(unittest.TestCase):
	"""DevOps L1 is one Press Role per developer (owner, 1 Dec 2026): two developers on two clients must not share one
	list of benches and sites. Pure mock: no site, no DB."""

	def _db(self, held=(), titled=None):
		db = Mock()
		db.sql.return_value = [frappe._dict(r) for r in held]
		db.get_value.return_value = titled
		return db

	def test_canonical_title_maps_a_member_title_back(self):
		self.assertEqual(bridge.canonical_title("DevOps L1 · islam@x.com"), "DevOps L1")
		self.assertEqual(bridge.canonical_title("DevOps L1"), "DevOps L1")
		self.assertEqual(bridge.canonical_title("Viewer"), "Viewer")
		self.assertEqual(bridge.canonical_title("OptiFlowERP Developer · x"), "OptiFlowERP Developer · x")

	def test_member_title_is_the_email(self):
		self.assertEqual(bridge._member_title("DevOps L1", "new@x.com"), "DevOps L1 · new@x.com")

	def test_own_role_is_the_one_listing_the_user(self):
		held = [{"name": "r-viewer", "title": "Viewer"}, {"name": "r-islam", "title": "DevOps L1"}]
		with patch.object(frappe, "db", self._db(held=held)):
			self.assertEqual(bridge._own_role("t", "DevOps L1", "islam@x.com"), "r-islam")

	def test_a_new_developer_never_gets_another_developers_role(self):
		db = self._db(held=[], titled=None)
		with patch.object(frappe, "db", db):
			self.assertIsNone(bridge._own_role("t", "DevOps L1", "new@x.com"))
		db.get_value.assert_called_once_with("Press Role", {"team": "t", "title": "DevOps L1 · new@x.com"}, "name")

	def test_a_returning_developer_gets_their_own_role_back(self):
		"""L1 -> L2 -> L1: the sync took them off their role; it stays titled with their email, with their list."""
		with patch.object(frappe, "db", self._db(held=[{"name": "r-l2", "title": "DevOps L2"}], titled="r-mine")):
			self.assertEqual(bridge._own_role("t", "DevOps L1", "dev@x.com"), "r-mine")

	def test_flags_are_checked_on_a_member_title(self):
		doc = _Doc(name="r-marco", title="DevOps L1 · marco@x.com", **{k: 1 for k in bridge.ROLE_TO_FLAGS["DevOps L1"]})
		with patch.object(bridge, "_is_bridge_disabled", return_value=False), patch.object(frappe, "logger", Mock()):
			bridge.validate_press_role_flags(doc)
		for flag, expected in bridge.ROLE_TO_FLAGS["DevOps L1"].items():
			self.assertEqual(int(bool(doc.get(flag))), int(bool(expected)), flag)
