# Copyright (c) 2026, Frappe and contributors
# For license information, please see license.txt
from __future__ import annotations

from unittest.mock import MagicMock, patch

import frappe
from frappe.tests.utils import FrappeTestCase


class TestManagedHost(FrappeTestCase):
	def setUp(self):
		frappe.set_user("Administrator")

	def test_create_and_required_fields(self):
		doc = frappe.get_doc(
			{
				"doctype": "Managed Host",
				"host_name": "test-docker-1",
				"ssh_host": "10.0.0.9",
				"ssh_user": "sanad",
				"server_type": "docker",
			}
		).insert()
		self.assertEqual(doc.ssh_port, 22)
		self.assertEqual(doc.status, "Pending")
		self.assertEqual(doc.host_principal, "test-docker-1")
		doc.delete()


	def test_rejects_unsafe_host_name(self):
		with self.assertRaises(frappe.ValidationError):
			frappe.get_doc({"doctype": "Managed Host", "host_name": "bad name!", "ssh_host": "10.0.0.1", "ssh_user": "x", "server_type": "docker"}).insert()

	def test_rejects_dash_ssh_user(self):
		with self.assertRaises(frappe.ValidationError):
			frappe.get_doc({
				"doctype": "Managed Host",
				"host_name": "veela-dashuser",
				"ssh_host": "10.0.0.9",
				"ssh_user": "-oProxyCommand=x",
				"server_type": "docker",
			}).insert()

	def test_rejects_bad_port(self):
		with self.assertRaises(frappe.ValidationError):
			frappe.get_doc({
				"doctype": "Managed Host",
				"host_name": "veela-badport",
				"ssh_host": "10.0.0.9",
				"ssh_user": "sanad",
				"ssh_port": 70000,
				"server_type": "docker",
			}).insert()


class TestAudit(FrappeTestCase):
	def setUp(self):
		frappe.set_user("Administrator")

	def test_log_infra_action_creates_row(self):
		from press.infra.adapters.base import log_infra_action

		log_infra_action(host="host-x", unit="redis-queue", action="restart", outcome="success")
		row = frappe.get_last_doc("Infra Action Log")
		self.assertEqual(row.host, "host-x")
		self.assertEqual(row.action, "restart")
		self.assertEqual(row.outcome, "success")
		self.assertEqual(row.actor, "Administrator")
		frappe.delete_doc("Infra Action Log", row.name)
		frappe.db.commit()

	def test_actor_is_the_acting_user(self):
		from press.infra.adapters.base import log_infra_action

		frappe.set_user("Guest")
		try:
			log_infra_action(host="h2", unit="u2", action="stop", outcome="success")
			row = frappe.get_last_doc("Infra Action Log")
			self.assertEqual(row.actor, "Guest")
		finally:
			frappe.set_user("Administrator")
		frappe.delete_doc("Infra Action Log", row.name)
		frappe.db.commit()

	def test_failed_outcome_survives_rollback(self):
		from press.infra.adapters.base import log_infra_action

		log_infra_action(host="h3", unit="u3", action="kill", outcome="error", detail="boom")
		name = frappe.get_last_doc("Infra Action Log").name
		frappe.db.rollback()
		self.assertTrue(frappe.db.exists("Infra Action Log", name))  # durable
		frappe.delete_doc("Infra Action Log", name)
		frappe.db.commit()


class TestSshCa(FrappeTestCase):
	def test_sign_cert_uses_principal_and_ttl(self):
		from press.infra import ssh_ca

		calls = {}

		def fake_run(cmd, **kw):
			calls["cmd"] = cmd
			return MagicMock(returncode=0, stderr="")

		with patch.object(ssh_ca, "_ca_private_key", return_value="/tmp/fake-ca"), patch.object(
			ssh_ca.subprocess, "run", side_effect=fake_run
		):
			cert = ssh_ca.sign_cert(principal="client-prod-1", pubkey_path="/tmp/k.pub")

		joined = " ".join(calls["cmd"])
		self.assertIn("-n client-prod-1", joined)
		self.assertIn("-V +8h", joined)
		self.assertTrue(cert.endswith("-cert.pub"))


class TestAdapterFactory(FrappeTestCase):
	def test_factory_routes_by_type(self):
		from press.infra.adapters import base
		from press.infra.adapters.ssh_docker import SshDockerAdapter
		from press.infra.adapters.ssh_plain import SshPlainAdapter

		dh = frappe._dict(server_type="docker")
		ph = frappe._dict(server_type="plain")
		self.assertIsInstance(base.get_adapter(dh), SshDockerAdapter)
		self.assertIsInstance(base.get_adapter(ph), SshPlainAdapter)

	def test_factory_rejects_unknown(self):
		from press.infra.adapters import base

		with self.assertRaises(frappe.ValidationError):
			base.get_adapter(frappe._dict(server_type="quantum"))


class TestSshPlain(FrappeTestCase):
	def test_enumerate_parses_systemctl_and_df(self):
		from press.infra.adapters.ssh_plain import SshPlainAdapter

		host = frappe._dict(host_name="storage-1", ssh_host="10.0.0.5", ssh_user="sanad", ssh_port=22, server_type="plain")
		systemctl_out = "sshd.service loaded active running\nborgmatic.timer loaded active waiting\nfail2ban.service loaded failed failed"
		# enumerate now issues ONE compound _ssh call; output is marker-joined
		combined = systemctl_out + "\n##B##\n13\n##B##\n8\n##B##\n3"
		ad = SshPlainAdapter()
		with patch.object(ad, "_ssh", return_value=combined):
			out = ad.enumerate(host)

		names = {u["name"] for u in out["units"]}
		self.assertIn("sshd.service", names)
		failed = next(u for u in out["units"] if u["name"] == "fail2ban.service")
		self.assertEqual(failed["state"], "down")  # failed -> down
		self.assertEqual(out["metrics"]["disk"], 13)

	def test_enumerate_unreachable_host_is_empty(self):
		from press.infra.adapters.ssh_plain import SshPlainAdapter

		host = frappe._dict(host_name="storage-1", ssh_host="10.0.0.5", ssh_user="sanad", ssh_port=22, server_type="plain")
		ad = SshPlainAdapter()
		# unreachable host -> _ssh returns empty stdout for every probe
		with patch.object(ad, "_ssh", return_value=""):
			out = ad.enumerate(host)

		self.assertEqual(out["units"], [])
		self.assertEqual(out["metrics"], {"cpu": 0, "mem": 0, "disk": 0, "req": 0})


class TestSshDocker(FrappeTestCase):
	def _host(self):
		return frappe._dict(host_name="acc-1", ssh_host="10.0.0.7", ssh_user="sanad", ssh_port=22, proxy_port=2375, server_type="docker")

	def test_enumerate_maps_containers(self):
		from press.infra.adapters.ssh_docker import SshDockerAdapter

		api_list = [
			{"Id": "a" * 64, "Names": ["/eltarak-frontend"], "Image": "erpnext15:latest", "State": "running", "Status": "Up 3 days"},
			{"Id": "b" * 64, "Names": ["/eltarak-configurator"], "Image": "erpnext15:latest", "State": "exited", "Status": "Exited (2) 1h ago"},
		]
		ad = SshDockerAdapter()
		with patch.object(ad, "_api", return_value=api_list):
			out = ad.enumerate(self._host())

		names = {u["name"] for u in out["units"]}
		self.assertIn("eltarak-frontend", names)
		cfg = next(u for u in out["units"] if u["name"] == "eltarak-configurator")
		self.assertEqual(cfg["state"], "exit2")  # exited code 2
		self.assertEqual(cfg["kind"], "container")

	def test_map_fields_keeps_only_the_map_labels(self):
		from press.infra.adapters.ssh_docker import map_fields

		c = {
			"Labels": {
				"com.docker.compose.project": "netbox",
				"com.docker.compose.service": "netbox",
				"com.docker.compose.project.working_dir": "/opt/netbox",
				"com.docker.compose.depends_on": "postgres:service_healthy:false,redis:service_started:false",
				"traefik.http.routers.nb.rule": "Host(`netbox.example.com`) || Host(`nb.example.com`)",
				"traefik.http.middlewares.auth.basicauth.users": "admin:$apr1$secret-hash",
				"com.docker.compose.config-hash": "abc",
			},
			"Ports": [
				{"IP": "127.0.0.1", "PrivatePort": 8080, "PublicPort": 8000, "Type": "tcp"},
				{"IP": "0.0.0.0", "PrivatePort": 443, "PublicPort": 443, "Type": "tcp"},
				{"IP": "::", "PrivatePort": 443, "PublicPort": 443, "Type": "tcp"},
				{"PrivatePort": 5432, "Type": "tcp"},
			],
			"NetworkSettings": {"Networks": {"netbox_default": {}, "traefik_default": {}}},
		}
		out = map_fields(c)
		self.assertEqual(out["stack"], "netbox")
		self.assertEqual(out["folder"], "/opt/netbox")
		self.assertEqual(out["needs"], ["postgres", "redis"])
		self.assertEqual(out["networks"], ["netbox_default", "traefik_default"])
		self.assertEqual(out["published"], ["0.0.0.0:443->443/tcp", "127.0.0.1:8000->8080/tcp"])
		self.assertEqual(out["inside"], ["5432/tcp"])
		self.assertEqual(out["web"], ["nb.example.com", "netbox.example.com"])
		self.assertNotIn("secret-hash", repr(out))

	def test_map_fields_joins_port_runs_and_keeps_only_plain_hosts(self):
		from press.infra.adapters.ssh_docker import map_fields

		rtp = [{"IP": "0.0.0.0", "PrivatePort": n, "PublicPort": n, "Type": "udp"} for n in range(10000, 20001)]
		c = {
			"Labels": {
				"traefik.http.routers.a.rule": "Host(`a.example.com`, `b.example.com`) && !Host(`skip.example.com`)",
				"traefik.http.routers.b.rule": "Host(`/evil.com`) || Host(`x.com@evil.com`) || HostRegexp(`{s:[a-z]+}.c.com`)",
			},
			"Ports": [*rtp, {"PrivatePort": 5060, "Type": "udp"}, {"PrivatePort": 5061, "Type": "udp"}],
		}
		out = map_fields(c)
		self.assertEqual(out["published"], ["0.0.0.0:10000-20000->10000-20000/udp"])
		self.assertEqual(out["inside"], ["5060-5061/udp"])
		self.assertEqual(out["web"], ["a.example.com", "b.example.com"])

	def test_map_fields_on_a_container_started_by_hand(self):
		from press.infra.adapters.ssh_docker import map_fields

		out = map_fields({"Names": ["/registry"]})
		self.assertEqual(out["stack"], "")
		self.assertEqual(out["needs"], [])
		self.assertEqual(out["published"], [])

	def test_control_validates_action_and_id(self):
		from press.infra.adapters.ssh_docker import SshDockerAdapter

		ad = SshDockerAdapter()
		with patch.object(ad, "_api", return_value=[{"Id": "a" * 64, "Names": ["/x"]}]):
			# bad action rejected
			with self.assertRaises(frappe.ValidationError):
				ad.control(self._host(), "a" * 64, "exec")
			# unknown id rejected (not in enumerated set)
			with self.assertRaises(frappe.ValidationError):
				ad.control(self._host(), "f" * 64, "restart")

	def test_control_posts_for_valid(self):
		from press.infra.adapters.ssh_docker import SshDockerAdapter

		ad = SshDockerAdapter()
		posted = {}
		def fake_api(host, method, path, **kw):
			if method == "GET":
				return [{"Id": "a" * 64, "Names": ["/x"]}]
			posted["path"] = path
			return {}
		with patch.object(ad, "_api", side_effect=fake_api):
			res = ad.control(self._host(), "a" * 64, "restart")
		self.assertTrue(res["ok"])
		self.assertEqual(posted["path"], "/containers/" + "a" * 64 + "/restart")

	def test_state_unhealthy_not_heal(self):
		from press.infra.adapters.ssh_docker import SshDockerAdapter
		ad = SshDockerAdapter()
		api_list = [{"Id": "a" * 64, "Names": ["/x"], "State": "running", "Status": "Up 5 minutes (unhealthy)"}]
		with patch.object(ad, "_api", return_value=api_list):
			out = ad.enumerate(self._host())
		self.assertEqual(out["units"][0]["state"], "unhealth")

	def test_state_oom_exit_is_error(self):
		from press.infra.adapters.ssh_docker import SshDockerAdapter
		ad = SshDockerAdapter()
		api_list = [{"Id": "a" * 64, "Names": ["/x"], "State": "exited", "Status": "Exited (137) 2m ago"}]
		with patch.object(ad, "_api", return_value=api_list):
			out = ad.enumerate(self._host())
		self.assertEqual(out["units"][0]["state"], "exit2")

	def test_an_exited_create_site_is_a_finished_job(self):
		from press.infra.adapters.ssh_docker import SshDockerAdapter
		ad = SshDockerAdapter()
		svc = {"com.docker.compose.service": "create-site"}
		api_list = [
			{"Id": "a" * 64, "Names": ["/erpnext-create-site-roselineprod"], "State": "exited", "Status": "Exited (1) 6 days ago"},
			{"Id": "b" * 64, "Names": ["/qa-erpnext-create-site"], "State": "exited", "Status": "Exited (0) 2 days ago"},
			{"Id": "c" * 64, "Names": ["/site-setup"], "Labels": svc, "State": "exited", "Status": "Exited (1) 1h ago"},
			{"Id": "d" * 64, "Names": ["/erpnext-create-site"], "State": "running", "Status": "Up 5 seconds"},
			{"Id": "e" * 64, "Names": ["/erpnext-frontend-roselineprod-stag"], "State": "exited", "Status": "Exited (137) 6 days ago"},
			{"Id": "f" * 64, "Names": ["/erpnext-recreate-sites"], "State": "exited", "Status": "Exited (1) 1h ago"},
			{"Id": "0" * 64, "Names": ["/erpnext-configurator"], "State": "exited", "Status": "Exited (2) 1h ago"},
		]
		with patch.object(ad, "_api", return_value=api_list):
			out = ad.enumerate(self._host())
		self.assertEqual([u["state"] for u in out["units"]], ["job", "job", "job", "run", "exit2", "exit2", "exit2"])

	def test_state_restarting(self):
		from press.infra.adapters.ssh_docker import SshDockerAdapter
		ad = SshDockerAdapter()
		api_list = [{"Id": "a" * 64, "Names": ["/x"], "State": "restarting", "Status": "Restarting (1) 3s ago"}]
		with patch.object(ad, "_api", return_value=api_list):
			out = ad.enumerate(self._host())
		self.assertEqual(out["units"][0]["state"], "restart")

	def test_control_rejects_trailing_newline_id(self):
		from press.infra.adapters.ssh_docker import SshDockerAdapter
		ad = SshDockerAdapter()
		with patch.object(ad, "_api", return_value=[{"Id": "a" * 64, "Names": ["/x"]}]):
			with self.assertRaises(frappe.ValidationError):
				ad.control(self._host(), "a" * 64 + "\n", "restart")

	def test_logs_rejects_trailing_newline_and_unknown_id(self):
		from press.infra.adapters.ssh_docker import SshDockerAdapter
		ad = SshDockerAdapter()
		with patch.object(ad, "_api", return_value=[{"Id": "a" * 64, "Names": ["/x"]}]):
			with self.assertRaises(frappe.ValidationError):
				ad.logs(self._host(), "a" * 64 + "\n")
			with self.assertRaises(frappe.ValidationError):
				ad.logs(self._host(), "f" * 64)

	def test_logs_clamps_tail_and_checks_membership(self):
		from press.infra.adapters.ssh_docker import SshDockerAdapter
		ad = SshDockerAdapter()
		captured = {}
		def fake_api(host, method, path, **kw):
			if path.startswith("/containers/json"):
				return [{"Id": "a" * 64, "Names": ["/x"]}]
			captured["path"] = path
			return "line1\nline2"
		with patch.object(ad, "_api", side_effect=fake_api):
			out = ad.logs(self._host(), "a" * 64, tail=999999)
		self.assertIn("tail=5000", captured["path"])
		self.assertEqual(out, ["line1", "line2"])



class TestMergedTree(FrappeTestCase):
	def setUp(self):
		frappe.set_user("Administrator")

	def test_managed_hosts_merge_with_overload(self):
		from press.api import infra_board

		host = frappe._dict(host_name="acc-1", server_type="docker", ssh_host="10.0.0.7", reach="ok")
		enum = {"units": [{"name": "x", "kind": "container", "state": "stop"}], "metrics": {"cpu": 10, "mem": 92, "disk": 40, "req": 100}}
		with patch.object(infra_board, "_press_servers", return_value=[]), patch.object(
			infra_board, "_managed_hosts", return_value=[host]
		), patch.object(infra_board, "_enumerate_managed", return_value=enum):
			tree = infra_board._build_tree()

		node = next(s for s in tree["servers"] if s["name"] == "acc-1")
		self.assertEqual(node["kind"], "managed")
		self.assertEqual(node["server_type"], "docker")
		self.assertEqual(node["overload"], "crit")  # mem 92 -> crit
		self.assertEqual(node["health"], "down")     # a container is stopped

	def test_managed_enumerate_failure_is_unknown(self):
		from press.api import infra_board

		host = frappe._dict(host_name="acc-2", server_type="plain", status="Active")
		failed = {"units": [], "metrics": {"cpu": 0, "mem": 0, "disk": 0, "req": 0}, "reach": "fail"}
		with patch.object(infra_board, "_press_servers", return_value=[]), patch.object(
			infra_board, "_managed_hosts", return_value=[host]
		), patch.object(infra_board, "_enumerate_managed", return_value=failed):
			tree = infra_board._build_tree()
		node = next(s for s in tree["servers"] if s["name"] == "acc-2")
		self.assertEqual(node["health"], "unknown")


class TestHostControl(FrappeTestCase):
	def setUp(self):
		frappe.set_user("Administrator")

	def test_action_routes_to_adapter_and_audits(self):
		from press.api import infra_board

		host = frappe._dict(host_name="acc-1", server_type="docker")
		adapter = MagicMock()
		adapter.control.return_value = {"ok": True}
		with patch("press.api.infra_board.frappe.only_for"), patch.object(
			infra_board, "_managed_doc", return_value=host
		), patch("press.infra.adapters.base.get_adapter", return_value=adapter):
			res = infra_board.host_unit_action("acc-1", "a" * 64, "restart")

		self.assertTrue(res["ok"])
		adapter.control.assert_called_once_with(host, "a" * 64, "restart")
		row = frappe.get_last_doc("Infra Action Log")
		self.assertEqual(row.action, "restart")
		row.delete()

	def test_action_audits_error_and_reraises(self):
		from press.api import infra_board

		host = frappe._dict(host_name="acc-1", server_type="docker")
		adapter = MagicMock()
		adapter.control.side_effect = frappe.ValidationError("bad")
		with patch("press.api.infra_board.frappe.only_for"), patch.object(
			infra_board, "_managed_doc", return_value=host
		), patch("press.infra.adapters.base.get_adapter", return_value=adapter):
			with self.assertRaises(frappe.ValidationError):
				infra_board.host_unit_action("acc-1", "a" * 64, "exec")
		row = frappe.get_last_doc("Infra Action Log")
		self.assertEqual(row.outcome, "error")
		row.delete()


class TestOnboarding(FrappeTestCase):
	def setUp(self):
		frappe.set_user("Administrator")

	def test_test_connection_signs_cert_and_probes(self):
		from press.api import infra_board

		host = frappe._dict(host_name="probe-1", server_type="docker", ssh_host="10.0.0.7", ssh_user="sanad", ssh_port=22, proxy_port=2375)
		with patch("press.api.infra_board.frappe.only_for"), patch.object(
			infra_board, "_managed_doc", return_value=host
		), patch("press.infra.ssh_ca.sign_cert", return_value="/tmp/k-cert.pub"), patch(
			"press.infra.docker_tunnel.docker_request", return_value=[{"Id": "a" * 64, "Names": ["/x"]}]
		):
			res = infra_board.test_connection("probe-1")

		self.assertTrue(res["ssh_ok"])
		self.assertTrue(res["docker_ok"])
		self.assertEqual(res["containers"], 1)
		# test_connection now audits; clean up its row
		frappe.get_last_doc("Infra Action Log").delete()

	def test_test_connection_failure_marks_unreachable(self):
		from press.api import infra_board

		host = frappe._dict(host_name="probe-2", server_type="plain", host_principal="probe-2", ssh_host="10.0.0.9", ssh_user="sanad", ssh_port=22, proxy_port=2375)
		adapter = MagicMock()
		adapter.enumerate.side_effect = RuntimeError("down")
		with patch("press.api.infra_board.frappe.only_for"), patch.object(
			infra_board, "_managed_doc", return_value=host
		), patch("press.infra.ssh_ca.sign_cert", return_value="/tmp/k-cert.pub"), patch(
			"press.infra.adapters.base.get_adapter", return_value=adapter
		), patch.object(infra_board.frappe.db, "set_value") as sv:
			with self.assertRaises(RuntimeError):
				infra_board.test_connection("probe-2")
		self.assertTrue(any("Unreachable" in str(c) for c in sv.call_args_list))
		frappe.get_last_doc("Infra Action Log").delete()

	def test_attach_cert_sets_identity(self):
		from press.api import infra_board

		host = frappe._dict(ssh_user="sanad")
		frappe.cache().delete_value("infra_board:cert:sanad")
		with patch("press.infra.ssh_ca.sign_cert", return_value="/tmp/c-cert.pub"):
			infra_board._attach_cert(host)
		self.assertEqual(host.ssh_identity, infra_board.INFRA_KEY)
		self.assertEqual(host.ssh_cert, "/tmp/c-cert.pub")
		frappe.cache().delete_value("infra_board:cert:sanad")


class TestInfraSecret(FrappeTestCase):
	def test_unprovisioned_raises(self):
		import os

		from press.infra import secrets

		for k in ("SANAD_SSH_CA_PRIVATE_PATH", "SANAD_SSH_CA_PRIVATE"):
			os.environ.pop(k, None)
		with self.assertRaises(frappe.ValidationError):
			secrets.get_infisical_secret("infra/ssh_ca_private")

	def test_value_env_materializes_0600_file(self):
		import os
		import stat

		from press.infra import secrets

		os.environ["SANAD_SSH_CA_PRIVATE"] = "TESTKEYDATA"
		p = None
		try:
			p = secrets.get_infisical_secret("infra/ssh_ca_private")
			self.assertTrue(os.path.exists(p))
			self.assertEqual(open(p).read().strip(), "TESTKEYDATA")
			self.assertEqual(stat.S_IMODE(os.stat(p).st_mode), 0o600)
		finally:
			os.environ.pop("SANAD_SSH_CA_PRIVATE", None)
			if p and os.path.exists(p):
				os.remove(p)
