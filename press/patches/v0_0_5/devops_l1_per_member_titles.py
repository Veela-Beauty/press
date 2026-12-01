"""Each developer's DevOps L1 role carries their email in its title (0.7.107, owner 1 Dec 2026: two developers on two
clients must not see each other's benches). A team's "DevOps L1" role holding one developer is renamed in place to
"DevOps L1 · <email>", so its members, benches, sites and docname stay. A role holding several is left shared and named
in the migrate output for a person to split. Idempotent.
"""

import frappe

from press.press.doctype.team.press_role_bridge import _member_title


def execute():
	for role in frappe.get_all("Press Role", {"title": "DevOps L1"}, ["name", "team"]):
		users = frappe.get_all("Press Role User", {"parent": role.name}, pluck="user")
		if len(users) == 1:
			frappe.db.set_value("Press Role", role.name, "title", _member_title("DevOps L1", users[0]), update_modified=False)
		elif len(users) > 1:
			print(f"devops_l1_per_member_titles: team {role.team} role {role.name} is shared by {len(users)}; split it by hand")
