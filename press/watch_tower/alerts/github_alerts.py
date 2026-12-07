"""GitHub integration Watch Tower alerts."""
import frappe
from ._helpers import esc, should_send_alert, ts_now
from .github_push_rules import direct_pushes

# repository -> the branch that must only change through a pull request (production deploys from it)
WATCHED_BRANCHES = {"accurate-systems/erp_selfstorage": "main"}
# GitHub logins whose direct pushes are normal (the owner); everyone else is reported
DIRECT_PUSH_ALLOWED = {"elgogary"}
# GitHub's events lag behind a push; a wider look-back than the hourly schedule, each event reported once
PUSH_LOOKBACK_HOURS = 6


def check_github_token_health(doc_dict, rule):
	"""The engine calls a Python Method rule once per candidate record (203 a night, 5 emails got through the
	relay on 25 Nov): one GitHub call and one alert per run (0.7.77)."""
	from .scheduler_alerts import _memoized

	return _memoized("github_token_health", _eval_github_token_health, ttl=3600)


def _eval_github_token_health():
	"""
	Check if GitHub API token is working. Fires if:
	- Token is missing from Press Settings
	- Token returns 401/403 from GitHub API
	- More than 10 App Sources have last_github_poll_failed=1
	"""
	from ..email_branding import wrap_email, send_alert_email
	import requests

	issues = []
	ts = ts_now()

	token = frappe.db.get_single_value("Press Settings", "github_access_token")
	if not token:
		issues.append("No GitHub access token configured in Press Settings")
	else:
		try:
			resp = requests.get(
				"https://api.github.com/rate_limit",
				headers={"Authorization": f"token {token}"},
				timeout=10,
			)
			if resp.status_code == 401:
				issues.append("GitHub token is <b>expired or revoked</b> (401 Unauthorized)")
			elif resp.status_code == 403:
				issues.append("GitHub token is <b>forbidden</b> (403) \u2014 may need new scopes")
			elif resp.status_code == 200:
				data = resp.json()
				remaining = data.get("rate", {}).get("remaining", 0)
				limit = data.get("rate", {}).get("limit", 0)
				if limit <= 60:
					issues.append(
						f"GitHub token not providing authenticated rate limit "
						f"(limit={limit}, expected 5000). Token may be invalid."
					)
				elif remaining < 100:
					issues.append(
						f"GitHub API rate limit low: <b>{remaining}/{limit}</b> remaining"
					)
		except Exception as e:
			issues.append(f"Could not reach GitHub API: {str(e)[:100]}")

	failed_polls = frappe.db.count("App Source", {"last_github_poll_failed": 1, "enabled": 1})
	if failed_polls > 10:
		issues.append(f"<b>{failed_polls}</b> App Sources have failed GitHub polls")

	if not issues:
		return False

	body = "<ul>"
	for issue in issues:
		body += f"<li style='color:#ef4444'>{issue}</li>"
	body += "</ul>"
	body += """<p style="margin-top:12px">
<b>Fix:</b> Go to Press Settings \u2192 set a valid GitHub Personal Access Token
(fine-grained, read-only public repos, 1-year expiry).</p>"""

	send_alert_email(
		recipients=["eng.elgogary@gmail.com"],
		subject=f"\U0001f511 GitHub Token Alert \u2014 {ts}",
		message=wrap_email("\U0001f511 GitHub Token Health", body, f"Press &bull; {ts}"),
	)
	return True


def check_github_direct_pushes(doc_dict, rule):
	"""Email when someone pushes straight to a watched branch instead of merging a pull request.

	Reads the repository's push events with the GitHub App token Press already holds for its App Sources (no new
	secret). The free GitHub plan cannot block such a push, so this reports it after the fact. Hourly, the finest
	Watch Tower schedule.
	"""
	import datetime

	import requests

	from press.api.github import get_auth_headers

	from ..email_branding import send_alert_email, wrap_email

	cutoff = (
		datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=PUSH_LOOKBACK_HOURS)
	).strftime("%Y-%m-%dT%H:%M:%SZ")
	cache = frappe.cache()
	new = []
	for repo, branch in WATCHED_BRANCHES.items():
		owner, name = repo.split("/")
		installation = frappe.db.get_value(
			"App Source",
			{"repository_owner": owner, "repository": name, "enabled": 1, "github_installation_id": ("!=", "")},
			"github_installation_id",
		)
		if not installation:
			raise RuntimeError(f"No App Source of {repo} holds a GitHub installation: the push watch cannot read it")
		headers = get_auth_headers(installation)
		resp = requests.get(
			f"https://api.github.com/repos/{repo}/events", params={"per_page": 100}, headers=headers, timeout=20
		)
		if resp.status_code != 200:
			# raised, not skipped: the engine records it on the rule, so a watch that cannot read never looks healthy
			raise RuntimeError(f"GitHub events for {repo} answered {resp.status_code}: the push watch cannot read it")

		def made_by_github(sha, repo=repo, headers=headers):
			c = requests.get(f"https://api.github.com/repos/{repo}/commits/{sha}", headers=headers, timeout=20)
			if c.status_code != 200:
				return False
			j = c.json()
			return (j.get("committer") or {}).get("login") == "web-flow" and j["commit"]["verification"]["verified"]

		for push in direct_pushes(resp.json(), branch, DIRECT_PUSH_ALLOWED, cutoff, made_by_github):
			if cache.get_value(f"wt:gh_direct_push:{push['id']}", expires=True):
				continue
			new.append({**push, "repo": repo, "branch": branch})

	if not new:
		return False
	ts = ts_now()
	rows = "".join(
		f"<tr><td>{esc(p['repo'])}</td><td>{esc(p['branch'])}</td><td><b>{esc(p['pusher'])}</b></td>"
		f"<td>{esc(p['at'])} UTC</td>"
		f"<td><a href='https://github.com/{esc(p['repo'])}/compare/{esc(p['before'])}...{esc(p['head'])}'>commits</a></td></tr>"
		for p in new
	)
	body = (
		f"<p><b>{len(new)} push(es)</b> went straight to a protected branch, not through a pull request.</p>"
		f"<table border=\"1\" cellpadding=\"8\" cellspacing=\"0\" style=\"border-collapse:collapse;width:100%;\">"
		f"<tr style=\"background:#f8fafc\"><th>Repository</th><th>Branch</th><th>Pushed by</th><th>When</th><th>Changes</th></tr>"
		f"{rows}</table>"
		"<p style=\"margin-top:12px\">Nothing deploys until a release is approved on AutoDeploy. Read the commits first.</p>"
	)
	who = ", ".join(sorted({p["pusher"] for p in new}))
	send_alert_email(
		recipients=["eng.elgogary@gmail.com"],
		subject=f"Direct push to {new[0]['branch']} by {who}: {ts}",
		message=wrap_email("Direct push to a protected branch", body, f"Press &bull; {ts}"),
	)
	for push in new:  # after the send: a failed email is retried on the next run, not lost
		cache.set_value(f"wt:gh_direct_push:{push['id']}", 1, expires_in_sec=3 * 24 * 60 * 60)
	return True
