// Pure view-model of the Infrastructure Map (prototype docs/prototypes/infra-map, approved 28 Nov): one managed Docker
// host's containers as stacks, the networks they share, and where each box sits. No Vue imports - unit-tested.
import { __ } from './i18n';
import { isDown, securityReady } from './infra-derive';

export const BOX_W = 280;
export const NODE_W = 230;
export const NODE_H = 50;
const GAPX = 56;
const GAPY = 16;
const TOP = 40;
const COL_MAX = 760;
// Box parts, in px; the component draws them at exactly these heights so the layout below matches the screen
export const BOX = { head: 36, line: 24, place: 22, pad: 6, row: 20, needs: 14 };

const RUNNING = new Set(['run', 'heal', 'unhealth']);
const NOT_SHARED = new Set(['bridge', 'host', 'none']);
const isEntry = (n) => /traefik|proxy/i.test(n);

export const mapHosts = (nodes = []) => nodes.filter((n) => n.kind === 'managed' && n.server_type === 'docker');

// A node's containers grouped by their compose project; the ones started by hand go last, in one box
export function stacksOf(node) {
  const by = new Map();
  for (const u of node?.units || []) {
    if (u.kind !== 'container') continue;
    const key = u.stack || '';
    if (!by.has(key)) by.set(key, { name: key || __('Not in a stack'), loose: !key, folder: u.folder || '', containers: [] });
    by.get(key).containers.push({
      name: u.name, image: u.sub || '', state: u.state, running: RUNNING.has(u.state), id: u._id || u.name,
      needs: u.needs || [], networks: u.networks || [], published: u.published || [], inside: u.inside || [], web: u.web || [],
    });
  }
  return [...by.values()].sort((a, b) => a.loose - b.loose || a.name.localeCompare(b.name));
}

// Networks joined by more than one stack, the most shared first: { network: [stack names] }
// Objects keyed by a stack or network name have no prototype, so a project called "constructor" is just a name
const table = () => Object.create(null);

export function sharedNetworks(stacks) {
  const nets = table();
  for (const s of stacks) {
    for (const n of new Set(s.containers.flatMap((c) => c.networks))) {
      if (!NOT_SHARED.has(n)) (nets[n] ||= []).push(s.name);
    }
  }
  const out = table();
  for (const [n, m] of Object.entries(nets).filter(([, x]) => x.length > 1).sort((a, b) => b[1].length - a[1].length)) out[n] = m;
  return out;
}

export const runningCount = (s) => s.containers.filter((c) => c.running).length;
export function stackState(s) {
  const r = runningCount(s);
  return r === s.containers.length ? 'ok' : r ? 'part' : 'off';
}
export const webs = (s) => [...new Set(s.containers.flatMap((c) => c.web))];
export const shortImage = (img) => (img || '').split('/').pop();
export const netLabel = (n) => (/^traefik/i.test(n) ? __('Traefik (web entry)') : __('{0} network', [n.replace(/_default$/, '')]));
export const placeLine = (s) => (s.loose ? __('Started without a stack file') : s.folder);

const words = (c) => [c.name, c.image, ...c.web, ...c.published];
export const rowHit = (c, q) => !!q && words(c).some((t) => t.toLowerCase().includes(q));
export const matches = (s, q) => !q || s.name.toLowerCase().includes(q) || s.containers.some((c) => rowHit(c, q));

export function boxHeight(s, open) {
  let h = BOX.head + BOX.line + (placeLine(s) ? BOX.place : 0) + BOX.pad;
  if (open) h += BOX.pad + s.containers.reduce((a, c) => a + BOX.row + (c.needs.length ? BOX.needs : 0), 0);
  return h;
}

// Stacks grouped under the first non-entry network they share (Traefik joins nearly every stack, so it is the web
// entry, not a group); the rest come last. A group of 1-3 stacks goes under the previous small group, in its column.
export function layout(stacks, nets, isOpen) {
  const names = Object.keys(nets).sort((a, b) => isEntry(a) - isEntry(b) || nets[b].length - nets[a].length);
  const home = table();
  for (const s of stacks) home[s.name] = s.loose ? '' : names.find((n) => !isEntry(n) && nets[n].includes(s.name)) || '';
  const groups = names.filter((n) => !isEntry(n))
    .map((n) => ({ net: n, stacks: stacks.filter((s) => home[s.name] === n) }))
    .filter((g) => g.stacks.length);
  const rest = stacks.filter((s) => !home[s.name]);
  if (rest.length) groups.push({ net: names.find(isEntry) || '', stacks: rest });
  const auto = table();
  const nodes = table();
  const startY = TOP + NODE_H + 56;
  let x = 40;
  let small = null;
  for (const g of groups) {
    const isSmall = g.net && !isEntry(g.net) && g.stacks.length <= 3;
    const need = NODE_H + 40 + g.stacks.reduce((t, s) => t + boxHeight(s, isOpen(s)) + GAPY, 0);
    if (isSmall && small && small.y + need <= startY + COL_MAX) {
      nodes[g.net] = [small.x, small.y];
      let y = small.y + NODE_H + 40;
      for (const s of g.stacks) { auto[s.name] = [small.x, y]; y += boxHeight(s, isOpen(s)) + GAPY; }
      small.y = y + 24;
      continue;
    }
    if (g.net) nodes[g.net] = [x, TOP];
    let y = startY;
    let colX = x;
    for (const s of g.stacks) {
      const h = boxHeight(s, isOpen(s));
      if (y > startY && y + h > startY + COL_MAX) { colX += BOX_W + GAPX; y = startY; }
      auto[s.name] = [colX, y];
      y += h + GAPY;
    }
    // only a group that stayed in one column can take the next small group under it
    small = isSmall && colX === x ? { x, y: y + 24 } : null;
    x = Math.max(colX + BOX_W, x + NODE_W) + GAPX + 24;
  }
  names.filter((n) => !nodes[n]).forEach((n, i) => {
    nodes[n] = [x + (i % 2) * (NODE_W + 16), TOP + Math.floor(i / 2) * (NODE_H + 12)];
  });
  return { auto, nodes };
}

// One line from each shared network down to each stack that joins it, each network on its own lane
export function edges(nets, nodes, pos) {
  const out = [];
  Object.entries(nets).forEach(([n, members], ni) => {
    const [nx, ny] = nodes[n];
    const ax = nx + NODE_W / 2;
    const ay = ny + NODE_H;
    const bus = ay + 14 + ni * 8;
    for (const m of members) {
      const p = pos(m);
      if (!p) continue;
      const [bx, by] = p;
      out.push({ key: `${n}|${m}`, net: n, stack: m, d: `M${ax},${ay} V${bus} H${bx - 10 - ni * 6} V${by + 18} H${bx}` });
    }
  });
  return out;
}

// --- Server picker (prototype PRS-SP-33): the managed Docker hosts, the ones needing attention first, worst first ---
function hostCounts(n, security) {
  const ready = securityReady(security);
  const findings = ready ? (security.findings || []).filter((f) => f.node === n.name) : [];
  const row = ready ? (security.servers || []).find((s) => (s.node || s.name) === n.name) : null;
  const known = !!row && row.status !== 'New' && !row.stale;
  return {
    crit: findings.filter((f) => f.severity === 'Critical').length,
    high: findings.filter((f) => f.severity === 'High').length,
    silent: row?.status === 'Silent' ? 1 : 0,
    unreachable: n.health === 'unknown' ? 1 : 0,
    down: (n.units || []).filter((u) => isDown(u.state)).length,
    update: known ? Number(row.update_now) || 0 : 0,
    reboot: known ? Number(row.reboot_clears) || 0 : 0,
  };
}

export function rankHosts(nodes, security) {
  const ranked = mapHosts(nodes).map((n) => {
    const c = hostCounts(n, security);
    const parts = [
      c.crit && __('Critical {0}', [c.crit]), c.high && __('High {0}', [c.high]), c.silent && __('Silent'),
      c.unreachable && __('Not reachable'), c.down && __('{0} down', [c.down]), c.update && __('Update {0}', [c.update]),
      c.reboot && __('Reboot'),
    ].filter(Boolean);
    const red = c.high || c.silent || c.unreachable || c.down;
    const tone = c.crit ? 'crit' : red ? 'high' : c.update || c.reboot ? 'amber' : 'ok';
    return {
      name: n.name, stacks: stacksOf(n).filter((s) => !s.loose).length, tone, attention: tone !== 'ok',
      label: parts.length ? parts.slice(0, 2).join(' · ') : __('nothing open'),
      score: [c.crit, c.high + c.silent + c.unreachable, c.down, c.update, c.reboot],
    };
  });
  const worse = (a, b) => a.score.reduce((d, v, i) => d || b.score[i] - v, 0);
  return [
    ...ranked.filter((h) => h.attention).sort((a, b) => worse(a, b) || a.name.localeCompare(b.name)),
    ...ranked.filter((h) => !h.attention).sort((a, b) => a.name.localeCompare(b.name)),
  ];
}

// The address keys of the Servers tab: ?view=cards, ?view=map&server=<name>; List is the default and writes nothing
export const viewQuery = (view, server) => ({
  view: view === 'list' ? undefined : view,
  server: view === 'map' ? server || undefined : undefined,
});
