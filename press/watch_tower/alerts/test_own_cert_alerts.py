"""Our servers' certificates (0.7.129): which host counts as a problem. No network, no database, no email.
Runs without a bench: cd press/watch_tower/alerts && python3 -m unittest test_own_cert_alerts"""

import importlib.util
import pathlib
import ssl
import unittest
from unittest.mock import patch

_spec = importlib.util.spec_from_file_location(
	"own_cert_alerts", pathlib.Path(__file__).with_name("own_cert_alerts.py")
)
certs = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(certs)


def problems(probe):
	return {host: problem for host, _, _, problem in certs.check_hosts(probe) if problem}


class TestOwnCertificates(unittest.TestCase):
	def test_the_limit_is_under_25_days(self):
		self.assertEqual(problems(lambda host: 25), {})
		self.assertEqual(problems(lambda host: 24), {host: "expires in 24 days" for host in certs.HOSTS})

	def test_an_invalid_or_unreachable_host_is_a_problem(self):
		for error in (ssl.SSLCertVerificationError("certificate has expired"), TimeoutError("timed out")):

			def probe(host, error=error):
				if host == "autodeploypanel.mvpstorm.com":
					raise error
				return 80

			self.assertEqual(list(problems(probe)), ["autodeploypanel.mvpstorm.com"])

	def test_all_healthy_means_no_match_and_no_mail(self):
		with (
			patch.object(certs, "check_hosts", lambda: [("h", "s", 80, "")]),
			patch.object(certs, "_send") as send,
		):
			self.assertFalse(certs.check_own_server_certificates({}, None))
		send.assert_not_called()


if __name__ == "__main__":
	unittest.main()
