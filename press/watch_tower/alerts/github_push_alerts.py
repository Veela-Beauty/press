"""Watch Tower: direct pushes to our GitHub repositories. One scan, two reports.

check_github_direct_pushes (hourly rule): an email for every push to a repository's default branch that the owner did
not make and that did not come from GitHub's merge button, once per push.
check_github_direct_push_digest (daily rule): one email with the pushes of the last 24 hours per person and repository,
on the default branch and on every branch Press tracks; it also says how many repositories Press could not read.

The free GitHub plan cannot block a direct push, so these report it after the fact. Both read the repositories' push
events with the GitHub App token Press already holds for its App Sources (no new secret). The engine runs a Python Method
once per candidate row, so each rule targets one App Source and the check scans every repository itself.
"""
import datetime
from concurrent.futures import ThreadPoolExecutor, as_completed
from concurrent.futures import TimeoutError as ScanTimeout

import frappe
import requests

from ._helpers import TABLE, esc, ts_now
from .github_push_rules import count_by_person, direct_pushes

# owners whose repositories we watch; others (frappe/*, third parties) have no installation anyway
OUR_OWNERS = ("accurate-systems", "Veela-Beauty", "elgogary")
# GitHub logins whose direct pushes are normal (the owner); everyone else is reported
DIRECT_PUSH_ALLOWED = {"elgogary"}
# GitHub's events lag behind a push: a wider look-back than the hourly schedule, each event reported once
PUSH_LOOKBACK_HOURS = 6
DIGEST_HOURS = 24
SCAN_SECONDS = 150  # the whole scan; a repository not read by then is listed as unreadable
API = "https://api.github.com"


def _since(hours):
	cutoff = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=hours)
	return cutoff.strftime("%Y-%m-%dT%H:%M:%SZ")


def _our_repos():
	"""repo -> {installation, tracked branches} for every enabled App Source of ours that Press can read."""
	rows = frappe.get_all(
		"App Source",
		filters={"enabled": 1, "repository_owner": ("in", OUR_OWNERS), "github_installation_id": ("!=", "")},
		fields=["repository_owner", "repository", "branch", "github_installation_id"],
		limit_page_length=0,
	)
	repos = {}
	for row in rows:
		entry = repos.setdefault(
			f"{row.repository_owner}/{row.repository}", {"installation": row.github_installation_id, "tracked": set()}
		)
		entry["tracked"].add(row.branch)
	return repos


def _fetch(repo, headers, default, since):
	"""Worker thread (no frappe here): the default branch if not known, and the push events back to `since`."""
	if not default:
		info = requests.get(f"{API}/repos/{repo}", headers=headers, timeout=20)
		info.raise_for_status()
		default = info.json()["default_branch"]
	events = []
	for page in (1, 2, 3):
		resp = requests.get(f"{API}/repos/{repo}/events", params={"per_page": 100, "page": page}, headers=headers, timeout=20)
		resp.raise_for_status()
		batch = resp.json()
		events += batch
		if len(batch) < 100 or batch[-1]["created_at"] < since:
			break
	return default, events


def _scan(hours):
	"""Read every repository of ours in parallel. Returns (found, unreadable): found[repo] has default, tracked, events,
	headers; unreadable lists the repositories GitHub refused or that did not answer in time."""
	from press.api.github import get_auth_headers

	since, cache, repos = _since(hours), frappe.cache(), _our_repos()
	if not repos:
		raise RuntimeError("No App Source of ours holds a GitHub installation: the push watch has nothing to read")
	headers = {}
	found, unreadable = {}, []
	pool = ThreadPoolExecutor(max_workers=8)
	jobs = {}
	for repo, info in repos.items():
		try:  # one revoked installation must not stop the scan of the others
			h = headers.setdefault(info["installation"], get_auth_headers(info["installation"]))
		except Exception:
			unreadable.append(repo)
			continue
		jobs[pool.submit(_fetch, repo, h, cache.get_value(f"wt:gh_default:{repo}", expires=True), since)] = repo
	try:
		for future in as_completed(jobs, timeout=SCAN_SECONDS):
			repo = jobs[future]
			try:
				default, events = future.result()
			except Exception:
				unreadable.append(repo)
				continue
			cache.set_value(f"wt:gh_default:{repo}", default, expires_in_sec=24 * 60 * 60)
			found[repo] = {
				"default": default,
				"tracked": repos[repo]["tracked"],
				"events": events,
				"headers": headers[repos[repo]["installation"]],
			}
	except ScanTimeout:
		unreadable += [jobs[f] for f in jobs if jobs[f] not in found and jobs[f] not in unreadable]
	pool.shutdown(wait=False, cancel_futures=True)
	if not found:
		raise RuntimeError(f"Press could not read any of our {len(repos)} repositories on GitHub")
	return found, sorted(unreadable)


def _made_by_github(repo, headers):
	"""True for a commit GitHub itself made and signed (the merge button): its committer is web-flow."""

	def check(sha):
		resp = requests.get(f"{API}/repos/{repo}/commits/{sha}", headers=headers, timeout=20)
		if resp.status_code != 200:
			return False
		body = resp.json()
		return (body.get("committer") or {}).get("login") == "web-flow" and body["commit"]["verification"]["verified"]

	return check


def _pushes(found, since, with_tracked):
	"""Every direct push in the scan: dicts from direct_pushes plus repo and branch."""
	out = []
	for repo, info in found.items():
		branches = {info["default"]} | (info["tracked"] if with_tracked else set())
		made = _made_by_github(repo, info["headers"])
		for branch in sorted(branches):
			for push in direct_pushes(info["events"], branch, DIRECT_PUSH_ALLOWED, since, made):
				out.append({**push, "repo": repo, "branch": branch})
	return out


def check_github_direct_pushes(doc_dict, rule):
	"""Email, once per push, every direct push to the default branch of one of our repositories (hourly)."""
	from ..email_branding import send_alert_email, wrap_email

	since = _since(PUSH_LOOKBACK_HOURS)
	found, _ = _scan(PUSH_LOOKBACK_HOURS)
	cache = frappe.cache()
	new = [p for p in _pushes(found, since, False) if not cache.get_value(f"wt:gh_direct_push:{p['id']}", expires=True)]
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
		f"<p><b>{len(new)} push(es)</b> went straight to a default branch, not through a pull request.</p>"
		f"<table {TABLE}><tr style=\"background:#f8fafc\"><th>Repository</th><th>Branch</th><th>Pushed by</th>"
		f"<th>When</th><th>Changes</th></tr>{rows}</table>"
		"<p style=\"margin-top:12px\">Nothing deploys until a release is approved on AutoDeploy. Read the commits first.</p>"
	)
	who = ", ".join(sorted({p["pusher"] for p in new}))
	send_alert_email(
		recipients=["eng.elgogary@gmail.com"],
		subject=f"Direct push to {len({p['repo'] for p in new})} repo(s) by {who}: {ts}",
		message=wrap_email("Direct push to a default branch", body, f"Press &bull; {ts}"),
	)
	for push in new:  # after the send: a failed email is retried on the next run, not lost
		cache.set_value(f"wt:gh_direct_push:{push['id']}", 1, expires_in_sec=3 * 24 * 60 * 60)
	return True


def check_github_direct_push_digest(doc_dict, rule):
	"""One email a day: direct pushes of the last 24 hours per person and repository, default and tracked branches.
	Sent when there are none too, so a silent day proves the watch is alive and says how many repositories it read."""
	from ..email_branding import send_alert_email, wrap_email

	since = _since(DIGEST_HOURS)
	found, unreadable = _scan(DIGEST_HOURS)
	table = count_by_person(_pushes(found, since, True))
	ts = ts_now()
	rows = "".join(
		f"<tr><td>{esc(repo)}</td><td>{esc(branch)}</td><td><b>{esc(pusher)}</b></td><td>{n}</td></tr>"
		for repo, branch, pusher, n in table
	)
	body = (
		f"<p>Read <b>{len(found)}</b> repositories. <b>{sum(row[3] for row in table)}</b> direct push(es) in the last "
		f"{DIGEST_HOURS} hours, by anyone except the owner.</p>"
		+ (
			f"<table {TABLE}><tr style=\"background:#f8fafc\"><th>Repository</th><th>Branch</th><th>Pushed by</th>"
			f"<th>Pushes</th></tr>{rows}</table>"
			if table
			else ""
		)
		+ (
			f"<p style=\"margin-top:12px;color:#92400e\">Press could not read {len(unreadable)}: "
			f"{esc(', '.join(unreadable[:10]))}{' ...' if len(unreadable) > 10 else ''}</p>"
			if unreadable
			else ""
		)
	)
	send_alert_email(
		recipients=["eng.elgogary@gmail.com"],
		subject=f"GitHub direct pushes, last {DIGEST_HOURS} h: {sum(row[3] for row in table)} in {len({r[0] for r in table})} repo(s): {ts}",
		message=wrap_email("GitHub direct pushes, daily", body, f"Press &bull; {ts}"),
	)
	return True
