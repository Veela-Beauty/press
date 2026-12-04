// Pure view-model helpers for the infra dashboard. No Vue imports - unit-tested.
import { __ } from './i18n';

const DOWN_STATES = new Set(['stop', 'exit2', 'down']);
const UP_STATES = new Set(['run', 'heal', 'active']);
const STATE_LABEL = { run: 'running', heal: 'healthy', unhealth: 'unhealthy', active: 'active', stop: 'stopped', down: 'down', exit0: 'exited (0)', exit2: 'exited (non-zero)', job: 'job finished', restart: 'restarting', dead: 'dead', pause: 'paused' };
const STATE_THEME = { run: 'green', heal: 'green', active: 'green', unhealth: 'orange', stop: 'red', down: 'red', exit2: 'red', dead: 'red', restart: 'orange', pause: 'gray', exit0: 'gray', job: 'gray' };

export const isManaged = (n) => n.kind === 'managed';
// A Press server, also when its managed host (same IP) was merged into it by the tree: it has benches and containers
export const isPress = (n) => !isManaged(n) || !!n.press;
const num = (v) => (typeof v === 'number' ? v : null);
export const cpuPct  = (n) => (isManaged(n) ? num(n.metrics?.cpu)  : num(n.host?.cpu?.used_pct));
export const memPct  = (n) => (isManaged(n) ? num(n.metrics?.mem)  : num(n.host?.memory?.used_pct));
export const diskPct = (n) => (isManaged(n) ? num(n.metrics?.disk) : num(n.host?.disk?.used_pct));
// Only Press servers that are genuinely UNREACHABLE (the probe failed). A reachable server whose
// rollup is 'down' from a single down/unknown bench is a service-level issue, not a server outage,
// so it is not raised as a top-level alarm (it still shows its status in the row).
export const unreachableServers = (nodes = []) =>
  nodes.filter((n) => isPress(n) && (n.press_health || n.health) === 'unknown');
// A merged server keeps each side's health: the containers side can be unreachable while its benches answer
export const managedHealth = (n) => n.managed_health || n.health;
export function partition(nodes = []) {
  return { servers: nodes.filter((n) => !isManaged(n)), infra: nodes.filter(isManaged) };
}
export function nodeDot(n) {
  if (n.health === 'unknown') return 'warn';
  if (n.health === 'down') return 'down';
  const l = loadState(n);
  if (l?.lvl === 'high') return 'warn';
  return 'up';
}
export function loadState(n) {
  const m = n.metrics;
  if (!m) return null;
  const pairs = [['CPU', m.cpu], ['Mem', m.mem], ['Disk', m.disk]];
  let hit = null;
  for (const [which, val] of pairs) {
    if (val >= 90) return { lvl: 'crit', which, val };
    if (val >= 80 && !hit) hit = { lvl: 'high', which, val };
  }
  return hit;
}
export const isDown = (s) => DOWN_STATES.has(s);
export const uDot = (s) => (UP_STATES.has(s) ? 'up' : s === 'exit0' || s === 'job' ? 'unk' : 'down');
export const stateLabel = (s) => STATE_LABEL[s] || s;
export const stateTheme = (s) => STATE_THEME[s] || 'gray';
export const controllable = (u) => u.kind === 'container' && !!u._id;
// States where the container is not running, so the row offers Start instead of Restart / Stop.
// Not 'dead': Docker refuses to start a dead container.
const STARTABLE = new Set(['stop', 'exit0', 'exit2', 'down', 'job']);
export const canStart = (s) => STARTABLE.has(s);

const SPAN_UNIT = { second: 's', minute: 'm', hour: 'h', day: 'd', week: 'w', month: 'mo', year: 'y' };
function shortSpan(text) {
  if (/less than a second/i.test(text)) return 'now';
  const m = text.match(/(\d+|an?)\s+(second|minute|hour|day|week|month|year)s?\b/i);
  if (!m) return null;
  return (/^\d+$/.test(m[1]) ? m[1] : '1') + SPAN_UNIT[m[2].toLowerCase()];
}
// Docker's Status text ("Up 5 weeks (healthy)", "Exited (0) 7 weeks ago") as a one-line label.
export function shortUptime(status) {
  if (!status || status === '-') return '-';
  const s = status.replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (/^up\b/i.test(s)) return shortSpan(s) || s;
  if (/^exited\b/i.test(s)) {
    const span = shortSpan(s);
    return span ? `exited ${span} ago` : 'exited';
  }
  if (/^restarting\b/i.test(s)) return 'restarting';
  return s.toLowerCase();
}
export function issues(infraNodes = []) {
  const out = [];
  for (const n of infraNodes) for (const u of n.units || []) if (isDown(u.state)) out.push({ server: n.name, unit: u.name, state: u.state });
  return out;
}
// What a server row's "N down" counts: stopped containers plus benches not up (a merged server has both)
export const downCount = (n) => (isManaged(n) ? issues([n]).length : 0)
  + (isPress(n) ? (n.benches || []).filter((b) => b.health !== 'up').length : 0);
export const overloaded = (infraNodes = []) => infraNodes.filter((n) => loadState(n)?.lvl === 'crit');
export function summary(infraNodes = []) {
  return {
    hosts: infraNodes.length,
    stacks: infraNodes.reduce((a, n) => a + (n.server_type === 'docker' ? (n.units || []).length : 0), 0),
    unitsDown: issues(infraNodes).length,
    overloaded: overloaded(infraNodes).length,
    unreachable: infraNodes.filter((n) => n.health === 'unknown').length,
  };
}

// --- Server security (decision D17): the hub's get_server_security answer next to the infra tree ---
const ENV_RANK = { Production: 0, Staging: 1, Dev: 2 };
const count = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
export const formatCount = (n) => count(n).toLocaleString('en-US');
const WAZUH = {
  Connected: () => ({ text: __('Connected'), dot: 'up' }),
  Silent: () => ({ text: __('Silent'), dot: 'down' }),
  New: () => ({ text: __('Waiting'), dot: 'unk' }),
};
// A server whose own read is old, never happened or ended in an error (the hub's `stale` flag): its numbers are not known
const NOT_READ = () => ({ text: __('Not read lately'), dot: 'warn' });
const NO_NUMBERS = { update: null, reboot: null };

export const securityReady = (p) => !!p && p.available === true;

// The hub's rows by the name the infra list shows (press_server, else the agent name)
export function securityIndex(p) {
  const out = {};
  if (!securityReady(p)) return out;
  for (const s of p.servers || []) out[s.node || s.name] = s;
  return out;
}

// What one server row of the list shows. `ready` false = the hub could not be read: everything is n/a. No row while
// ready = the server has no Wazuh agent. A server not read yet (New) has no numbers, never zeros.
export function securityCells(row, ready = true) {
  if (!ready) return { ...NO_NUMBERS, wazuh: { text: __('n/a'), dot: 'unk' } };
  if (!row) return { ...NO_NUMBERS, wazuh: { text: __('No agent'), dot: 'unk' } };
  const wazuh = (WAZUH[row.status] || WAZUH.New)();
  if (row.status === 'New') return { ...NO_NUMBERS, wazuh };
  if (row.stale) return { ...NO_NUMBERS, wazuh: row.status === 'Silent' ? wazuh : NOT_READ() };
  return { update: count(row.update_now), reboot: count(row.reboot_clears), wazuh };
}

// One text line for the Cards view
export function securityLine(c) {
  if (c.update == null) return `${__('Security')} ${c.wazuh.text}`;
  return [
    `${__('Update now')} ${formatCount(c.update)}`, `${__('Reboot')} ${formatCount(c.reboot)}`, `${__('Security')} ${c.wazuh.text}`,
  ].join(' · ');
}

// Rows of the Servers group that come from a server's own numbers: Silent, then Update, then Reboot
export function serverAttention(p) {
  if (!securityReady(p)) return [];
  const rows = [];
  for (const s of p.servers || []) {
    const base = { where: s.name, node: s.node || s.name, site: null, env: ENV_RANK[s.environment] ?? 3 };
    const update = count(s.update_now);
    const reboot = count(s.reboot_clears);
    if (s.status === 'Silent') {
      rows.push({ ...base, severity: 'Silent', label: __('Silent'), rank: 0, size: 0, what: __('The security monitoring has not heard from this server for 30 minutes') });
    }
    const known = s.status !== 'New' && !s.stale;
    if (known && update > 0) {
      rows.push({ ...base, severity: 'Update', label: __('Update'), rank: 1, size: update, what: __('{0} critical or high flaws a plain update fixes', [formatCount(update)]) });
    }
    if (known && reboot > 0) {
      const what = s.running_kernel
        ? __('A reboot clears {0} flaws (running kernel {1})', [formatCount(reboot), s.running_kernel])
        : __('A reboot clears {0} flaws', [formatCount(reboot)]);
      rows.push({ ...base, severity: 'Reboot', label: __('Reboot'), rank: 2, size: reboot, what });
    }
  }
  return rows
    .sort((a, b) => a.rank - b.rank || a.env - b.env || b.size - a.size || a.where.localeCompare(b.where))
    .map(({ env, rank, size, ...r }) => ({ key: `${r.severity}|${r.where}`, ...r }));
}

// The hub's open Critical and High findings, already ranked by the hub
// The hub's own type names say which tool found it; people read the plain name (owner 30 Nov: no product names).
const SHOWN_TYPE = { 'Wazuh alert': 'Security alert' };
const shownType = (t) => __(SHOWN_TYPE[t] || t);

export function findingRows(p) {
  if (!securityReady(p)) return [];
  return (p.findings || []).map((f) => ({
    key: f.name, severity: f.severity, label: __(f.severity), where: f.where, node: f.node || null, site: f.site || null,
    source: f.source, type: f.finding_type, what: f.subject || shownType(f.finding_type),
  }));
}

// ONE row for all the client sites behind a security fix: the per-site list is the Updates page (sub-plan 5), the
// per-site findings stay in the hub. Nothing when the update watch is not installed or did not read its advisories.
export function upstreamRow(p) {
  const u = securityReady(p) ? p.upstream : null;
  if (!u || !u.available || !(u.sites_behind > 0)) return [];
  const n = formatCount(u.sites_behind);
  const date = u.patch_by;
  const what = u.sites_behind === 1
    ? (date ? __('1 site is behind a security fix, patch by {0}', [date]) : __('1 site is behind a security fix'))
    : (date ? __('{0} sites are behind a security fix, patch by {1}', [n, date]) : __('{0} sites are behind a security fix', [n]));
  const severity = u.worst_severity || 'Medium';
  return [{ key: 'Upstream|sites', severity, label: __(severity), where: __('Client sites'), node: null, site: null, link: { name: 'Watch Tower Updates' }, what }];
}

// One line above the groups when server security is not fully known: never imply clean
export function securityNote(p, failed = false, loading = false) {
  if (failed || (p && p.available === false)) return __('Server security is not shown: the Watch Tower Hub could not be read.');
  if (!p) return loading ? __('Checking server security') : '';
  if (!(p.servers || []).length) return __('No server is read by the security monitoring yet, so server security is not known.');
  if (p.reader_stale) {
    const last = (p.servers || []).map((s) => s.last_read_at).filter(Boolean).sort().pop();
    return last
      ? __('The security monitoring was last read {0}, so server findings may be missing.', [last.slice(0, 16)])
      : __('The security monitoring has not been read yet, so server findings may be missing.');
  }
  if ((p.servers || []).some((s) => s.stale)) return __('Server security is not fully known');
  return '';
}

// The hub's answer cut to one server, for the Needs attention column beside the map: its findings and its own
// numbers; the client sites' row is not about a server. Findings the hub did not send stay counted as not shown.
export function serverSecurityFor(p, server) {
  if (!securityReady(p)) return p;
  const findings = (p.findings || []).filter((f) => f.node === server);
  const unsent = Math.max(0, (p.findings_total || 0) - (p.findings || []).length);
  return {
    ...p, findings, findings_total: findings.length + unsent, upstream: null,
    servers: (p.servers || []).filter((s) => (s.node || s.name) === server),
  };
}

// The heading of the Needs attention box: green All clear only when nothing is wrong AND nothing is unknown
export const headingState = (hasIssues, note) => (hasIssues ? 'issues' : note ? 'unsure' : 'clear');
