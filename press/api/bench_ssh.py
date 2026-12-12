# Copyright (c) 2026, Frappe and contributors
# For license information, please see license.txt
"""Bench SSH access: the country door in front of the bench SSH ports of our app server (sanadeoi-infra
press-f1/bench-geo). The read is `bench-ssh-state show`, a change is `bench-geo add|remove`, both over SSH as root.

System Manager only. The server's address comes from site config `bench_ssh_gate_host`, with no default here.
The sign-in rows come from log files that developers can write to: they help, they are not proof.
"""

from __future__ import annotations

import ipaddress
import json
import re
import shlex
import subprocess

import frappe

HOST_KEY = "bench_ssh_gate_host"
STATE_COMMAND = ("/usr/local/sbin/bench-ssh-state", "show")
GATE_COMMAND = "/usr/local/sbin/bench-geo"
SSH = ("ssh", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes", "-o", "ConnectTimeout=5")
READ_TIMEOUT = 10
WRITE_TIMEOUT = 40  # bench-geo itself can wait 20 s for its lock
DURATIONS = ("1h", "1d", "7d", "21d", "never")
ADDRESS_FORM = re.compile(r"[0-9]{1,3}(\.[0-9]{1,3}){3}(/[0-9]{1,2})?")
# the invisible marks that come with text copied from right-to-left chats
DIRECTION_MARKS = re.compile("[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]")
# what bench-geo refuses as private or reserved
NOT_PUBLIC = tuple(
	ipaddress.IPv4Network(n)
	for n in (
		"0.0.0.0/8",
		"10.0.0.0/8",
		"100.64.0.0/10",
		"127.0.0.0/8",
		"169.254.0.0/16",
		"172.16.0.0/12",
		"192.0.0.0/24",
		"192.0.2.0/24",
		"192.168.0.0/16",
		"198.18.0.0/15",
		"198.51.100.0/24",
		"203.0.113.0/24",
		"224.0.0.0/3",
	)
)

NOT_SET_UP = f"Not set up: {HOST_KEY} is missing from the site config."
NOT_VALID = "Not a valid address. Use 185.213.154.30 or 185.213.154.0/24."
READ_FAILED = "Could not read press-f1."
UNREADABLE = "press-f1 sent a reply this page cannot read."
NOT_CONFIRMED = "press-f1 did not confirm the change. Check the list before trying again."


@frappe.whitelist(methods=["GET"])
def get_state() -> dict:
	frappe.only_for("System Manager")
	if not _host():
		return {"configured": False, "message": NOT_SET_UP}
	state, problem = _read_state()
	if problem:
		# as data, not as an error: the page shows its switch only to someone this call has answered
		return {"configured": True, "error": problem}
	return {
		"configured": True,
		"now": state.get("now"),
		"door": state["door"],
		"extras": state["extras"],
		"signins": _with_people(_issued(state["signins"])),
		"proxy_signins": state.get("proxy_signins") or {},
		"collecting_since": state.get("collecting_since"),
		"my_address": _my_address(),
	}


@frappe.whitelist(methods=["POST"])
def add_address(address: str, duration: str, who: str) -> dict:
	"""Let one address or range in. Adding a listed address again renews its time."""
	frappe.only_for("System Manager")
	_require_host()
	address = _address(address)
	if duration not in DURATIONS:
		frappe.throw("Choose how long the address stays: 1 hour, 1 day, 7 days, 21 days or never.")
	# every kind of space becomes one plain space
	who = " ".join(DIRECTION_MARKS.sub("", str(who or "")).split())
	if not 1 <= len(who) <= 80 or not who.isprintable():  # bench-geo keeps 80
		frappe.throw("Say who this is and why, in 1 to 80 characters.")
	done = _change("add", address, duration, who)
	_log().info(f"added {address} for {duration} by {frappe.session.user}")
	# the end of bench-geo's note, so nothing typed in "who" can look like it
	return {"address": address, "covered": done.endswith("this entry keeps it allowed on its own)")}


@frappe.whitelist(methods=["POST"])
def remove_address(address: str) -> dict:
	frappe.only_for("System Manager")
	_require_host()
	address = _address(address)
	_change("remove", address)
	_log().info(f"removed {address} by {frappe.session.user}")
	return {"address": address}


def _host() -> str:
	return str(frappe.conf.get(HOST_KEY) or "").strip()


def _require_host() -> None:
	if not _host():
		frappe.throw(NOT_SET_UP)


def _address(value) -> str:
	"""A public IPv4 address, or a range no wider than /16, in the short form the list shows."""
	text = str(value or "").strip()
	if not ADDRESS_FORM.fullmatch(text):
		frappe.throw(NOT_VALID)
	try:
		network = ipaddress.IPv4Network(text, strict=False)
	except ValueError:
		frappe.throw(NOT_VALID)
	if "/" in text and text.split("/")[0] != str(network.network_address):
		frappe.throw(f"Not a valid range. Write it as {network}.")
	if network.prefixlen < 16:
		frappe.throw("This address range is wider than /16. Use /16 or narrower.")
	if any(network.overlaps(private) for private in NOT_PUBLIC):
		frappe.throw("This address is private or reserved. Only public addresses can be added.")
	return str(network.network_address) if network.prefixlen == 32 else str(network)


def _log():
	logger = frappe.logger("bench_ssh")
	logger.setLevel("INFO")  # the live site writes errors only
	return logger


def _run(arguments: tuple, timeout: int) -> tuple[subprocess.CompletedProcess | None, str]:
	"""One command on the server: the finished process, or why there is none. Nothing is raised from here, so no
	chained traceback can carry the command line to the screen."""
	command = [*SSH, "--", f"root@{_host()}", *(shlex.quote(a) for a in arguments)]
	try:
		done = subprocess.run(
			command,
			stdin=subprocess.DEVNULL,
			capture_output=True,
			encoding="utf-8",
			errors="replace",
			timeout=timeout,
			check=False,
		)
	except subprocess.TimeoutExpired:
		return None, f"no answer in {timeout} seconds"
	except OSError as error:
		return None, f"ssh did not start: {error}"
	return done, ""


def _record(detail: str) -> None:
	# deferred: a read, and a failed change, are rolled back, and the Error Log row must stay
	frappe.log_error(title="Bench SSH access", message=detail, defer_insert=True)


def _fail(message: str, detail: str) -> None:
	_record(detail)
	frappe.throw(message)


def _read_state() -> tuple[dict | None, str]:
	"""The state, or the sentence for the screen saying why there is none."""
	done, why = _run(STATE_COMMAND, READ_TIMEOUT)
	if done is None or done.returncode:
		_record(why or f"show ended with {done.returncode}: {(done.stderr or done.stdout)[-500:]}")
		return None, READ_FAILED
	try:
		state = json.loads(done.stdout)
	except ValueError:
		state = None
	if not (
		isinstance(state, dict)
		and state.get("version") == 1
		and isinstance(state.get("door"), dict)
		and all(
			isinstance(state.get(key), list) and all(isinstance(row, dict) for row in state[key])
			for key in ("extras", "signins")
		)
	):
		_record(f"show printed: {done.stdout[:500]}")
		return None, UNREADABLE
	return state, ""


def _change(*arguments: str) -> str:
	"""Run one bench-geo change and return its DONE line."""
	done, why = _run((GATE_COMMAND, *arguments), WRITE_TIMEOUT)
	if done is None:
		_fail(NOT_CONFIRMED, why)
	lines = done.stdout.splitlines()
	refusal = next((line[5:] for line in lines if line.startswith("STOP ")), None)
	if refusal is not None:
		if "is already allowed as a country or server entry" in refusal:
			frappe.throw("This address is already allowed. Nothing to add.")
		frappe.throw(f"press-f1 refused: {refusal}")
	line = next((line for line in lines if line.startswith("DONE ")), None)
	if done.returncode or line is None:
		_fail(
			NOT_CONFIRMED,
			f"{arguments[0]} ended with {done.returncode}: {(done.stderr or done.stdout)[-500:]}",
		)
	return line


def _bare(fingerprint) -> str:
	return str(fingerprint or "").removeprefix("SHA256:").rstrip("=")


def _rows(doctype: str, field: str, values: set, fields: list) -> list:
	return frappe.get_all(doctype, filters={field: ("in", sorted(values))}, fields=fields) if values else []


def _issued(signins: list) -> list:
	"""Only the sign-ins made with a certificate Press issued to that person: the key's fingerprint and the certificate
	ID together. Text that merely looks like a sign-in line has no such pair."""
	pairs = [(_bare(row.get("fingerprint")), str(row.get("key_id") or "")) for row in signins]
	wanted = {(fingerprint, user) for fingerprint, user in pairs if fingerprint and user}
	# a certificate record holds the fingerprint with its base64 padding, sshd writes it without
	stored = {fingerprint + "=" for fingerprint, _ in wanted}
	records = _rows("SSH Certificate", "ssh_fingerprint", stored, ["ssh_fingerprint", "user"])
	found = {(_bare(record["ssh_fingerprint"]), record["user"]) for record in records}
	if wanted - found:
		# removing a key deletes its certificate records, and the sign-ins made with them stay true
		for data in frappe.get_all(
			"Deleted Document", filters={"deleted_doctype": "SSH Certificate"}, pluck="data"
		):
			record = json.loads(data)
			found.add((_bare(record.get("ssh_fingerprint")), record.get("user")))
	kept = [row for row, pair in zip(signins, pairs, strict=True) if pair in wanted & found]
	if len(kept) < len(signins):
		_log().warning(
			f"{len(signins) - len(kept)} sign-in lines match no certificate Press issued: not shown"
		)
	return kept


def _with_people(signins: list) -> list:
	"""Each sign-in with the person's name: Press signs a bench certificate with the user's name as its ID."""
	users = {str(row["key_id"]) for row in signins}
	names = {u["name"]: u["full_name"] for u in _rows("User", "name", users, ["name", "full_name"])}
	return [
		{
			"time": row.get("time"),
			"person": names.get(str(row["key_id"])) or str(row["key_id"]),
			"bench": row.get("bench"),
			"address": row.get("address"),
		}
		for row in signins
	]


def _my_address() -> str | None:
	"""The address the page was opened from, only when it is public IPv4. Our nginx overwrites X-Forwarded-For with the
	connecting address, so Frappe's request_ip is the caller's own."""
	try:
		address = ipaddress.IPv4Address(str(getattr(frappe.local, "request_ip", "") or ""))
	except ValueError:
		return None
	return None if any(address in private for private in NOT_PUBLIC) else str(address)
