import { describe, it, expect } from 'vitest';
import * as d from './infra-derive';

const pressNode = { name: 'press-f1', benches: [{ name: 'b1', health: 'down', services_down: 1, services_up: 5 }], host: { ssh: { ok: true }, memory: { used_pct: 50 } }, health: 'down' };
const dockerNode = { name: 'acc-1', kind: 'managed', server_type: 'docker', units: [{ name: 'x', kind: 'container', state: 'stop', _id: 'a'.repeat(64) }, { name: 'y', kind: 'container', state: 'run', _id: 'b'.repeat(64) }], metrics: { cpu: 95, mem: 40, disk: 30, req: 0 }, overload: 'crit', health: 'down' };
const plainNode = { name: 'box-1', kind: 'managed', server_type: 'plain', units: [{ name: 'sshd.service', kind: 'systemd', state: 'active' }], metrics: { cpu: 10, mem: 20, disk: 88, req: 0 }, overload: 'high', health: 'up' };

describe('isPress', () => {
  it('is true for a Press server, also when its managed host was merged in (same machine)', () => {
    expect(d.isPress(pressNode)).toBe(true);
    expect(d.isPress({ ...dockerNode, press: true, benches: [] })).toBe(true);
    expect(d.isPress(dockerNode)).toBe(false);
  });

  const merged = { ...dockerNode, press: true, benches: [{ name: 'b1', health: 'down' }, { name: 'b2', health: 'up' }],
    health: 'down', press_health: 'down', managed_health: 'unknown' };
  it('a merged server counts its down benches and its stopped containers', () => {
    expect(d.downCount(merged)).toBe(2);
    expect(d.downCount(pressNode)).toBe(1);
    expect(d.downCount(dockerNode)).toBe(1);
  });
  it('keeps each side unreachable on its own', () => {
    expect(d.managedHealth(merged)).toBe('unknown');
    expect(d.managedHealth(dockerNode)).toBe('down');
    expect(d.unreachableServers([{ ...merged, press_health: 'unknown' }]).length).toBe(1);
    expect(d.unreachableServers([merged]).length).toBe(0);
    expect(d.unreachableServers([{ ...pressNode, health: 'unknown' }]).length).toBe(1);
  });
});

describe('partition', () => {
  it('splits servers vs managed by kind', () => {
    const { servers, infra } = d.partition([pressNode, dockerNode, plainNode]);
    expect(servers.map(s => s.name)).toEqual(['press-f1']);
    expect(infra.map(s => s.name)).toEqual(['acc-1', 'box-1']);
  });
});
describe('nodeDot', () => {
  it('down node -> down', () => expect(d.nodeDot(dockerNode)).toBe('down'));
  it('unreachable -> warn', () => expect(d.nodeDot({ ...plainNode, health: 'unknown' })).toBe('warn'));
  it('healthy -> up', () => expect(d.nodeDot({ ...plainNode, health: 'up', overload: null, metrics: { cpu: 5, mem: 5, disk: 5, req: 0 } })).toBe('up'));
});
describe('loadState', () => {
  it('crit at >=90', () => expect(d.loadState(dockerNode)).toEqual({ lvl: 'crit', which: 'CPU', val: 95 }));
  it('high at 80-89', () => expect(d.loadState(plainNode)).toEqual({ lvl: 'high', which: 'Disk', val: 88 }));
  it('null below 80 / press node (no metrics)', () => expect(d.loadState(pressNode)).toBeNull());
});
describe('unit helpers', () => {
  it('isDown covers stop/exit2/down', () => { expect(d.isDown('stop')).toBe(true); expect(d.isDown('exit2')).toBe(true); expect(d.isDown('down')).toBe(true); expect(d.isDown('run')).toBe(false); });
  it('uDot maps run/heal/active->up, exit0->unk, else down', () => { expect(d.uDot('run')).toBe('up'); expect(d.uDot('active')).toBe('up'); expect(d.uDot('exit0')).toBe('unk'); expect(d.uDot('stop')).toBe('down'); });
  it('stateLabel + theme', () => { expect(d.stateLabel('exit2')).toBe('exited (non-zero)'); expect(d.stateTheme('run')).toBe('green'); expect(d.stateTheme('stop')).toBe('red'); expect(d.stateTheme('exit0')).toBe('gray'); });
  it('a finished job is grey, not down, and can be started again', () => { expect(d.isDown('job')).toBe(false); expect(d.uDot('job')).toBe('unk'); expect(d.stateLabel('job')).toBe('job finished'); expect(d.stateTheme('job')).toBe('gray'); expect(d.canStart('job')).toBe(true); expect(d.issues([{ kind: 'managed', name: 'h', units: [{ name: 'erpnext-create-site', state: 'job' }] }])).toEqual([]); });
  it('controllable only for docker units with _id', () => { expect(d.controllable({ kind: 'container', _id: 'a'.repeat(64) })).toBe(true); expect(d.controllable({ kind: 'systemd' })).toBe(false); });
});
describe('triage', () => {
  it('issues() walks managed nodes for down units', () => {
    expect(d.issues([dockerNode, plainNode])).toEqual([{ server: 'acc-1', unit: 'x', state: 'stop' }]);
  });
  it('overloaded() returns crit nodes', () => expect(d.overloaded([dockerNode, plainNode]).map(s => s.name)).toEqual(['acc-1']));
  it('summary counts', () => {
    expect(d.summary([dockerNode, plainNode])).toMatchObject({ hosts: 2, unitsDown: 1, overloaded: 1, unreachable: 0 });
  });
});
describe('metric accessors (kind-aware)', () => {
  it('managed reads node.metrics.{cpu,mem,disk}', () => {
    expect(d.cpuPct(dockerNode)).toBe(95);
    expect(d.memPct(dockerNode)).toBe(40);
    expect(d.diskPct(plainNode)).toBe(88);
  });
  it('press reads node.host.{cpu,memory,disk}.used_pct', () => {
    const press = { name: 'p1', host: { cpu: { used_pct: 12 }, memory: { used_pct: 50 }, disk: { used_pct: 61 } } };
    expect(d.cpuPct(press)).toBe(12);
    expect(d.memPct(press)).toBe(50);
    expect(d.diskPct(press)).toBe(61);
  });
  it('returns null when the metric is missing', () => {
    expect(d.cpuPct({ name: 'x', kind: 'managed', metrics: {} })).toBeNull();
    expect(d.cpuPct({ name: 'y' })).toBeNull();
    expect(d.memPct(pressNode)).toBe(50);   // pressNode has host.memory only
    expect(d.cpuPct(pressNode)).toBeNull();  // no host.cpu in the sample
  });
});
describe('unreachableServers', () => {
  it('returns only Press (non-managed) nodes that are unreachable (health unknown)', () => {
    const up = { name: 'p-up', health: 'up' };
    const dn = { name: 'p-dn', health: 'down' };       // reachable, service-level issue -> NOT alarmed
    const un = { name: 'p-un', health: 'unknown' };    // unreachable -> alarmed
    const res = d.unreachableServers([up, dn, un, dockerNode]); // dockerNode is managed -> excluded
    expect(res.map(n => n.name)).toEqual(['p-un']);
  });
});

describe('shortUptime', () => {
  it.each([
    ['Up 8 days', '8d'],
    ['Up 5 weeks (healthy)', '5w'],
    ['Up 2 months (unhealthy)', '2mo'],
    ['Up About an hour', '1h'],
    ['Up About a minute', '1m'],
    ['Up Less than a second', 'now'],
    ['Up 45 seconds', '45s'],
    ['Exited (0) 7 weeks ago', 'exited 7w ago'],
    ['Exited (137) 2 hours ago', 'exited 2h ago'],
    ['Restarting (1) 3 seconds ago', 'restarting'],
    ['Created', 'created'],
    ['-', '-'],
    ['', '-'],
    [undefined, '-'],
  ])('%s -> %s', (status, label) => expect(d.shortUptime(status)).toBe(label));
});
describe('canStart', () => {
  it('stopped states offer Start', () => ['stop', 'exit0', 'exit2', 'down'].forEach((s) => expect(d.canStart(s)).toBe(true)));
  it('running states and dead do not', () => ['run', 'heal', 'unhealth', 'restart', 'active', 'pause', 'dead'].forEach((s) => expect(d.canStart(s)).toBe(false)));
});

// --- Server security (decision D17): the hub's get_server_security answer next to the tree ---
const hub = (over = {}) => ({
  available: true, reader_stale: false, as_of: '2026-11-27 17:42:10', findings_total: 1,
  servers: [
    { name: 'press-ctrl', node: 'press-ctrl', environment: 'Production', status: 'Connected', last_read_at: '2026-11-27 17:40:00', running_kernel: '5.15.0-173', update_now: 32, pro_only: 11, reboot_clears: 1014, no_fix_yet: 585 },
    { name: 'sandbox-1', node: 'sandbox-1', environment: 'Production', status: 'Connected', last_read_at: '2026-11-27 17:40:00', running_kernel: '6.8.0-110', update_now: 0, pro_only: 53, reboot_clears: 1631, no_fix_yet: 167 },
    { name: 'press-f1', node: 'f1.example.test', environment: 'Staging', status: 'Silent', last_read_at: '2026-11-27 15:00:00', running_kernel: '', update_now: 0, pro_only: 0, reboot_clears: 0, no_fix_yet: 0 },
    { name: 'u4', node: 'u4', environment: 'Dev', status: 'New', last_read_at: null, running_kernel: '', update_now: 0, pro_only: 0, reboot_clears: 0, no_fix_yet: 0 },
  ],
  upstream: { available: true, sites_behind: 96, worst_severity: 'Critical', patch_by: '2026-12-11' },
  findings: [{ name: 'press-ctrl::Wazuh:abc', where: 'press-ctrl', node: 'press-ctrl', site: null, source: 'Wazuh', finding_type: 'Wazuh alert', severity: 'Critical', subject: 'sshd: 12 failed logins from one address', raised_on: '2026-11-27 17:01:00' }],
  ...over,
});

describe('securityReady', () => {
  it('is true only for an available answer', () => expect(d.securityReady(hub())).toBe(true));
  it('is false for nothing, a failed read and an unavailable hub', () => {
    expect(d.securityReady(null)).toBe(false);
    expect(d.securityReady(undefined)).toBe(false);
    expect(d.securityReady(hub({ available: false }))).toBe(false);
  });
});
describe('securityIndex', () => {
  it('keys the rows by the name the Infrastructure list shows', () => {
    const idx = d.securityIndex(hub());
    expect(Object.keys(idx).sort()).toEqual(['f1.example.test', 'press-ctrl', 'sandbox-1', 'u4']);
    expect(d.securityIndex(hub({ available: false }))).toEqual({});
  });
});
describe('securityCells', () => {
  const idx = d.securityIndex(hub());
  it('gives the numbers and the Wazuh state of a connected server', () => {
    expect(d.securityCells(idx['press-ctrl'])).toEqual({ update: 32, reboot: 1014, wazuh: { text: 'Connected', dot: 'up' } });
  });
  it('shows a server not read yet as waiting, numbers not known', () => {
    expect(d.securityCells(idx.u4)).toEqual({ update: null, reboot: null, wazuh: { text: 'Waiting', dot: 'unk' } });
  });
  it('shows a silent server with its last numbers and a red dot', () => {
    expect(d.securityCells(idx['f1.example.test']).wazuh).toEqual({ text: 'Silent', dot: 'down' });
  });
  it('says No agent for a server the hub does not know, and n/a when the hub cannot be read', () => {
    expect(d.securityCells(undefined).wazuh).toEqual({ text: 'No agent', dot: 'unk' });
    expect(d.securityCells(undefined, false)).toEqual({ update: null, reboot: null, wazuh: { text: 'n/a', dot: 'unk' } });
  });
});
describe('securityLine and formatCount', () => {
  it('writes the cards line', () => {
    const idx = d.securityIndex(hub());
    expect(d.securityLine(d.securityCells(idx['press-ctrl']))).toBe('Update now 32 · Reboot 1,014 · Security Connected');
  });
  it('writes only the Wazuh state when the numbers are not known', () => {
    expect(d.securityLine(d.securityCells(undefined))).toBe('Security No agent');
  });
  it('groups thousands', () => expect(d.formatCount(1975)).toBe('1,975'));
});
describe('serverAttention', () => {
  it('lists Silent first, then Update, then Reboot (biggest first, Production before the rest)', () => {
    const rows = d.serverAttention(hub());
    expect(rows.map((r) => r.key)).toEqual(['Silent|press-f1', 'Update|press-ctrl', 'Reboot|sandbox-1', 'Reboot|press-ctrl']);
    expect(rows[0]).toMatchObject({ severity: 'Silent', label: 'Silent', where: 'press-f1', node: 'f1.example.test', what: 'The security monitoring has not heard from this server for 30 minutes' });
    expect(rows[1].what).toBe('32 critical or high flaws a plain update fixes');
    expect(rows[3].what).toBe('A reboot clears 1,014 flaws (running kernel 5.15.0-173)');
  });
  it('gives no row for a server not read yet, and none when the hub cannot be read', () => {
    expect(d.serverAttention(hub()).some((r) => r.where === 'u4')).toBe(false);
    expect(d.serverAttention(hub({ available: false }))).toEqual([]);
    expect(d.serverAttention(null)).toEqual([]);
  });
  it('leaves the kernel out when it is not known', () => {
    const p = hub({ servers: [{ ...hub().servers[0], running_kernel: '', update_now: 0 }] });
    expect(d.serverAttention(p)[0].what).toBe('A reboot clears 1,014 flaws');
  });
});
describe('findingRows', () => {
  it('maps a hub finding to a row with its server or client to open', () => {
    expect(d.findingRows(hub())).toEqual([{ key: 'press-ctrl::Wazuh:abc', severity: 'Critical', label: 'Critical', where: 'press-ctrl', node: 'press-ctrl', site: null, source: 'Wazuh', type: 'Wazuh alert', what: 'sshd: 12 failed logins from one address' }]);
  });
  it('falls back to the finding type when the subject is empty, and to nothing when the hub is not read', () => {
    const p = hub({ findings: [{ ...hub().findings[0], subject: '' }] });
    expect(d.findingRows(p)[0].what).toBe('Security alert');
    expect(d.findingRows(null)).toEqual([]);
  });
});
describe('upstreamRow', () => {
  it('gives ONE row for all the sites behind a security fix, with the worst severity and the earliest date', () => {
    expect(d.upstreamRow(hub())).toEqual([{ key: 'Upstream|sites', severity: 'Critical', label: 'Critical', where: 'Client sites', node: null, site: null, link: { name: 'Watch Tower Updates' }, what: '96 sites are behind a security fix, patch by 2026-12-11' }]);
  });
  it('writes the singular, and leaves the date out when there is none', () => {
    const one = hub({ upstream: { available: true, sites_behind: 1, worst_severity: 'High', patch_by: null } });
    expect(d.upstreamRow(one)[0]).toMatchObject({ severity: 'High', what: '1 site is behind a security fix' });
  });
  it('gives no row when none is behind, when the update watch did not read, or when the hub cannot be read', () => {
    expect(d.upstreamRow(hub({ upstream: { available: true, sites_behind: 0, worst_severity: null, patch_by: null } }))).toEqual([]);
    expect(d.upstreamRow(hub({ upstream: { available: false, sites_behind: 0, worst_severity: null, patch_by: null } }))).toEqual([]);
    expect(d.upstreamRow(hub({ upstream: undefined }))).toEqual([]);
    expect(d.upstreamRow(null)).toEqual([]);
  });
});
describe('securityNote', () => {
  it('says nothing while loading and when all is well', () => {
    expect(d.securityNote(undefined)).toBe('');
    expect(d.securityNote(hub())).toBe('');
  });
  it('says the hub could not be read after a failure or an unavailable answer', () => {
    const text = 'Server security is not shown: the Watch Tower Hub could not be read.';
    expect(d.securityNote(undefined, true)).toBe(text);
    expect(d.securityNote(hub({ available: false }))).toBe(text);
  });
  it('says when no server is read', () => {
    expect(d.securityNote(hub({ servers: [] }))).toBe('No server is read by the security monitoring yet, so server security is not known.');
  });
  it('says when the reader stopped, with the last read time', () => {
    expect(d.securityNote(hub({ reader_stale: true }))).toBe('The security monitoring was last read 2026-11-27 17:40, so server findings may be missing.');
    const none = hub({ reader_stale: true, servers: [{ ...hub().servers[3] }] });
    expect(d.securityNote(none)).toBe('The security monitoring has not been read yet, so server findings may be missing.');
  });
});
describe('headingState', () => {
  it('is issues whenever something needs attention, even with a note', () => {
    expect(d.headingState(true, '')).toBe('issues');
    expect(d.headingState(true, 'a note')).toBe('issues');
  });
  it('is unsure, never clear, when nothing is wrong but server security is not fully known', () => {
    expect(d.headingState(false, 'Server security is not shown: the Watch Tower Hub could not be read.')).toBe('unsure');
  });
  it('is clear only with no issue and no note', () => expect(d.headingState(false, '')).toBe('clear'));
});

// --- Review fixes: loading, a stale server, never green on unknown ---
describe('stale servers', () => {
  const stale = { ...hub().servers[0], stale: true };
  it('shows n/a numbers and an amber Not read lately for a stale server', () => {
    expect(d.securityCells(stale)).toEqual({ update: null, reboot: null, wazuh: { text: 'Not read lately', dot: 'warn' } });
  });
  it('keeps the red Silent state of a silent server, with the numbers n/a', () => {
    expect(d.securityCells({ ...hub().servers[2], stale: true })).toEqual({ update: null, reboot: null, wazuh: { text: 'Silent', dot: 'down' } });
  });
  it('writes only the Wazuh state on a card for a stale server', () => {
    expect(d.securityLine(d.securityCells(stale))).toBe('Security Not read lately');
  });
  it('gives no Update or Reboot row for a stale server, but keeps its Silent row', () => {
    const p = hub({ servers: [stale, { ...hub().servers[2], stale: true }] });
    expect(d.serverAttention(p).map((r) => r.key)).toEqual(['Silent|press-f1']);
  });
  it('says server security is not fully known when any server is stale', () => {
    expect(d.securityNote(hub({ servers: [stale, hub().servers[1]] }))).toBe('Server security is not fully known');
    expect(d.headingState(false, d.securityNote(hub({ servers: [stale] })))).toBe('unsure');
  });
});
describe('securityNote while loading', () => {
  it('says it is checking while the first read has not settled, so the heading is never green', () => {
    const note = d.securityNote(null, false, true);
    expect(note).toBe('Checking server security');
    expect(d.headingState(false, note)).toBe('unsure');
  });
  it('a failure wins over loading, and an answer wins over loading', () => {
    expect(d.securityNote(null, true, true)).toBe('Server security is not shown: the Watch Tower Hub could not be read.');
    expect(d.securityNote(hub(), false, true)).toBe('');
  });
});

describe('serverSecurityFor (the column beside the map)', () => {
  const p = {
    available: true, findings_total: 5, upstream: { available: true, sites_behind: 3 },
    findings: [
      { name: 'a', severity: 'Critical', where: 'press-f1', node: 'press-f1', subject: 'Disk' },
      { name: 'b', severity: 'High', where: 'sandbox-1', node: 'daytona-sandbox-1', subject: 'Login' },
    ],
    servers: [
      { name: 'sandbox-1', node: 'daytona-sandbox-1', status: 'Connected', update_now: 4 },
      { name: 'press-f1', node: 'press-f1', status: 'Connected', update_now: 9 },
    ],
  };
  it('keeps only the open server\'s findings and numbers, and no client sites row', () => {
    const out = d.serverSecurityFor(p, 'daytona-sandbox-1');
    expect(out.findings.map((f) => f.name)).toEqual(['b']);
    expect(out.servers.map((s) => s.name)).toEqual(['sandbox-1']);
    expect(out.upstream).toBe(null);
  });
  it('still counts the findings the hub did not send', () => {
    expect(d.serverSecurityFor(p, 'daytona-sandbox-1').findings_total).toBe(1 + 3);
  });
  it('passes a missing or failed answer through untouched', () => {
    expect(d.serverSecurityFor(null, 'x')).toBe(null);
    expect(d.serverSecurityFor({ available: false }, 'x')).toEqual({ available: false });
  });
});
