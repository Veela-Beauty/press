"""Certificates of our own servers (not Press sites): mail the owner when renewal is failing (0.7.129).

Renewal starts 30 days before expiry, so under MIN_DAYS means it has been failing.
No frappe import at module level, so the decision logic tests without a bench.
"""

import socket
import ssl
import time

HOSTS = {
	"app.sanadeoi.mvpstorm.com": "hetzner-main",
	"hr.sandbox.sanadeoi.mvpstorm.com": "sandbox-1",
	"autodeploypanel.mvpstorm.com": "press-ctrl",
}
MIN_DAYS = 25


def days_left(host):
	"""Days until the certificate on host:443 expires, over strict TLS (an invalid one raises)."""
	context = ssl.create_default_context()
	with (
		socket.create_connection((host, 443), 10) as raw,
		context.wrap_socket(raw, server_hostname=host) as tls,
	):
		expires = ssl.cert_time_to_seconds(tls.getpeercert()["notAfter"])
	return int((expires - time.time()) // 86400)


def check_hosts(probe=days_left):
	"""[(host, server, days or None, problem or "")] for every host."""
	rows = []
	for host, server in HOSTS.items():
		try:
			days = probe(host)
			problem = f"expires in {days} days" if days < MIN_DAYS else ""
		except Exception as e:  # invalid certificate, no DNS, refused, timeout: all need a look
			days, problem = None, f"{type(e).__name__}: {e}"[:150]
		rows.append((host, server, days, problem))
	return rows


def check_own_server_certificates(doc_dict, rule) -> bool:
	"""Watch Tower Python Method. The rule has one candidate document, so this runs once per run."""
	rows = [row for row in check_hosts() if row[3]]
	if not rows:
		return False
	from ._helpers import should_send_alert

	if should_send_alert("own_server_certificates", "|".join(sorted(row[0] for row in rows))):
		note = f"Under {MIN_DAYS} days left, invalid or unreachable. Check the renewal on the server."
		_send(f"Certificate alert: {len(rows)} of our servers", note, rows)
	return True


def send_test():
	"""One mail marked TEST with every host and its days left. Run by hand with bench execute."""
	rows = check_hosts()
	sent = _send("TEST: our server certificates", "This is a TEST of the certificate alert.", rows)
	return {"sent": sent, "days_left": {host: days for host, _, days, _ in rows}}


def _send(subject, note, rows):
	from ..email_branding import send_alert_email, wrap_email
	from ._helpers import TABLE, esc, ts_now

	ts = ts_now()
	cells = "".join(
		f"<tr><td>{esc(host)}</td><td>{esc(server)}</td><td><b>{'unknown' if days is None else days}</b></td>"
		f"<td>{esc(problem or 'OK')}</td></tr>"
		for host, server, days, problem in rows
	)
	body = (
		f'<p>{note}</p><table {TABLE}><tr style="background:#f8fafc"><th>Host</th><th>Server</th>'
		f"<th>Days left</th><th>State</th></tr>{cells}</table>"
	)
	return send_alert_email(
		recipients=["eng.elgogary@gmail.com"],
		subject=f"{subject} - {ts}",
		immediate=True,
		message=wrap_email("Our server certificates", body, f"Press Infrastructure &bull; {ts}"),
	)
