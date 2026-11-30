import { describe, it, expect } from 'vitest';
import { mapHosts, stacksOf, sharedNetworks, stackState, boxHeight, layout, edges, matches, netLabel, BOX, rankHosts, viewQuery } from './infra-map';

const unit = (name, stack, extra = {}) => ({
  name, kind: 'container', sub: `docker.io/library/${name}:1`, state: 'run', _id: name.padEnd(12, 'a'), stack,
  folder: stack ? `/opt/${stack}` : '', needs: [], networks: stack ? [`${stack}_default`] : ['bridge'],
  published: [], inside: [], web: [], ...extra,
});
const node = {
  name: 'press-controller-docker', kind: 'managed', server_type: 'docker',
  units: [
    unit('netbox', 'netbox', { needs: ['postgres'], networks: ['netbox_default', 'traefik_default'], web: ['netbox.example.com'] }),
    unit('netbox-postgres', 'netbox'),
    unit('litellm', 'sanad-litellm', { networks: ['sanad-litellm_default', 'traefik_default'] }),
    unit('litellm-db', 'sanad-litellm', { state: 'exit0' }),
    unit('traefik', 'traefik', { networks: ['traefik_default'], published: ['0.0.0.0:443->443/tcp'] }),
    unit('registry', '', { state: 'exit2' }),
  ],
};

describe('infrastructure map', () => {
  it('shows only managed Docker hosts', () => {
    expect(mapHosts([node, { name: 'f1', kind: 'press' }, { name: 'x', kind: 'managed', server_type: 'plain' }]).map((n) => n.name))
      .toEqual(['press-controller-docker']);
  });

  it('groups containers by stack, the ones started by hand last', () => {
    const s = stacksOf(node);
    expect(s.map((x) => x.name)).toEqual(['netbox', 'sanad-litellm', 'traefik', 'Not in a stack']);
    expect(s[3].loose).toBe(true);
    expect(s[0].folder).toBe('/opt/netbox');
    expect(s[0].containers[0]).toMatchObject({ image: 'docker.io/library/netbox:1', running: true, needs: ['postgres'] });
  });

  it('keeps only networks more than one stack joins, never bridge', () => {
    expect(sharedNetworks(stacksOf(node))).toEqual({ traefik_default: ['netbox', 'sanad-litellm', 'traefik'] });
  });

  it('tells all running, some stopped and stopped apart', () => {
    const [netbox, litellm, , loose] = stacksOf(node);
    expect([stackState(netbox), stackState(litellm), stackState(loose)]).toEqual(['ok', 'part', 'off']);
  });

  it('sizes a box from its parts, open or closed', () => {
    const netbox = stacksOf(node)[0];
    const closed = BOX.head + BOX.line + BOX.place + BOX.pad;
    expect(boxHeight(netbox, false)).toBe(closed);
    expect(boxHeight(netbox, true)).toBe(closed + BOX.pad + 2 * BOX.row + BOX.needs);
  });

  it('places every stack and every shared network, and draws one line per member', () => {
    const stacks = stacksOf(node);
    const nets = sharedNetworks(stacks);
    const { auto, nodes } = layout(stacks, nets, () => false);
    expect(Object.keys(auto).sort()).toEqual(stacks.map((s) => s.name).sort());
    expect(Object.keys(nodes)).toEqual(['traefik_default']);
    const lines = edges(nets, nodes, (m) => auto[m]);
    expect(lines).toHaveLength(3);
    expect(lines[0].d).toMatch(/^M\d+(\.\d+)?,\d+ V\d+ H-?\d+ V\d+ H\d+$/);
  });

  it('never lays one box over another, even with every box open', () => {
    // a tall stack pushes its short neighbour into a second column; the next small group must not go under the short one
    const units = [
      ...Array.from({ length: 30 }, (_, i) => unit(`big${i}`, 'a-big', { networks: ['a_net'] })),
      unit('small0', 'a-small', { networks: ['a_net'] }),
      unit('one0', 'b-one', { networks: ['b_net'] }),
      unit('two0', 'b-two', { networks: ['b_net'] }),
    ];
    const stacks = stacksOf({ units });
    const { auto } = layout(stacks, sharedNetworks(stacks), () => true);
    const rects = stacks.map((s) => { const [x, y] = auto[s.name]; return [x, y, x + 280, y + boxHeight(s, true)]; });
    const overlaps = [];
    rects.forEach((a, i) => rects.slice(i + 1).forEach((b, j) => {
      if (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]) overlaps.push([stacks[i].name, stacks[i + 1 + j].name]);
    }));
    expect(overlaps).toEqual([]);
  });

  it('keeps a stack named like an object property as a plain name', () => {
    const stacks = stacksOf({ units: [unit('a', 'constructor', { networks: ['shared'] }), unit('b', 'other', { networks: ['shared'] })] });
    expect(sharedNetworks(stacks).shared).toEqual(['constructor', 'other']);
    expect(Object.keys(layout(stacks, sharedNetworks(stacks), () => false).auto).sort()).toEqual(['constructor', 'other']);
  });

  it('finds a stack by a container, an image, a web address or a port', () => {
    const [netbox, , traefik] = stacksOf(node);
    expect(matches(netbox, 'example.com')).toBe(true);
    expect(matches(netbox, 'postgres')).toBe(true);
    expect(matches(traefik, '443')).toBe(true);
    expect(matches(traefik, 'netbox')).toBe(false);
  });

  it('names Traefik as the web entry, other networks by their project', () => {
    expect(netLabel('traefik_default')).toBe('Traefik (web entry)');
    expect(netLabel('sanad_litellm_default')).toBe('sanad_litellm network');
    expect(netLabel('paperclip_internal')).toBe('paperclip_internal network');
  });
});

describe('server picker order (prototype PRS-SP-33)', () => {
  const host = (name, units = [], health = 'up') => ({ name, kind: 'managed', server_type: 'docker', health, units });
  const nodes = [
    host('quiet-a', [unit('a1', 'web')]),
    host('sandbox', [unit('s1', 'web', { state: 'exit2' }), unit('s2', 'web', { state: 'exit2' })]),
    host('prod', [unit('p1', 'web')]),
    host('lipton', [unit('l1', 'web')]),
    host('lost', [], 'unknown'),
    host('quiet-b', [unit('b1', 'web')]),
    { name: 'press-f1', kind: 'press' },
  ];
  const security = {
    available: true,
    findings: [{ node: 'prod', severity: 'Critical' }, { node: 'prod', severity: 'High' }, { node: 'sandbox', severity: 'High' }],
    servers: [{ node: 'lipton', status: 'Connected', update_now: 12, reboot_clears: 0 }, { node: 'quiet-a', status: 'New', update_now: 9 }],
  };

  it('puts the worst first, then everything else A to Z', () => {
    expect(rankHosts(nodes, security).map((h) => h.name)).toEqual(['prod', 'sandbox', 'lost', 'lipton', 'quiet-a', 'quiet-b']);
  });

  it('says what is wrong, at most two things, and nothing open plainly', () => {
    const by = Object.fromEntries(rankHosts(nodes, security).map((h) => [h.name, h]));
    expect(by.prod).toMatchObject({ label: 'Critical 1 · High 1', tone: 'crit', attention: true });
    expect(by.sandbox).toMatchObject({ label: 'High 1 · 2 down', tone: 'high' });
    expect(by.lost.label).toBe('Not reachable');
    expect(by.lipton).toMatchObject({ label: 'Update 12', tone: 'amber' });
    expect(by['quiet-a']).toMatchObject({ label: 'nothing open', tone: 'ok', attention: false });
  });

  it('never counts a server the monitoring has not read yet, and works with no security answer', () => {
    expect(rankHosts(nodes, null).map((h) => h.name)).toEqual(['lost', 'sandbox', 'lipton', 'prod', 'quiet-a', 'quiet-b']);
  });
});

describe('Servers tab address', () => {
  it('writes view and server together, and nothing for List', () => {
    expect(viewQuery('list', 'press-f1')).toEqual({ view: undefined, server: undefined });
    expect(viewQuery('cards', 'press-f1')).toEqual({ view: 'cards', server: undefined });
    expect(viewQuery('map', 'press-f1')).toEqual({ view: 'map', server: 'press-f1' });
    expect(viewQuery('map', '')).toEqual({ view: 'map', server: undefined });
  });
});

