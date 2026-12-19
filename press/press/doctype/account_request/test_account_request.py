# Copyright (c) 2021, Frappe and Contributors
# See license.txt

from __future__ import annotations

from unittest.mock import patch

import frappe
from frappe.tests.ui_test_helpers import create_test_user
from frappe.tests.utils import FrappeTestCase

from press.press.doctype.account_request.account_request import AccountRequest


def create_test_account_request(
	subdomain: str,
	email: str | None = None,
	erpnext: bool = True,
	creation=None,
	saas: bool = False,
	saas_app: str | None = None,
	product_trial: str | None = None,
):
	creation = creation or frappe.utils.now_datetime()
	email = email or frappe.mock("email")
	with patch.object(AccountRequest, "send_verification_email"):
		account_request = frappe.get_doc(
			{
				"doctype": "Account Request",
				"subdomain": subdomain,
				"email": email,
				"erpnext": erpnext,
				"saas": saas,
				"saas_app": saas_app,
				"product_trial": product_trial,
				"otp": "",
			}
		).insert(ignore_if_duplicate=True)
		account_request.db_set("creation", creation)
		account_request.reload()
		return account_request


class TestAccountRequest(FrappeTestCase):
	def test_bare(self):
		account_request = frappe.get_doc(
			{
				"doctype": "Account Request",
				"email": frappe.mock("email"),
			}
		)

		self.assertIsNotNone(account_request.insert())

	@patch("press.utils.disposable_emails.domains")
	def test_temporary_email_provider(self, domains):
		frappe.db.set_value("Press Settings", "Press Settings", "disallow_disposable_emails", 1)
		domain = frappe.mock("domain_name")
		domains.return_value = [domain]

		account_request = frappe.get_doc(
			{
				"doctype": "Account Request",
				"email": "hello@" + domain,
			}
		)

		with self.assertRaises(frappe.ValidationError):
			account_request.insert()
			domains.assert_called_once()

	def _as_press_admin(self) -> str:
		"""A logged-in user with only the self-service Press Admin role, no System Manager."""
		email = frappe.mock("email")
		create_test_user(email)
		user = frappe.get_doc("User", email)
		user.remove_roles(*frappe.get_all("Role", pluck="name"))
		user.add_roles("Press Admin")
		self.addCleanup(frappe.set_user, "Administrator")
		frappe.set_user(email)
		return email

	def test_a_press_admin_cannot_request_system_manager_for_someone_they_invite(self):
		requester = self._as_press_admin()
		account_request = frappe.get_doc(
			{
				"doctype": "Account Request",
				"email": frappe.mock("email"),
				"team": requester,
				"role": "System Manager",
			}
		)
		with self.assertRaises(frappe.PermissionError):
			account_request.insert()

	def test_a_press_admin_may_still_invite_a_press_member(self):
		requester = self._as_press_admin()
		account_request = frappe.get_doc(
			{
				"doctype": "Account Request",
				"email": frappe.mock("email"),
				"team": requester,
				"role": "Press Member",
			}
		)
		self.assertIsNotNone(account_request.insert())

	def test_a_system_manager_may_still_request_any_role(self):
		# Administrator (the default FrappeTestCase session user) is a System Manager.
		account_request = frappe.get_doc(
			{
				"doctype": "Account Request",
				"email": frappe.mock("email"),
				"role": "System Manager",
			}
		)
		self.assertIsNotNone(account_request.insert())
