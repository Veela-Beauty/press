import { describe, it, expect } from 'vitest';
import { mapHosts, stacksOf, sharedNetworks, stackState, boxHeight, layout, edges, matches, netLabel, BOX } from './infra-map';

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

  it('finds a stack by a container, an image, a web address or a port', () => {
    const [netbox, , traefik] = stacksOf(node);
    expect(matches(netbox, 'example.com')).toBe(true);
    expect(matches(netbox, 'postgres')).toBe(true);
    expect(matches(traefik, '443')).toBe(true);
    expect(matches(traefik, 'netbox')).toBe(false);
  });

  it('names Traefik as the web entry, other networks by their project', () => {
    expect(netLabel('traefik_default')).toBe('Traefik (web entry)');
    expect(netLabel('paperclip_internal')).toBe('paperclip network');
  });
});
