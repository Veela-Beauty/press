# Press Fork Dev Log

### Session 35 - 2026-12-16: Docker build Redis GPG fallback (0.7.131)
[Written by Antigravity, 2026-12-16]
**What we did:** `deploy-0011-000627` failed at `Setup Prerequisites / Install Python` with `NO_PUBKEY 1DAFBC586C45B649`.
Verified live that `packages.redis.io/deb/dists/jammy/InRelease` was signed with `1DAFBC586C45B649` while
`packages.redis.io/gpg` still served the 2021 key (`5F4349D6BF53AA0C`), and cached `#stage-pre-redis` left `redis.list`
active. Updated `press/docker/Dockerfile` (`0.7.131`, PR #159 merged into `cloudflare-dns` at `b3122a293`) to fall back
to Ubuntu 22.04 `redis-server` on Redis repo failure and delete `/etc/apt/sources.list.d/redis.list` after install.
**Deployed:** cherry-picked onto `press-ctrl` (`3ab896c4c`) without pulling unrelated PR #156; restarted only
`build-worker-0..2`; retried `deploy-0011-000627` (`op4u3upqo1`), which finished `Success` (44/44 steps, 6m 39s).

### Session 34 - 2026-12-04: benches sleep when idle (0.7.114, with press-agent feat/bench-sleep)
**What we did:** measured all four app servers read-only (press-ops `scripts/bench-sleep-2026-12-04/`): no memory
pressure anywhere; press-f1 has 32 of 43 benches idle an hour or more, about 3 GB RAM + 4 GB swap to free. Built the
light level: a Release Group "Sleep When Idle" box (`release_group/bench_sleep.py` hooks, controllers untouched) and an
agent cron (`agent/bench_sleep.py`, `agent setup bench-sleep`) that stops `frappe-bench-workers:` after 30 idle minutes
and starts it on a visit, a waiting job, the box unticked, or every 6 hours for 10 minutes. Plan:
`~/docs/plans/2026-12-04-press-bench-sleep.md`.
**Decisions:** workers only, never the container (a stopped container fails Press jobs, and `archive_broken_benches`
archives Broken benches hourly); the flag on the Release Group, not the Bench (a deploy makes a new Bench record).
**Trap:** Frappe 15.114 runs the scheduler inside the worker pool; `bench schedule` shows EXITED on 34 benches by design.
Not deployed yet.

### Session 33 - 2026-12-04: an exited create-site is a finished job, not down (0.7.113)
**What we did:** frappe_docker's `create-site` exits 1 on every later start because the site exists, so Infrastructure
showed it red and turned veela-prod and lipton-prod-104 down. `ssh_docker.py` now returns state `job` for an exited
container whose compose service or name is create-site; the dashboard shows it grey ("job finished"), outside every down
count, Start kept. PR #139, deployed with press-ops `scripts/server-security-2026-11-30/08_deploy_07113.sh` (tree check:
both hosts up). The owner also had 47 parked containers removed on the hosts, so the down list now shows real faults.
**Decisions:** only create-site: a configurator or migration that exits with an error stays red. No "Stopped on purpose"
button: what is stopped on purpose lives in NetBox (owner's rule, 28 Nov).
**Watch out:** `test_get_infra_tree_uses_cache_on_second_call` fails on cloudflare-dns before this change too (0 calls
counted, 1 expected). Adapter tests now run without a bench too:
`run_infra_board_tests.py <repo> infra.tests.test_managed_backend:TestSshDocker`.

### Session 32 - 2026-12-04: every server on the Infrastructure map, one server per machine (0.7.112)
**What we did:** 7 more servers registered as managed Docker hosts (sidecar kit and scripts in sanadeoi-infra
`managed-host/`), so the map holds all 9. The 4 Press servers then showed twice, so `_build_tree` merges a managed host
into the Press server with the same IP (`_twins`: exactly one Active Server and one non-Pending Managed Host on a
non-loopback IP), under the Press name the security rows use; `_managed_name` maps that name back for unit actions, logs
and test_connection. Dashboard: `isPress`, `downCount`, `managedHealth`. PR #137, deployed with press-ops
`scripts/server-security-2026-11-30/07_deploy_07112.sh`.
**Decisions:** keep the Press name (findings match without a lookup); each side keeps its health; meters fall back to
the Press probe. An independent review found 9 issues and a re-check 3 more; all fixed before the merge.
**Trap:** `supervisorctl restart frappe-bench-workers:` stopped the scheduler 11 minutes while one long job finished; the
deploy script now restarts one program at a time. Tests run without a bench: `~/docs/scripts/press/run_infra_board_tests.py`.

### Session 31 - 2026-12-03/04: Admin > Providers, Edit and Delete, short names, one token several models (0.7.109 to 0.7.111)

**What we did:**
- **0.7.109 (PR #133, with cc 0.6.2):** Edit and Delete on Gateway pool rows. Deployed 3 Dec.
- **0.7.110 (PR #134):** the "Only for" column shows short names (two, then +N, every email on hover); the Sanad AI
  panels show their title once. Deployed 3 Dec.
- **0.7.111 (PR #135, with cc 0.7.0):** for a Claude subscription token, "Only for" and "Serves as" are tick lists; one
  token row serves several models; a model held for other people blocks Save. Overlay prototype approved first:
  `~/docs/prototypes/press/providers-multi-model/`. Deployed 4 Dec, exit 0.

**Files:** `dashboard/src/components/admin/AiProviders.vue`, `policies-derive.js` (`heldModels`, `catalogOrder`), three
admin test files (112 pass). Deploy scripts and output: press-ops `scripts/providers-edit-2026-12-03/`,
`scripts/providers-models-2026-12-04/`.

**Watch out:**
- `gh pr view N` in this repo read upstream frappe/press (the `upstream` remote wins). Fixed with
  `gh repo set-default Veela-Beauty/press` (4 Dec); in a fresh clone pass `-R Veela-Beauty/press`.
- A guest call to a whitelisted method answers 401 here, not 403.

**Open:**
- The Add account clicks on the live page (Gate 8): needs an admin sign-in in a headless browser on production; ask first.

### Session 30 - 2026-11-27 (afternoon): test account, owner login, share user to HR, press-ctrl disk

**What we did:**
- **Test account:** a team test user `dashboard-test@optiflowsys.com` for `mint_dashboard_login_url` (Viewer role, basher-training as its resource). I photographed the live member view, then revoked the token.
- **Owner login:** the owner could not log in, because the auth hook blocks `login_via_key` for guests. The owner got a temporary password from the console and has to change it.
- **12:15 logout traced:** another session's migrate saved a Role. Each Role save runs `set_system_user`, and that clears the sessions of System Users who hold desk-less roles (Press Member, Press Admin).
- **Share user:** basher-training's share user switched from Inventory to HR, then checked by logging in as it.
- **Compute "0 hours":** explained. The log shipper's agent name (press-f1.demo.mvpstorm.com) does not match the server name.
- **press-ctrl disk, 89% to 68% (95 GB free):** bench images kept 3 days, offsite backups at most 3 per site (`offsite_backups_count` 3, owner), 116 old uploads deleted, 4 restore-test backups with missing files marked Unavailable (press-ops CHANGELOG, 27 Nov).
- **Uploads with a copy elsewhere, owner "go":** 132 hash-folder uploads deleted (90 built a live site, 42 older snapshots of those sources). The 38 with no other copy stay on press-ctrl; 9 are listed on Projects Hub as Sensitive records (ABD, ELT, PPCO, SPF, SST). Wiki known issue added.

**Files:** docs only in this repo (wiki site-logins-sharing.md Testing; known-issues-and-fixes.md Sites with no plan). Scripts are in press-ops: `scripts/site-logins-2026-11-27/` 21 to 37 and `scripts/disk-2026-11-27/` 01 to 21.

**Watch out:**
- `offsite_backups_count` 0 means 30 (the FIFO fallback), not forever.
- Remote File sizes overstate MinIO disk use about 3x (282 GB recorded, 99 GB on disk). MinIO frees a deleted object through `.minio.sys/tmp` a few minutes later.
- `bench console < file` breaks a block at its first blank line. Use press-ops `run_on_console.sh`.

**Open:**
- The share job's clicks on the live screen (needs a narrow 1-day token).
- Our MinIO never expires uploads (upstream: 1 day). A rule to remove an upload once a live site holds its data is not built (owner).
- The CPU % agent-name mismatch.
- Brevo delays emailed codes.

### Session 29 - 2026-11-27: site logins and sharing on the site Overview (0.7.80)

**What we did:** prototype PRS-SP-17 (approved) built and shipped: a "Logins and sharing" card on each site's Overview with the share login and the Administrator login, each behind a 6-digit code (authenticator app or emailed code), 10 minutes unlocked, every action in Site Activity as "Share Login". An independent review found 6 must-fix items before deploy (POST only, System Users bound to their team, the rate-limit trap, safe role profiles, per-user code lock-out, app code once); all fixed. Merged with the other session's 0.7.78 and 0.7.79 as 0.7.80 (PR #94, also lands #89 and #91), live on press-ctrl 09:38 Riyadh by file copy + `reload_doc`.

**Files:** press/api/site_logins.py (new), press/api/tests/test_site_logins_offline.py (20 tests), dashboard/src/components/site/SiteLogins.vue and SiteLoginsCodeDialog.vue (new), SiteOverview.vue (3 lines), site.json, site_activity.json and .py. Wiki: docs/wiki/01-backend-development/site-logins-sharing.md.

**Watch out:** `frappe.rate_limiter.rate_limit` keys on the outer endpoint and the IP, so calling a rate-limited whitelisted function from your own endpoint spends your counter. `frappe.whitelist()` allows GET, and a GET request is rolled back, so an audit row written there disappears. `protected("Site")` lets every System User through. The dashboard build writes into `press/public/dashboard` (git-ignored) whatever `--outDir` says.

**Open:** the layout score and each role's clicks on the live screen (needs a dashboard login: the MCP token cannot mint one while a confidential site is not unlocked); emailed codes wait on Brevo. Found the same day: 64 of 98 sites have no plan because `Site.validate_site_plan` drops a dedicated-server plan on a public server when no public plan exists (first recorded as the MCP default, which was wrong); FIXED: 0.7.82 live 10:18 (only its 5 files; 0.7.81 SMS from another session is NOT on press-ctrl and the live version file stays 0.7.80), the 63 sites got USD 25, Watch Tower rule WT-RULE-123892 (wiki: 06-deployment-ops/known-issues-and-fixes.md, Sites with no plan).

### Session 28 - 2026-11-27: one morning email instead of an alert flood (0.7.77)

**What we did:** `send_alert_email` keeps non-urgent alerts in a Redis digest (`alerts/digest.py`) listed in the health report, which moved to 08:00 (`run_morning_report`); urgent alerts (disk included, the owner's choice) are still sent at once. The GitHub check runs once per rule run. `wt:digest:*` is a persistent cache key. Live on press-ctrl 27 Nov 05:38 by file copy, PR #91 (stacked on #89).

**Files:** press/watch_tower/alerts/digest.py and test_digest.py (new), email_branding.py, health_report.py, jobs.py, hooks.py, the alert modules that pass `immediate=True`.

**Watch out:** Brevo holds our mail and releases one batch a day (26 and 27 Nov, about 1.5 days late), so an email's arrival time is not its send time. Press keeps `app_hooks` across clear-cache: after a hooks.py change, delete that key once web and workers have restarted, or the old hooks stay in Redis.

**Open:** confirm the Brevo daily limit on the account; 3 failing app sources on bench-0041 (repos moved to accurate-systems).

### Session 27 - 2026-11-26: Exposure Watch rule, security rows on the dashboard, Infrastructure clean-up (0.7.74 to 0.7.76)

**What we did:** after the Anwar test link showed a public route list, 0.7.74 adds the Exposure Watch rule (`exposure_alerts.py`): open ports on our servers seen from press-ctrl, public `/openapi.json`, admin routes that answer without a key, and Sanad Preview without its login. 0.7.75 (prototype PRS-SP-11) saves the findings to cache for 3 hours and shows them as a Security group in Needs attention on Infrastructure and a "Security risks" tile on the Watch Tower overview (`get_security_findings`, System Manager only). 0.7.76 (prototype PRS-SP-12) cleans the Infrastructure page: title once, no summary tiles, labelled filters with counts, the Gate-0 banner as a Setup row, aligned rows. All live on press-ctrl, PR #89.

**Files:** press/watch_tower/alerts/exposure_alerts.py (new), test_exposure_alerts.py (new, 13 tests, runs without a bench), press/api/infra_board.py (one method), dashboard/src/pages/infrastructure/{InfraDashboard,NeedsAttention,ServerList}.vue, infra-api.js, watch-tower/Overview.vue.

**Watch out:** the owner's rule: the server rows that open to their containers (`ServerChildRows.vue`) never change. `SummaryCards.vue` stays (Telephony uses it). The dashboard is built with `yarn build` in `dashboard/`, not `bench build --app press`. A Python Method rule runs once per candidate document, so the check is memoized.

**Open:** a daily email digest and the two loudest alert causes (16 to 18 failing scheduled jobs an hour, 11 apps failing GitHub polls); Low rows out of the exposure email. The 2 High rows clear when Sanad Brain 0.9.1 is rebuilt.

### Session 27 - 2026-11-25/26: 30-day SSH on development benches with revocation (0.7.72 to 0.7.74)

**What we did:** owner asked for longer SSH ("30 days on dev benches", then "30 days + revocation"). 0.7.73 (PR #88):
30-day user certificates on groups with an active development bench, and an every-minute revoked-keys job for every
Active bench of those groups. Independent review found 6 real issues (whole-group coverage, failed reload retry, re-added
keys, returncode, back-off, validity on later saves); all fixed before merge. 0.7.72 went to PR #87 (Watch Tower).

**Files:** press/press/doctype/ssh_certificate/{ssh_certificate.py,revoked_keys.py,test_revoked_keys.py,
test_dev_bench_validity.py}, release_group.py (one line), hooks.py (one cron line), three dashboard texts. Deploy:
press-ops `scripts/ssh-30d-dev-2026-11-25/03_deploy_0773.sh` (new job inserted alone with insert_single_event).

**Watch out:** the agent reports a non-zero docker_execute exit as status Success; Frappe's sync_jobs deletes job rows
missing from hooks; root cannot overwrite a frappe-owned file in /tmp (use a fresh /tmp/<dir>).

**Open:** DevOps L1 is one shared list per team (two developers on two clients see each other's benches): a Press
change (a role per member or per project) if the owner wants it.

### Session 26 - 2026-11-24: stale "Site creation failed" and the dashboard login refusal (0.7.64, 0.7.65)

**What we did:** quest-v15 showed "Site creation failed" while it worked. Its 17 Nov New Site from Backup job failed and the restore was finished by hand; Press clears `Site.creation_failed` only on a green Restore Site job. Cleared by hand on quest-v15, quest-recovery, qifco-demo, sabk-fab and truoos (the last three flagged since July). 0.7.64 (PR #79) adds an hourly job that clears it on an Active site with a green Migrate Site or Update Site Migrate after the flag; live 13:14, first run Complete, 0 flagged. 0.7.65 (PR #80): the `mint_dashboard_login_url` refusal says a dashboard login reaches every site of the team and lists every locked confidential site; live.

**Files:** press/press/doctype/site/stale_creation_failed.py (new), test_stale_creation_failed.py (new), press/hooks.py (one hourly line), press/mcp_server/scope/confidential.py, test_confidential_whole_team.py (new). Scripts in press-ops `scripts/creation-failed-2026-11-24/` (47 and 49 deploy, 48 finish, prechecks).

**Watch out:** three deploy traps (lessons-learned, 2026-11-24): `frappe.get_hooks` shows the old hooks.py before the restarts; `supervisorctl status` exits 3 under `pipefail` and ended the worker wait loop with long-worker-1 STOPPED (started by hand; 46_deploy_0760.sh has the same loop); `insert_single_event` needs `'Hourly'`. site.py and agent_job.py are past the size limit, so new logic goes in its own module.

**Open:** none for this work.

### Session 25 - 2026-11-24: Error Log noise and a leaked Hetzner token (0.7.62)

**What we did:** the Error Log Spike alert (790 errors, 22 Nov) was steady noise of 5,000 to 6,700 rows a day: fake test VMs in the snapshot job, the removed Hetzner datacenters API, the accurate-portainer cpu/disk probe and MCP audit rows. Data fixed by hand on press-ctrl at 06:55, 0.7.62 deployed at 07:10 (PR #77), rule re-enabled at 07:12. In the first 8 minutes after the restart the Error Log got 1 row.

**Files:** press/watch_tower/alerts/_helpers.py, press/api/infra_board.py. Scripts in press-ops `scripts/error-spike-2026-11-24/`; evidence and undo values on the dev box in `~/docs/ops/press-ctrl/2026-11-24-error-spike/`.

**Watch out:** `supervisorctl restart` of the 3 long workers stops all before starting any, so a busy one (stopwaitsecs 1560) keeps the idle ones down; start those by hand. Leave the build workers alone. `demo.mvpstorm.com` answers 000 from outside; check `autodeploypanel.mvpstorm.com`.

**Open (owner):** rotate the Hetzner token and update the 3 clusters; the other 32 rows with Bearer tokens; why press-ctrl cannot SSH to accurate-portainer; cherry-pick `16fa391b8`; `allow_tests` is still on for demo.mvpstorm.com.

### Session 24 - 2026-11-23: MCP security before team-wide use (0.7.59)

**What we did:** read-only audit of what MCP records: every call (args + response, hash-chained) in Press MCP Call Log, readable by 11 System Managers; no real secret values stored (pattern proven on a fake one), but two run_python responses on lipton-yp.sandbox hold a PRIVATE KEY block (owner to rotate). Found `recover_token` let any System User read any token. Built MCP Agent Watch (6 patterns, dry run 70 events / 32 email-hours a week; an independent review's 3 MUST FIX fixed: 3-hour window, record after the email, every event recorded), made the call log MCP Auditor only, owner-only token recovery, stopped the [MCP-DESTRUCTIVE] Error Log lines.

**Files:** press/watch_tower/alerts/mcp_agent_watch.py (new), test_mcp_agent_watch.py (new), mcp_server/auth.py, test_recover_token.py (new), mcp_server/server.py, test_server.py, press_mcp_call_log.json, patches/v0_0_5/add_mcp_auditor_role.py

**Then (owner's choices):** `frappe.client.get_password` refuses Press MCP Token (Recover kept); Alert Log read is System Manager only (role All let 8 website users read it); the two lipton-yp responses with the PRIVATE KEY are cleared at deploy (press-ops 38_apply_agent_watch_access.py).

**Deploy (19:11):** live; rule WT-RULE-120625 ran at 19:16 and recorded 2 secret-hunt events (owner's token, 16:28). The get_password override was not dispatched until the cache was cleared again (clear-cache ran before the restarts; see lessons-learned). The 19:16 email was accepted by Brevo but not received by the owner; a neutral test and a resend went out at 20:18 (45_mail_test_agent_watch.py); mvpstorm.com has no SPF record.

**Open (owner):** which of the 20:18 test emails arrived; rotate that Google key; every team member is System Manager on press-ctrl, so System Console can still decrypt a token copy and grant MCP Auditor.

### Session 23 - 2026-11-23: rule 1208 and the dashboard tool list (0.7.58)

**What we did:** WT-RULE-1208 read `status` from Deploy Candidate (none) and ran once per bench (4,501 failures a day); it now reads Deploy Candidate Build, Draft or Pending over 3 days within the last 30 days, memoized. The live query returns 0 rows. Added site_create (medium) and site_restore (high) to the dashboard tool list so Issue Token can grant them; the parity audit is 86 = 86.

**Files:** press/watch_tower/alerts/site_alerts.py, alerts/test_alert_runs.py, dashboard/src/components/mcp/_tool_catalog.js

**Watch out:** the edit hook runs the formatter over a whole file; site_alerts.py was never formatted, so edit it by script to keep the diff to the change. The dashboard change needs `yarn build` at deploy.

### Session 22 - 2026-11-23: stale bench dev tests fixed (0.7.57, tests only)

**What we did:** 0.7.56 deployed (24/24 whitelisted through the stub, MCP bench_dev_info answers). Then the six bench dev test files that failed before the split: permission tests check `ensure_team_access`, git status tests use one result per git command, push tests moved to a new `test_bench_app_push.py` against the real code. 114 tests pass on press-ctrl; a removed guard fails its test.

**Files:** press/press/doctype/bench/test_bench_app_push.py (new), test_bench_dev_{actions,console,git_status,logs,panel,processlist}.py

**Watch out:** once a new package is installed on press-ctrl, the runner's `package+=folder` finds the installed copy first; replace each module by name (press-ops `run_devov_tests.sh` does).

### Session 21 - 2026-11-23: import fix (0.7.55) and bench_dev_overview.py split (0.7.56)

**What we did:** mapping importers for the split found bench_app_push.py and bench_vscode.py could not import on prod (they imported `ensure_team_access` from bench_dev_overview, which never defined it); fixed and deployed as 0.7.55. Then the split: bench_dev_overview.py 1,326 -> 51-line stub + dev_overview/ (5 modules, 181-409 lines), one commit per file, AST identity over 35 definitions, 24/24 whitelisted through the stub path, 111 tests same per-test result on press-ctrl. The split helper had added `from __future__ import annotations` to every new module, which switches off Frappe's whitelist type check; it now copies that import only from a source that has it.

**Files:** press/press/doctype/bench/bench_dev_overview.py, dev_overview/* (new), test_bench_dev_{actions,console,git_status,logs,overview,panel,processlist}.py, docs/wiki/04-bench-management/dev-actions.md, CLAUDE.md

**Next:** six bench dev test files already failed before the split (stale `only_for` and git-status assertions, push test reaching the real bench_app_push); worth their own fix. 0.7.56 deploys only on the owner's word.

### Session 20 - 2026-11-23: deploy_flow.py and tools.py split (0.7.54)

**What we did:** /clean-code execute: deploy_flow.py 1,859 -> 62-line stub + deploy_ops/ (6 modules, 171-505 lines); tools.py 977 -> ~100-line stub + tool_catalog/ (6 parts). One commit per new file; AST identity check over all 29 definitions and 86 catalog entries; same test results as before on press-ctrl. Tooling in press-ops `scripts/split-2026-11-23/` (split_module.py, run_phases.py, cut_catalog.py, verify_split_identical.py) for the next split.

**Files:** press/mcp_server/deploy_flow.py, deploy_ops/*, tools.py, tool_catalog/*, test_deploy_flow.py, test_tool_paths.py (new), scripts/audit_mcp_catalog_parity.py, docs/wiki/02-operations/{mcp-server,contract-audit-suite}.md

**Next:** new deploy-flow tools go in a deploy_ops module, new catalog entries in a tool_catalog part. bench_dev_overview.py (1,326) is the next file over 700.

### Session 19 - 2026-11-23: code review follow-ups (0.7.52)

**What we did:** /clean-code + /code-review of 0.7.47-0.7.51 and hub 0.2.22; fixes for the decided items: status over every bench, team-default sites in scope/sites.py, 30 s wait cap as a constant, `send_alert_email` returns True/False (timeouts included), `check_failed_deploys` memoized, Watch Tower test file. Found while preparing the runner allow-list: `test_server.py` empties Press MCP Token / Auth Attempt / Call Log in setUp and had run on press-ctrl four times; the rollback kept every token.

**Files:** press/mcp_server/scope/sites.py (new), deploy_update.py, scope/call_guard.py, deploy_flow.py, tools.py, help.py, press/watch_tower/email_branding.py, alerts/deploy_alerts.py, alerts/test_alert_runs.py (new), mcp_server/test_deploy_update.py

**Next:** WT-RULE-1040 -> Server after deploy; hub 0.2.23 digest marks findings only after a successful send. Splits of deploy_flow.py (1,865) and tools.py (1,000) are their own task.

### Session 18 - 2026-11-23: bench_deploy_and_update, one call per deploy (0.7.49)

**Then 0.7.51:** a refused alert email logs the relay's reason as an error (it was a warning, and only errors reach watch_tower.log). The failing alerts of 20-23 Nov were the error-spike flood: a probe in a long-queue worker logs in fine and one test send was accepted.

**Then 0.7.50:** `check_error_log_spike` memoized and throttled; WT-RULE-1043 pointed at Server (it had every Error Log as a candidate: 17+ min a long worker each hour, one email attempt per error). Rule run: 4.5 s.

**What we did:** new MCP tools `bench_deploy_and_update` (the dashboard's Deploy and update, returns at once) and `deploy_update_status` (build, bench, each site in one call); guard rule for the `sites` list; the two `*_and_wait` tools capped at 100 s under gunicorn's 120 s. 14 new tests pass on press-ctrl's bench Python; test_server (2 ssh-cert tests), test_deploy_flow (1) and test_help (18 tools without a category) fail the same way before and after.

**Files:** press/mcp_server/deploy_update.py (new), test_deploy_update.py (new), tools.py, deploy_flow.py, help.py, auth.py, scope/targets.py, scope/call_guard.py, dashboard/src/components/mcp/_tool_catalog.js, devbox_proxy/press_tools_catalog.json

**Next:** `scope/test_confidential.py` creates sites, so never run it against press-ctrl's database. Frontend catalog still lacks site_create and site_restore (parity audit). tools.py (1,000 lines) and deploy_flow.py (1,860) are over the 700-line gate: split them as their own task.

### Session 17 - 2026-11-23: site-config read in 0.2 s, Watch Tower rule for slow MCP calls (0.7.47)

**What we did:** a developer said MCP was slow from Antigravity. Server time per call was 17 to 490 ms except `site_config_get` (2 to 3 s); the rest of his 11 s was his own line (0.4 to 2.5 s to connect per request, against 0.004 s from the dev box). `site_config_get` now reads the two config files with the bench's plain Python instead of `bench console` (live: 0.19 to 0.21 s, secrets still hidden in the container). New hourly rule "MCP Calls Slow" (`check_mcp_calls_slow`) emails when a tool runs over 3 times its own 7-day average and over 1 s. Then 0.7.48: every Watch Tower window used the database `NOW()` (UTC on press-ctrl, Frappe writes Riyadh time), so "last hour" read 4 hours; 23 queries now use `now_sql()`. Found on the way: rule WT-RULE-1208 "Pending Bench Updates" always fails (`tabDeploy Candidate` has no `status`).

**Files:** press/mcp_server/file_ops.py, test_file_ops.py, press/watch_tower/alerts/mcp_alerts.py (new), alerts/__init__.py, press_alerts.py, press/__init__.py, CHANGELOG.md

**Next:** tests ran on press-ctrl's bench Python against the new files (press-ops `scripts/mcp-speed-2026-11-23/run_new_module_tests.py`), so no local Press bench is needed for module tests. `site_file_read` has the same console start (about 1.2 s); same change would apply.

### Session 16 - 2026-11-19: Web page previews select on the policy form (0.7.19)

**What we did:** one select "Web page previews" (Full or Sealed) on the policy form, saved through control center 0.1.3 `save_policy(preview_mode)`. Mount test drives the select through the mocked FormControl's props (the mock renders a select with no options, so the DOM value is always empty).

**Files:** dashboard/src/components/admin/AiPolicyForm.vue, policies-derive.js (+tests), policies-form-mount.test.js, press/__init__.py

**Next:** deploy order is control center 0.1.3 first, then this.

### Session 15 - 2026-11-17: Policies tab, seat policy, default policy (0.7.16)

**What we did:** phase 3 of the Basher team AI plan: Policies tab and policy page, Policy column and Manage seat select on Seats, default policy per site, Sanad AI sidebar child (only if the owner approved it), the prototype and form wording corrected (open point 18). Logic is in `policies-derive.js` (tested); no component mount tests exist in this repo (vitest runs in node), so templates are compile-checked.

**Files:** dashboard/src/components/admin/AiPolicies.vue, AiPolicyForm.vue, policies-derive.js (+tests), AiSeats.vue, pages/AdminPanel.vue, components/NavigationItems.vue, press/__init__.py

**Next:** click check of Job A and B on the non-production Press target of phase 0 D6 after the control center of phase 2 is deployed there; owner merges. frappe-ui Select drops empty option values, so "no policy" is the sentinel `__none__` (see `policies-derive.js`).

### Session 14 - 2026-11-07: MCP tokens follow the switched team, token list status tabs (0.7.10, 0.7.11)

**What we did:** switched to the OptiFlow team, the MCP panel still listed and issued main-team tokens: its 4 files used frappe-ui `call()`, which sends no `X-Press-Team`. PR #26 (0.7.10) adds `teamCall.js` and filters `list_my_tokens` by the current team; verified on press-ctrl (header b0qds9cdh9 binds and lists OptiFlow) and end to end (OptiFlow token MCPT-94950 sees only OptiFlow sites). PR #27 (0.7.11) splits the token list into Active / Revoked / Expired from an approved prototype (layout score 97). Both deployed to press-ctrl (ff-only, `yarn build` with the assets copied aside, web restart).

**Files:** dashboard/src/components/mcp/teamCall.js, IssueTokenDialog.vue, MCPActiveTokensBody.vue, MCPRecentCallsBody.vue, pages/devtools/mcp/MCPPanel.vue, press/mcp_server/dashboard.py, press_mcp_token/test_press_mcp_token.py, docs/prototypes/mcp_token_status_tabs_prototype.html, press/__init__.py

**Next:** the regression test was not run (no local Press bench; tests on press-ctrl hit prod). Projects Hub project PRS holds the prototype and 3 decisions. Wiki: [03-integrations/mcp-server.md](docs/wiki/03-integrations/mcp-server.md) "Which team a token has".

### Session 13 - 2026-11-06: owner Dev Mode gate, Dev tab cards, Code Server first launch (0.7.8, 0.7.9)

**What we did:** the owner of Accurate Systems (u5) was refused Enable Dev Mode; `require_team_role_flag` gained `owner_passes`, used only by the two dev toggles (PR #23, 0.7.8). His team's `enabled_features` lacked `code_server` (added). His first Code Server launch failed on two agent races: fixed in press-agent on all 4 servers (see press-ops CHANGELOG 2026-11-06). The Dev tab Dev Mode card always showed Disabled and the Code Server card had no failed state: PR #24 (0.7.9), card moved to `SiteDevCodeServerCard.vue` with 11 vitest tests. Both deployed to press-ctrl (web restart; 0.7.9 also `yarn build` after copying assets aside, tag `safety/pre-devtab-20261106`).

**Files:** press/press/doctype/team/press_role_bridge.py (+test), site.py, bench.py, dashboard/src/components/SiteDevTab.vue, SiteDevCodeServerCard.vue, code-server-derive.js (+test), press/__init__.py

**Next:** nothing open here. Lesson: [08-lessons/2026-11-06](docs/wiki/08-lessons/2026-11-06-owner-gate-and-code-server-first-launch.md).

### Session 12 - 2026-10-31: Take Backup Database only / Full backup (0.7.6)

**What we did:** the backup dialog's files checkbox was hidden unless physical backup was enabled; it is now an always-shown choice (PR #20), rendered from source in the offline harness (13/13 flow checks, screenshots in `docs/prototypes/take-backup-db-or-full/`), approved, and deployed to press-ctrl with the usual snapshot + ff-only steps (rollback tag `safety/pre-take-backup-20261031`).

**Files:** dashboard/src/components/site/SiteScheduleBackup.vue, dashboard/src/objects/site.js, press/__init__.py

**Next:** upstream's Backup Schedule dialog only if asked (needs its site.py backend).

### Session 11 - 2026-10-30: confidential PIN gate, upstream UI port, infra tree, log retention (0.7.2 to 0.7.5)

**What we did:**
1. Closed the confidential-site gap: the Admin PIN now guards the desk login and every MCP tool (PR #14); an MCP token unlocks a confidential site only with the PIN typed when it is issued.
2. Ported upstream's benches list with nested sites and the prototype sidebar (PR #15), then the infrastructure tree, the server Benches tab and full-width pages (PR #16), Bench Shell Log / Agent Job retention (PR #17) and 14px list names (PR #18).
3. Deployed 0.7.2, 0.7.3, 0.7.4 and 0.7.5 to press-ctrl with snapshot + ff-only + post-state compare (scripts in the press-ops repo); removed 4.5M old log rows (13 GB -> 3.3 GB).
4. Rendered every Vue change offline in a harness (`press-ops/tools/dashboard-render-harness/`), never on the live panel.

**Files:** site.py, mcp_server/scope/confidential.py, call_guard.py, auth.py, press_mcp_token.json, IssueTokenDialog.vue, pages/benches/list/*, AppSidebar*.vue, ServerChildRows.vue, infra_board.py, objects/server.js, bench_shell_log.py, agent_job.py, hooks.py

**Watch out:** after a `hooks.py` change check `frappe.get_hooks` in a fresh process; the Redis `app_hooks` key kept the old hooks (second time, see 08-lessons/2026-10-30). "Too bold" text was a size problem (no `text-*` class = 16px).

**Next:** user rotates the Admin PIN; commit the generated `dashboard/auto-imports.d.ts`.

### Session 10 - 2026-09-24: MCP team isolation + private OptiFlow team

**What we did:**
1. Moved server accurate-portainer, its 6 benches and 5 live sites into a new independent team "OptiFlow - Prod" (`b0qds9cdh9`) so the main team's developers cannot see them. Owner is a separate account (`optiflowsys1@gmail.com`); the owner stays a member and is System Manager.
2. Found that a main-team MCP token could still reach OptiFlow's sites. Audited all 84 MCP tools with a workflow (59 confirmed cross-team paths) and closed them at the MCP layer in `press/mcp_server/scope/` (PR #11), after splitting `server.py` (1001 to 677 lines).
3. Fixed the default team for a user who owns two teams (PR #9 for MCP, PR #10 for the dashboard), the Switch Team labels (PR #8), and `mint_dashboard_login_url` (PR #12).
4. Deployed each PR the same way: merge into `cloudflare-dns`, fast-forward `apps/press` only on press-ctrl as `frappe`, import-check, `yarn build` only for Vue changes, restart `frappe-bench-web:` only. Snapshot of all apps' uncommitted work taken first; rollback tag `safety/pre-mcp-isolation-20260924`.

**Files:** press/mcp_server/scope/ (new: targets, teams, call_guard, results, arg_safety, test_login), server.py, auth.py, dashboard.py, audit.py, press/utils/__init__.py, press/api/client.py, dashboard/src/components/SwitchTeamDialog.vue

**Watch out:** `bench update` must not be used on press-ctrl while `daman_backup`, `frappe_theme_switcher`, `sanad_ai_control_center` and `sanad_business_intelligence_ai` carry uncommitted work (4.4 MB in the last one). `bench-update-safe` pre-flight currently stops on 8 root-owned files in `env/`.

**Next:** finish and deploy `fix/mcp-isolation-hardening` (re-verification findings).

### Session 9 - 2026-06-19: MCP bench-control tools + arg-alias fix + dev-box proxy

**What we did:**
1. Added 10 Release-Group bench-control MCP tools (bench_ops.py) so an agent composes a bench (add/remove/switch app, versions, branches, rename, redeploy, archive, rebuild, create) without the Desk. Catalog 72 to 82.
2. Fixed the recurring "missing required args" agent stall: _normalize_arg_aliases() in server.py rewrites site/bench/name to the canonical arg before validation, guarded so clone_site/bench_deploy stay untouched.
3. Registered all 10 in the dashboard _tool_catalog.js + rebuilt the Vue dashboard (yarn build).
4. Wrote a dev-box stdio proxy (devbox_proxy/) so Claude Code (type:stdio) can call the Frappe-RPC MCP; wired as "press-cloud" in ~/.claude.json (token MCPT-2465 via get_password). 6 tests added (module 45 green).

**Files:** press/mcp_server/bench_ops.py (new), server.py (alias norm + scoping), tools.py (10 entries + fragments), dashboard/src/components/mcp/_tool_catalog.js, press/mcp_server/test_server.py, press/mcp_server/devbox_proxy/ (new)

**Decisions:**
- Arg aliases fixed server-side, not in agent guidance: a guide cannot stop agents guessing; normalization makes the natural name work.
- Press MCP is a Frappe single-call RPC, not MCP-protocol, so a stdio proxy bridges it (type:http cannot talk to it directly).
- token_plaintext is a Password field: read with doc.get_password(), not db.get_value (returns the encrypted value and fails auth).

**Commits:** bb72c6ee0, 475ad4196, 9de191ad9, 9ee6d764f.

**Lesson:** Frappe Password fields return the ENCRYPTED value via db.get_value; use get_password() to read the usable plaintext.



### Session 8 - 2026-06-07: Infrastructure dashboard polish, two code-reviews, Gate-0 self-diagnosis

**What we did:**
1. Shipped the Plan-2b Infrastructure dashboard live, then fixed 3 hand-test bugs: Servers/Infrastructure toggle moved inline, server CPU/Disk probes added to host_probes, and a bespoke Notifications page replacing the bare ObjectList.
2. Two BIG /code-review passes (dashboard + managed-host backend); implemented the approved DRY/robustness/test fixes (python tests 13 to 20, vitest 35).
3. Gate-0 long-term fix: the control plane no longer fails silently. classify_conn_error + Managed Host.last_error + a gate0_status() banner name exactly what is missing to connect a managed host.
4. Proved the managed-host adapter/tunnel/control/logs cycle on real Docker via a throwaway CA-free sidecar, then tore it down (press-ctrl restored, 0 managed hosts).

**Files:** `press/api/infra_board.py`, `press/infra/adapters/ssh_docker.py`, `press/press/doctype/managed_host/`, `dashboard/src/pages/infrastructure/*`, `dashboard/src/pages/notifications/*`, `docs/infra-board/2026-06-06-plan-2b-*.md`

**Decisions:**
- CA-free demo sidecar (frappe default key, `_attach_cert` fails open) to prove the cycle without provisioning Gate 0; a real registration still needs Gate 0 (CA + control-plane key + socket-proxy).
- Surface failures over silent best-effort: every connection error now carries an actionable reason.

**Commits:** 1c4013b6, a8ad60db, 5cdd7cfa, ba0955b5, 12416b35, c04bc3ef, 20a00cf0 (+ docs). HEAD 8d6201606.

**Lesson:** alpine `adduser -D` leaves the account password-locked (`!`), which sshd reports as "invalid user" even for pubkey auth. Fix the shadow field `!` to `*`.

### Session 7 — 2026-05-06: get_bench_update double team-check + router.js defensive redirect + press-f1 MariaDB firewall

**What we did:**
1. Diagnosed and fixed deploy-button logout bug — two-part root cause
2. Responded to Hetzner abuse report — secured press-f1 MariaDB port 3306

**Fix 1 — bench_update.py:175**: Added System User bypass to second team check in `get_bench_update()`. The `@protected("Release Group")` decorator exempts System Users, but the inner function had its own team check that blocked everyone. 1-line fix.

**Fix 2 — router.js:712-717**: Replaced `logoutWithTeamError()` (which calls `session.logout.submit()` and destroys the session) with `localStorage.removeItem("current_team")` + `window.location.href="/app"`. Team PermissionError != session invalid.

**Fix 3 — press-f1 firewall**: MariaDB port 3306 was open to internet. Added iptables rules: ACCEPT from press-ctrl, Docker bridge (172.17.0.0/16), localhost; DROP everything else. Installed iptables-persistent. bind-address unchanged (bench containers connect via public IP).

**Files:** `bench_update.py`, `router.js`, `DEVLOG.md`, `team-roles-permissions.md`, `press-ctrl-stability-runbook.md`

**Decisions:**
- Fix 1 is architectural (aligns two inconsistent permission checks)
- Fix 2 is defense-in-depth (team error should never destroy session)
- Fix 3: firewall-level fix (can't change MariaDB bind-address without breaking Docker bench containers)
- Kept 5-second timeout → logout fallback as safety net
- Pushed via Hetzner dev box (press-ctrl deploy keys are read-only)

---

## Session Archive

### Session 6 — 2026-05-05: Vue auto-logout root cause (bare frappe.throw → ValidationError)
**What we did:** Changed `Team.get_doc` throw to explicit `PermissionError` + Vue one-shot fallback reset to `window.default_team`. Built and shipped.
**Files:** `press/api/team.py`, `dashboard/src/router.js`
**Decisions:** Bare `frappe.throw(string)` defaults to `ValidationError` — always pass explicit exception type in dashboard-reachable code paths.

### Session 5 — 2026-05-05: Disable simultaneous_sessions cap entirely
**What we did:** Set cap to 0 (unlimited), renamed constant, backfilled all team-member users. Cap and auto-logout were fighting each other.
**Files:** `team_roles.py`, patch `disable_team_member_session_cap`
**Decisions:** The cap loses against a frontend auto-logout loop. Right fix is the loop, not the cap value.

### Session 4 — 2026-05-05: simultaneous_sessions cap raised to 50
**What we did:** Bumped from 10 to 50. Still wasn't enough — led to Session 5.
**Files:** `team_roles.py`
**Decisions:** Underestimated the dashboard's session creation rate.

### **Session:** Press Role + simultaneous_sessions + actionable 403 messages | **Date:** 2026-05-05
**What we did:** Diagnosed and fixed Vue auto-logout loop caused by bare frappe.throw defaulting to ValidationError. Changed Team.get_doc to explicit PermissionError + added one-shot localStorage fallback.
**Files:** `press/api/team.py`, `dashboard/src/router.js`
**Decisions:** Bare frappe.throw(string) defaults to ValidationError — always pass explicit exception type in dashboard-reachable code paths.


## Session Archive

### Session 2026-05-05: Press Role + simultaneous_sessions + actionable 403 messages
**What we did:** Shipped 3 commits (`ce99c03c2d`, `639335ef2b`, `020eb9892c`) diagnosing two related permission failures + 4 long-term guards. Marco's "Function … is not whitelisted" was `simultaneous_sessions=2` evicting his older browser tabs (NOT a missing decorator — Frappe's `is_whitelisted` raises identical wording for both causes). His Deploy 403 was the OptiFlowERP Developer Press Role having all 18 booleans = 0 — a silent lockout from a half-configured role. Bumped 5 affected users to 10 + added `ensure_session_cap` after_insert hook on Team Member so future invites are safe. Press Role now pre-ticks a 7-flag Developer baseline via `before_insert` + warns on zero-flag lockouts via `validate`. Vue dashboard 403s now name the missing flag — *"Ask your team admin to enable 'all_release_groups' on your Press Role."* New 279-line admin wiki guide explains the two parallel permission systems, all 18 Press Role flags, 5 preset recipes, and a SQL recovery playbook.
**Files:** press/press/doctype/team/team_roles.py, press/press/doctype/press_role/press_role.py, press/api/client.py, press/patches/v0_0_5/bump_team_member_session_cap.py, press/patches.txt, docs/wiki/01-backend-development/team-roles-permissions.md, DEVLOG.md, CHANGELOG.md.
**Decisions:** `simultaneous_sessions` cap = 10 (generous enough for normal multi-tab use, tight enough that one leaked cookie can't run unbounded); Press Role default = Developer baseline (7 of 18 flags); empty-role warning is `msgprint` not `throw` (placeholder roles still allowed); hint-aware errors in `press.api.client` only — extension to `team_guard` decorators deferred.

### Session 2026-04-29: Bench-watch polish + Log Server end-to-end
**What we did:** Shipped 22 commits across 3 areas. Fixed dashboard_fields whitelist class of bug on Bench + Site (3 missing fields). Built BenchWatchStatus polling panel + DevFlowsGuide 3-tab guide. Patched bench-git-setup to auto-rewrite SSH origin → HTTPS. Cleaned sales_force_server_app's Windows-built node_modules-backup. Wrote ghost-pending site recovery scheduler. Stood up ElasticSearch + Kibana + Filebeat on press-ctrl: tradeingdemov15.sandbox.mvpstorm.com Compute panel now shows real 0.00082 hours from indexed Frappe request logs. Unified the two guide cards' styling. Added 33 unit tests across 4 modules. Wrote runbook for log-server ops + 5 setup gotchas.
**Files:** bench_dev_watch.py + tests, BenchWatchStatus.vue, DevFlowsGuide.vue, ReleaseGroupActions.vue, SiteDevTab.vue, ensure_team_access in press.utils, recover_ghost_pending_sites in site.py, /opt/log-server/ Docker stack on press-ctrl, /etc/filebeat/filebeat.yml on press-f1, Log Server doctype record + Press Settings.log_server, docs/runbook/log-server.md, docs/plans/{2026-04-29-press-watch-polish.md, 2026-04-29-press-log-server-setup.md}
**Decisions:** Self-host ES on press-ctrl (no new VM); ILM disabled (workaround for nginx 405); both guide cards now rounded; bench-watch lives only in tmpfs (no supervisord yet); Frappe-version skew on `request.counter` is documented not patched.

### Session 2026-04-26: Dev Actions synthesis (merge of two parallel implementations)

### Active Task
Synthesize merged Dev Actions panel: take ours's UI shell + theirs's working Code Server backend + theirs's RG actions card. User decisions: Q1=B (keep RG actions card), Q2=B (proxy:2222 cert path), Q3=C (hybrid cert flow), Q4=B (any-key cert lookup). Hard rule: don't touch Code Server flow.
- [x] Safety preservation: 5 stashes + cloudflare-dns tip + 8.9MB untracked tar pushed to Veela-Beauty `safety/*` branches
- [x] Q4 fix: `get_ssh_certificate` iterates all enabled SSH keys
- [x] `log_error` bug fixed in `restart_code_server` (was NameError)
- [x] `get_vscode_remote_url` in sibling `bench_vscode.py` (file-size budget compliant)
- [x] `ReleaseGroupActions.vue` synthesized: ours's UI + theirs's bottom RG-actions card + `can_use` gate
- [x] `VSCodeLaunchDialog.vue` Q3=C hybrid: 4 cert states (no_key / valid_cert / one_key_no_cert / multi_key_no_cert)
- [x] Wiki page + plan + prototypes ported
- [ ] User: push to GitHub remotes
- [ ] User: build + restart on press-ctrl

### Key Files (current shape)
**`dashboard/src/components/group/ReleaseGroupActions.vue`** (SYNTHESIZED, 579 lines)
Per-bench section + status pill + Code Server KV panel (eye-toggle + copy buttons) + 4-tile action grid + bottom Release Group Actions card. Code Server panel collapses to "not enabled on team plan" when `can_use === false`. `Promise.allSettled` parallel status fetch with fail-open `can_use:true` on errors.

**`dashboard/src/components/group/VSCodeLaunchDialog.vue`** (NEW, 366 lines)
Q3=C hybrid cert flow. `certState` computed picks one of 4 branches: no_key (link to Settings), valid_cert (compact panel + Launch button + renew link), one_key_no_cert (single Generate-and-Launch button), multi_key_no_cert (full multi-step flow with key picker). Calls theirs's `get_ssh_certificate` and `generate_ssh_certificate` APIs.

**`press/press/doctype/bench/bench_dev_overview.py`** (MODIFIED, 816 lines — net -9 from 825)
`get_ssh_certificate` now iterates all enabled SSH keys, returns first valid cert (default wins ties). `restart_code_server`'s `log_error` references replaced with `frappe.log_error(title=..., message=str(e))`. All other Code Server methods byte-for-byte unchanged from production tip `57024889be`.

**`press/press/doctype/bench/bench_vscode.py`** (NEW, 32 lines)
Sibling file housing `get_vscode_remote_url` — placed outside `bench_dev_overview.py` because that file is over the 700-line hard limit. Returns `vscode://vscode-remote/ssh-remote+<bench>@<proxy>:2222/home/frappe/frappe-bench`. Reuses `_ensure_team_access`, validates bench name regex, i18n via `_(...)`.

**`press/press/doctype/bench/test_bench_vscode.py`** + new tests in `test_bench_dev_overview.py` (20 tests, all pass via `python3 -m unittest`)

### Decisions
- **Don't touch Code Server flow** — every method except the bug-fix in `restart_code_server` is byte-identical to production.
- **Sibling file for `get_vscode_remote_url`** — `bench_dev_overview.py` is at 825/816 lines (over 700 hard limit), so adding new code went into `bench_vscode.py`. Same pattern as the team has used elsewhere ("Sibling files over editing upstream").
- **Port 2222 / proxy / cert** for VS Code Remote-SSH (Q2=B) — matches the canonical SSH cert flow `SSHCertificateDialog.vue` documents. Theirs's deployed `frappe@server:22000+offset` direct path bypasses certs and is harder to audit.
- **Q3=C hybrid** — one-click cert mint for default-key users, full multi-step dialog for multi-key power users. Single line of code change between branches.
- **Q4 — any-key cert lookup** — iterates `User SSH Key` records, prefers default; previously only checked `is_default=1` (broke for users who minted certs for non-default keys via the picker).
- **Bottom RG-actions card kept** — these are real Release Group doctype actions (deploy / update / clone), not duplicates. Re-added per Q1=B.

### Next Steps
1. User: `git push` to whichever remote(s) they want (Veela-Beauty fork + accurate-systems upstream).
2. User: deploy on press-ctrl: `git -C apps/press fetch + checkout feat/dev-actions-merged + bench build --app press --force + supervisorctl restart`.
3. (Tech debt) `bench_dev_overview.py` is at 816 lines — over the 700-line hard limit. Should be split into smaller modules: `bench_ssh.py`, `bench_console.py`, `bench_codeserver.py`, etc. Out of scope here.
4. (Tech debt) `ReleaseGroupActions.vue` at 579 lines — over the 500-line soft limit. Future: extract `<CodeServerPanel>` and `<DevActionTiles>` siblings.
5. (Pre-existing) Other test files in `press/press/doctype/bench/` (`test_bench_dev_panel.py`, etc.) fail at import-time due to `_ensure_team_access` transitively importing `frappe.utils`. Pre-existing scaffold issue, not in scope.

### Watch Out
- `bench_dev_overview.py` is OVER the 700 hard limit. Any future feature MUST go in a sibling file or split this one first.
- VS Code Desktop must be installed locally for the `vscode://` URL to work. Browser asks the first time. Wiki documents the copy-URL fallback.
- `ClickToCopyField` is NOT globally registered (per `dashboard/src/components/global/register.js` which only globs `global/*.vue`). Components using it MUST `import ClickToCopyField from '../ClickToCopyField.vue'`. The reference `SSHCertificateDialog.vue` lacks this import — latent bug that hasn't surfaced.
- 5 git stashes that were on press-ctrl have been preserved as `safety/stash-*` branches on Veela-Beauty/press. Don't lose them.

---

## Session Archive

### Session 2026-04-26 (afternoon): Dev Actions synthesis
**What we did:** Discovered another agent had built parallel "Local VS Code" feature on `cloudflare-dns` (commits `f76f2c6b65` + `57024889be`) over the past 3 days while we were doing the brainstorm + prototype + plan + implementation flow on a separate branch. Stopped before deploy. Compared both implementations feature-by-feature in `/tmp/synthesis-report.md`. User picked merged path: ours's UI shell + theirs's `can_use` gating + theirs's bottom RG-actions card + ours's `proxy:2222` cert path + Q3=C hybrid cert flow + Q4 any-key fix. Created `feat/dev-actions-merged` off theirs's tip and synthesized in 8 commits. Preserved theirs's 5 uncommitted stashes + 8.9MB untracked files as safety branches on Veela-Beauty.
**Files:** ReleaseGroupActions.vue (synthesized 579), VSCodeLaunchDialog.vue (NEW Q3=C hybrid 366), bench_dev_overview.py (Q4 fix + log_error fix, -9 lines), bench_vscode.py (NEW sibling 32), test files (+8 tests, 20 pass total), wiki + plan + prototype docs ported.
**Decisions:** Use sibling file when host file is over 700 lines. Don't touch working Code Server backend. Synthesis branch off theirs's tip rather than rebase ours onto theirs (less conflict risk). Safety branches BEFORE any merge work.

### Session 2026-04-26 (morning): Dev Actions redesign (now superseded by afternoon synthesis)
**What we did:** Original brainstorm + prototype + 8-task subagent-driven implementation on `feat/dev-actions-redesign`. Approved prototype, two-stage code reviews per task, 16-test backend, 521-line restructured component. Pushed to Veela-Beauty before discovering the parallel work — see afternoon session for resolution.
**Files:** Same files; superseded by `feat/dev-actions-merged`. Branch retained as `feat/dev-actions-redesign` for reference.

### Session 2026-04-03: Deploy Page + Create App + Dev Tab + Infrastructure
**What we did:** Fixed deploy page blank screen, added 7 UX enhancements (auto-refresh, stage groups, colored badges, progress bar, failure banner, retry buttons, duration comparison). Built Create New App feature. Built Dev tab local app creation + Push to GitHub. Fixed press-f1 disk full (100% → 39%, expanded 75G → 150G). Cleaned roseline_app git repo.
**Files:** DeployCandidate.vue, build_diagnostics.py, create_app.py, CreateAppDialog.vue, SiteDevTab.vue, bench_app_management.py, bench_dev_overview.py
**Decisions:** Sibling files for APIs, git -C instead of cd in docker_execute, daily cleanup cron

### Key Files (current shape)
**`dashboard/src/pages/DeployCandidate.vue`** (MODIFIED, 685 lines)
Enhanced deploy build page: loading state, failure banner with step details, colored badges,
stage-grouped collapsible steps, auto-refresh, progress bar with estimate, retry/cancel/force buttons.

**`press/press/doctype/bench/bench_app_management.py`** (NEW, 148 lines)
Local app creation + GitHub push APIs. create_app_locally runs bench new-app inside container.
init_github_for_app creates repo, pushes, registers in Press.

**`press/api/create_app.py`** (NEW, 195 lines)
GitHub-first app creation. Scaffold → create repo → push → register → auto-add to bench.
GitHub account selector (user + orgs). Team token with global fallback.

**`press/press/doctype/deploy_candidate_build/build_diagnostics.py`** (NEW, 37 lines)
get_failure_details API — returns failed step, stage, output, progress.

**`dashboard/src/components/SiteDevTab.vue`** (MODIFIED, 612 lines)
Dev tab: New App button (dev benches only), Create App dialog, Push to GitHub dialog,
git status filtered by site apps, GitHub account selector.

### Decisions
- **Sibling files over editing upstream**: All new APIs in separate .py files to avoid merge conflicts
- **git -C over cd**: docker_execute doesn't expand $() subshells — use git -C per app
- **Daily cleanup cron**: press-f1 at 3 AM — prune images >72h, build cache, /tmp, journals
- **Docker logs weekly**: Truncate Sunday only (kept for debugging)
- **Global GitHub token fallback**: OK for self-hosted with trusted teams

### Next Steps
1. "Add to other benches" picker after GitHub push
2. Stabilize docker_execute for compound commands (investigate agent shell handling)
3. Split bench_dev_overview.py if it approaches 600 lines

### Watch Out
- docker_execute $() subshells expand on HOST not container — never use subshells
- Press benches use detached HEAD (commit hash) not branches — `has_remote` is false for all
- `rg.add_app()` expects `{name, title, repository_url, branch}` not `{app, source}`

---

## Session Archive

### Session 2026-04-03: Deploy Page + Create App + Dev Tab + Infrastructure
**What we did:** Fixed deploy page blank screen, added 7 UX enhancements (auto-refresh, stage groups, colored badges, progress bar, failure banner, retry buttons, duration comparison). Built Create New App feature. Built Dev tab local app creation + Push to GitHub. Fixed press-f1 disk full (100% → 39%, expanded 75G → 150G). Cleaned roseline_app git repo.
**Files:** DeployCandidate.vue, build_diagnostics.py, create_app.py, CreateAppDialog.vue, SiteDevTab.vue, bench_app_management.py, bench_dev_overview.py
**Decisions:** Sibling files for APIs, git -C instead of cd in docker_execute, daily cleanup cron

### Session 2026-11-21 to 22: Watch Tower section v2, Apps page, dashboard fixes, alert emails
**What we did:** Press 0.7.28 to 0.7.31 rebuilt the Watch Tower pages (SVG charts, client page, pages of 6, Apps page and app page; 0.7.29 fixed tiles drawn as grey buttons). 0.7.37 made `Header` draw its `#actions` slot (7 pages never showed their buttons). 0.7.38 moved search to the top bar and made a menu group open beside the page. 0.7.39 fixed Watch Tower alert emails that were never sent (wrong SMTP login id, cached empty config).
**Files:** `dashboard/src/pages/watch-tower/*`, `dashboard/src/components/NavigationItems.vue`, `press/watch_tower/email_branding.py`
**Docs (0.7.40):** new `docs/wiki/02-frontend-development/watch-tower-section.md`, new `docs/wiki/08-lessons/2026-11-22-watch-tower-alert-emails-never-sent.md`, updated `docs/wiki/01-backend-development/team-roles-permissions.md` (developers hold DevOps Admin, never Platform Admin).
**Decisions:** Hub deploys first when a page needs a new read; every hub read from Press is GET only.

## Mistakes & Lessons
### 2026-04-03 - bash -c wrapping broke shell variables
**What happened:** Wrapped docker_execute commands in `bash -c '...'` to fix OCI error
**Root cause:** The agent already uses sh -c, so nesting quotes broke variable expansion
**How we fixed it:** Reverted to individual `git -C` commands per app
**Lesson:** docker_execute subshells expand on HOST. Use git -C, never cd + subshells.

### 2026-04-03 - rg.add_app() silently failed
**What happened:** Created app registered in Press but never appeared in bench
**Root cause:** `add_app()` expects `{name, title, repository_url}` but got `{app, source}`
**How we fixed it:** Passed correct keys matching the Release Group's add_app signature
**Lesson:** Press API contracts aren't always obvious — test the actual method before assuming.

### 2026-04-03 - Deploy page blank screen
**What happened:** Deploy page showed blank white screen for any build
**Root cause:** frappe-ui document resource has `.get.loading` not `.loading`. `v-if="deploy"` showed nothing when doc was null.
**How we fixed it:** Added loading state, error state, and optional chaining throughout

### 2026-04-29 - dashboard_fields whitelist silently drops fields
**What happened:** "Mark/Unset Dev Bench" toggle text never reflected reality; Watch panel never appeared even after marking dev; Site Overview Storage/Database stayed at 0 despite real data in DB.
**Root cause:** `Bench.dashboard_fields` and `Site.dashboard_fields` are class-level tuples that Press's `press.api.client.get*` methods use as filter whitelists. Fields requested by the dashboard but missing from the tuple are silently stripped from the response. No error, no warning.
**How we fixed it:** Added `is_development_bench` to `Bench.dashboard_fields` and `current_cpu_usage` / `current_database_usage` / `current_disk_usage` to `Site.dashboard_fields`. Wrote regression tests asserting both fields stay in the tuple.
**Lesson:** When a Frappe Press dashboard panel shows 0/null/false despite the DB having a value, FIRST check the doctype's `dashboard_fields` whitelist before debugging anywhere else. Same class of bug bit 3 different fields in one session.

### 2026-04-29 - Log Server kibana_password drift = silent 401
**What happened:** Compute panel showed 0 hours even after ES + Filebeat were shipping real data and indices had thousands of `transaction_type=request` docs.
**Root cause:** When I created the Log Server doc via `frappe.get_doc({...}).insert()`, the heredoc env var didn't expand cleanly on one path — the kibana_password ended up as a different random hash than what nginx's htpasswd file expected. Press's `get_current_cpu_usage` posts to ES with `auth=("frappe", get_decrypted_password(...))`. Got 401. The function catches all exceptions and returns 0. No error visible to user.
**How we fixed it:** Verified htpasswd password prefix matched stored kibana_password prefix. They didn't. Updated the Log Server doc with the correct password.
**Lesson:** When ES infra is in place but Press still shows 0, do `requests.post` directly with the password Press would use — see if you get 200 or 401. Don't trust silent failures.

### 2026-04-29 - Filebeat ILM PUT 405 through nginx proxy
**What happened:** Filebeat connected to ES but kept retrying with errors, never indexed anything for monitor.json.log.
**Root cause:** Filebeat 7.x tries to PUT to a date-math URL like `<filebeat-7.17.29-{now/d}-000001>` during ILM (Index Lifecycle Management) setup. ES expects POST for these and returns 405 Method Not Allowed when receiving PUT. Through our nginx reverse proxy this was unrecoverable.
**How we fixed it:** Added `setup.ilm.enabled: false` + `setup.template.enabled: false` to `/etc/filebeat/filebeat.yml`. Filebeat falls back to creating daily indices by date suffix (e.g. `filebeat-7.17.29-2026.04.29`) without ILM rollover.
**Lesson:** When Filebeat → ES errors with 405, check ILM setup first. ILM via reverse proxy needs nginx to either accept PUT on those URLs or be disabled at filebeat level.

### 2026-04-29 - Older Frappe sites don't emit request.counter
**What happened:** Some sites' Compute panels showed 0 even with real traffic in ES.
**Root cause:** Frappe's `monitor.json.log` includes `request.counter` (CPU microseconds per request) only on newer versions (v15+). Older sites log `request.{ip,method,path,status_code}` without counter. Press's `get_current_cpu_usage` reads `hits[0]["_source"]["json"]["request"]["counter"]` — None gets `.get(..., 0)` → 0.
**How we fixed it:** Documented as known limitation. Sites need Frappe upgrade for compute tracking.
**Lesson:** Press features that depend on log shape are coupled to Frappe versions. Test on a representative site, not just one.

### 2026-04-29 - Windows-built node_modules in Linux Docker build
**What happened:** Bench builds for bench-0011 failed repeatedly (~5 fails/hour). Each failure ~4 min wasted before user could see the error.
**Root cause:** sales_force_server_app's `main` branch had `node_modules-backup/` (619 files) committed by a developer who ran `npm install playwright` on Windows. The package.json files inside referenced `C:/Users/VICTUS/AppData/Roaming/npm/...` paths. yarn on Linux scanned these on `bench get-app` and failed immediately. Rename `node_modules/` → `node_modules-backup/` didn't help — yarn still scans subdirs.
**How we fixed it:** Removed all `*-backup/` dirs and `*-backup` files. Added entries to `.gitignore`. Committed.
**Lesson:** Apps in any build pipeline must add `node_modules/`, `node_modules-*/`, `*-backup/`, `playwright-report*/`, `test-results*/` to `.gitignore` from day 1. Once Windows artifacts get committed, even renamed they'll break Linux builds.
**Lesson:** Always add loading + error UI states. Never trust that a resource loads.

### 2026-05-05 - "is not whitelisted" 403 misdiagnosed as missing decorator
**What happened:** Marco/Mahmoud reported `Function press.press.doctype.bench.bench_dev_overview.restart_code_server is not whitelisted` toast on the dashboard. The function IS `@frappe.whitelist()`-decorated and IS in `frappe.whitelisted` (verified by importing the module fresh in `bench console`). Yet 401/403 alternated with 200 for the same user in the same minute.
**Root cause:** `User.simultaneous_sessions = 2` (Frappe default) evicted Marco's older browser tabs every time he opened a 3rd. The kicked tab's next request went through with a Guest cookie. `frappe.is_whitelisted()` (frappe/__init__.py:866) raises identical wording — *"You are not permitted to access this resource. Login to access. Function X is not whitelisted."* — for BOTH the missing-decorator case AND the guest-not-allow_guest case.
**How we fixed it:** Bumped affected users 2 → 10 directly. Added `MIN_SIMULTANEOUS_SESSIONS = 10` + `ensure_session_cap` `after_insert` hook on Team Member so future invites can't trip on this. Patch v0_0_5/bump_team_member_session_cap backfilled existing users.
**Lesson:** When you see "is not whitelisted" but the source has the decorator, run `frappe.whitelisted` introspection in `bench console` to confirm registration. If registered but the error persists, the user is Guest at the moment of the call — investigate session limits, cookie state, or auto-logout flows. Same wording for two different bugs.

### 2026-05-05 - Press has TWO permission systems and they are easy to confuse
**What happened:** Admin granted Marco "all team role permissions" via the Team Member dropdown. Marco still got 403 on Deploy. Spent 20 minutes hunting the wrong bug (whitelist registration, team header, CSRF) before finding the real cause.
**Root cause:** Press has **two parallel permission systems**:
- `Team Member.press_role` STRING field (Owner / Platform Admin / DevOps Admin / DevOps User / Developer / Implementor / Viewer) — gates `DEFAULT_FEATURES` (Code Server, SSH Access, Dev Tools — feature visibility).
- Separate `Press Role` doctype with 18 boolean flags (`allow_bench_creation`, `all_release_groups`, etc.) — gates per-resource access (Bench, Site, Server, Deploy, Billing).

Granting role A does NOT grant role B. A new Press Role created via the dashboard's Manage Team → Roles UI starts with **every flag = 0** — total lockout for any member assigned to it.
**How we fixed it:** Flipped all 18 flags = 1 on both team Press Role rows. Added `before_insert` to pre-tick a Developer baseline on new roles. Added `validate` warning when a role with users assigned has every flag at 0. Wrote 279-line wiki guide explaining the two systems, all 18 flags, 5 preset recipes, and a SQL recovery playbook.
**Lesson:** Never assume "I gave them a role" means "they have access." In Press that involves at least 5 different doctypes/fields. The wiki guide at `docs/wiki/01-backend-development/team-roles-permissions.md` is now the source of truth — reference it whenever debugging "Not permitted" toasts.

### 2026-05-05 - GitHub repo redirect makes `git fetch upstream` silently stale
**What happened:** After pushing my commit to `accurate-systems/press cloudflare-dns` from a local clone, `git fetch upstream` on press-ctrl returned STALE content (no error, no warning). `git reset --hard upstream/cloudflare-dns` rolled HEAD BACKWARDS by 2 commits.
**Root cause:** `accurate-systems/press` is now a GitHub redirect to `Veela-Beauty/press`. The redirect does respect pushes (with a deprecation note in stderr) but the fetch refspec doesn't follow it cleanly — old fetch metadata can get served. press-ctrl already has both `upstream` (= accurate-systems) and `veela` (= Veela-Beauty) remotes; only `veela` is canonical.
**How we fixed it:** `git fetch veela cloudflare-dns` returned the right SHA. Reset to `veela/cloudflare-dns` to recover.
**Lesson:** When a GitHub repo moves, deploy boxes still have the old remote name. Prefer the canonical new-location remote (`veela` here) for `git reset` operations. Eventually update the `upstream` URL or remove it to avoid future confusion.


### 2026-05-05 - simultaneous_sessions=10 not enough — eviction loop continued
**What happened:** Bumped the cap from 2 to 10 globally + added after_insert hook for new invites. Problem appeared "fixed." 1-2 hours later Marco was at 12 active sessions, Mahmoud at 34 — both above 10. Vue dashboard kept showing 403/INVALID_TEAM redirects. `clear_old_sessions` on each fresh login was still evicting the OLDEST excess SIDs, which were the cookies of legitimately active browser tabs.
**Root cause:** Underlying Vue dashboard bug auto-logs the user out whenever `getTeam()` errors with ValidationError, which fires on intermittent transient conditions. Each auto-logout triggers a fresh login, which creates a new session and evicts an old one. Cap=10 gave only 8 evictions of buffer before a freshly-evicted SID belonged to a tab the user actively had open. The death spiral continued because the dashboard kept feeding fresh sessions in.
**How we fixed it (workaround):** Bumped cap to 50 in `MIN_SIMULTANEOUS_SESSIONS`. Marco/Mahmoud manually at 100 for extra headroom while we investigate the Vue auto-logout. Commit `14c47ad604`.
**Lesson:** Capping `simultaneous_sessions` only WORKS if the dashboard isn't continuously creating fresh sessions. When there's an auto-logout loop in the frontend, the cap just delays the death spiral by N evictions. The real fix is upstream — find and stop whatever makes `getTeam()` return ValidationError. Tech debt item logged as P0 for next session.


### 2026-05-05 - cap=50 was also not enough — disable simultaneous_sessions entirely
**What happened:** After bumping cap from 10 → 50 (commit `14c47ad604`), the eviction loop *still* fired. The Vue dashboard's auto-logout creates fresh sessions every time it triggers; cap=50 just delays the cliff. With ~10-15 fresh sessions per active user per day plus a 7-day session_expiry, anyone using the dashboard heavily would hit any reasonable cap within a week.
**Root cause:** Same Vue `getTeam()` ValidationError → `logoutWithTeamError()` that started this whole investigation. The cap and the auto-logout fight each other; the cap loses.
**How we fixed it:** Disable the cap. `simultaneous_sessions = 0` makes Frappe's `clear_old_sessions` return early — no eviction. Sessions still expire after `session_expiry` (170h / ~7d), so we don't accumulate forever. New constant `TEAM_MEMBER_SESSION_CAP = 0` (renamed from `MIN_SIMULTANEOUS_SESSIONS` to make "always set" semantics clear). New patch `disable_team_member_session_cap` backfills all team-member users. Commit `64db47fcd8`.
**Lesson:** When a user-facing knob fights an underlying broken loop, the knob loses. The right fix is the loop, not the knob's value. We picked a workaround (disable the cap) because the root cause investigation is non-trivial — but logged as P0 so we don't forget. For internal admin instances with small teams, disabling caps like this is also fine on its own merits — the security argument for capping is thin when the dashboard is not internet-facing public SaaS.


### 2026-05-05 - Vue dashboard auto-logout root cause: Team.get_doc bare frappe.throw → ValidationError
**What happened:** Press dashboard repeatedly bounced users to `/dashboard/login?reason=INVALID_TEAM`. The router's `waitUntilTeamLoaded()` checks `team.get.error.exc_type === 'ValidationError'` and fires `logoutWithTeamError()`. We thought it was the simultaneous_sessions cap (lesson #127); cap removal helped but didn't stop the loop.
**Root cause:** `Team.get_doc()` had `frappe.throw("You are not allowed to access this document")` with no explicit exception type. Frappe's default for bare `frappe.throw(string)` is `ValidationError`. The throw fires when session.user isn't in the team's `team_members` — most commonly stale `localStorage.current_team` (user removed from a previously-belonged team, or shared browser).
**How we fixed it (commit `1b057047f9`):**
1. Backend: changed `Team.get_doc` throw to explicit `frappe.PermissionError` with a helpful message ("Use the team selector to switch to one of your teams"). Vue router specifically checks for ValidationError, so PermissionError no longer triggers logout.
2. Vue (`dashboard/src/router.js` `waitUntilTeamLoaded`): on team-resource error, try a one-shot fallback — reset `localStorage.current_team` to `window.default_team` and reload the page. Fresh boot creates a new resource for the right team and recovers without re-login. Only logs out if fallback already attempted OR no default_team available. Added 5-second polling cap as safety net.
3. `bench build --app press` to ship the JS change.
**Lesson:** Bare `frappe.throw(message)` defaults to `ValidationError` — a foot-gun anywhere a frontend branches on `exc_type`. Always pass an explicit exception type matching the semantic meaning: `PermissionError` for "not allowed", `DoesNotExistError` for "missing", `ValidationError` for "invalid input". Going forward, never use bare `frappe.throw(string)` in code paths reachable by the dashboard.

### 2026-11-26 - `bench restart` over SSH stopped the press-ctrl workers (third time)
**What happened:** deploying 0.7.74, `bench restart` ran under a short SSH timeout; the timeout cut it after the stop and before the start, so the workers and the scheduler stayed down about 8 minutes.
**Root cause:** a group restart stops everything first and waits on a busy long worker; the SSH timeout ends the command in between.
**How we fixed it:** `supervisorctl start all`. Since then: restart `frappe-bench-web:frappe-bench-frappe-web` alone, then each worker one at a time under `nohup` (build workers left alone); a front-end-only change restarts web only.
**Lesson:** never run `bench restart` on press-ctrl from a command with a timeout. Restart one process at a time and check `supervisorctl status` after.

