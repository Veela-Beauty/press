"""Which GitHub push events to a branch were direct pushes (no pull request). Pure: no frappe, no network.

A push counts as direct when its pusher is not on the allow list and its head commit was not made by GitHub itself
(committer web-flow, signed by GitHub: what a merge button or a squash button leaves behind).
"""


def direct_pushes(events, branch, allowed, since, made_by_github):
	"""Push events to `branch` at or after `since` (ISO string) that nobody allowed made without the merge button.

	`allowed` is a set of GitHub logins. `made_by_github(sha)` says whether that commit came from GitHub's own merge.
	Only PushEvent rows are looked at; the head commit is fetched only for a pusher who is not allowed.
	"""
	ref = f"refs/heads/{branch}"
	allowed = {login.lower() for login in allowed}  # GitHub logins ignore case
	found = []
	for event in events:
		payload = event.get("payload") or {}
		if event.get("type") != "PushEvent" or payload.get("ref") != ref or event.get("created_at", "") < since:
			continue
		pusher = (event.get("actor") or {}).get("login", "")
		if pusher.lower() in allowed or made_by_github(payload.get("head", "")):
			continue
		found.append(
			{
				"id": event["id"],
				"pusher": pusher,
				"at": event["created_at"],
				"head": payload.get("head", ""),
				"before": payload.get("before", ""),
			}
		)
	return found
