import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, it, expect } from 'vitest';
import { parse, compileScript } from '@vue/compiler-sfc';

// The Wazuh tab (0.7.98, owner 30 Nov: "make Wazuh a new tab like the other"): a third tab next to Inventory, framed
// like it, loaded only on first open. Run from the dashboard folder.
const rel = 'pages/infrastructure/InfraDashboard.vue';
const src = readFileSync(resolve(process.cwd(), 'src', rel), 'utf8');
const { descriptor } = parse(src, { filename: rel });
const script = compileScript(descriptor, { id: rel }).content;
const template = descriptor.template.content;

describe('Infrastructure tabs', () => {
  it('has Servers, Inventory, Security and Secrets, in that order', () => {
    const tabs = script.match(/const TABS = \[([\s\S]*?)\];/)[1];
    const ids = [...tabs.matchAll(/\{ id: '(\w+)', label: '(\w+)' \}/g)].map((m) => m[1]);
    expect(ids).toEqual(['servers', 'inventory', 'security', 'secrets']);
  });

  it('offers List, Cards and Map on the Servers tab, the map only in its own view', () => {
    const views = script.match(/const VIEWS = \[([\s\S]*?)\];/)[1];
    expect([...views.matchAll(/\{ id: '(\w+)', label: '(\w+)' \}/g)].map((m) => m[2])).toEqual(['List', 'Cards', 'Map']);
    expect(template).toMatch(/<ServerList\s+v-if="view !== 'map'"/);
    expect(template).toMatch(/<InfraMap\s+v-else\s+ref="infraMap"/);
  });

  it('puts Needs attention in a left column about the open server beside the map (prototype infra-map)', () => {
    expect(template).toContain(`:class="view === 'map' ? 'lg:flex lg:items-start lg:gap-4' : ''"`);
    expect(template).toContain(':server="attn.server"');
    expect(template).toContain('lg:w-[380px]');
    expect(script).toContain('serverSecurityFor(secData.value, mapServer.value)');
    expect(script).toContain('infraMap.value.show(name, unit)');
  });

  it('frames the security monitoring on its own address, only once opened, shown only on its tab', () => {
    expect(script).toContain("const WAZUH_URL = 'https://kestrel-41.mvpstorm.com/'");
    expect(template).toMatch(/v-if="wazuhOpened"\s+v-show="tab === 'security' && securityView === 'wazuh'"\s+:src="WAZUH_URL"/);
    expect(script).toContain("const wazuhOpened = ref(tab.value === 'security')");
  });

  // Bench SSH (prototype bench-ssh-access); its states are in bench-ssh.test.js
  it('keeps Wazuh the default on Security and offers Bench SSH only once its API has allowed the person', () => {
    expect(script).toContain("const securityView = ref('wazuh')");
    expect(script).toContain('const benchSshAllowed = ref(false)');
    expect(template).toMatch(/<div v-if="benchSshAllowed" v-show="tab === 'security'"/);
    expect(template).toContain('@allowed="benchSshAllowed = true"');
    expect(template).toMatch(/<BenchSshAccess\s+v-if="wazuhOpened"\s+v-show="benchSshShown"/);
    expect(script).toContain("tab.value === 'security' && securityView.value === 'bench-ssh'");
    const views = script.match(/const SECURITY_VIEWS = \[([\s\S]*?)\];/)[1];
    expect([...views.matchAll(/label: '([\w ]+)'/g)].map((m) => m[1])).toEqual(['Wazuh', 'Bench SSH']);
  });

  it('opens a tab only from the known tabs in the address, else Servers', () => {
    expect(script).toContain("TABS.some((t) => t.id === route.query.tab) ? route.query.tab : 'servers'");
    expect(script).toContain('const FRAME_URL = { inventory: INVENTORY_URL, security: WAZUH_URL }');
  });

  it('"Open full screen" follows the open tab, only on a tab that frames a tool', () => {
    expect(template).toContain(':href="fullScreenUrl"');
    expect(template).toContain('v-else-if="fullScreenUrl"');
    expect(script).toContain("tab.value === 'secrets' ? secretsOpen.value && SECRETS_URL : FRAME_URL[tab.value]");
  });

  // The Secrets tab (owner 11 Dec: "when I click open, open it inside"); its states are in secrets-tab.test.js
  it('keeps the vault in its own part, made on first open of the Secrets tab and kept', () => {
    expect(script).toContain("const SECRETS_URL = 'https://infisical.sanadeoi.mvpstorm.com'");
    expect(script).toContain("const secretsOpened = ref(tab.value === 'secrets')");
    expect(template).toContain('<SecretsTab v-if="secretsOpened" v-show="tab === \'secrets\'" :url="SECRETS_URL"');
    expect(template.match(/<iframe/g)).toHaveLength(2);
  });
});

describe('Map with many servers (prototype PRS-SP-33)', () => {
  const mapRel = 'pages/infrastructure/InfraMap.vue';
  const mapSrc = readFileSync(resolve(process.cwd(), 'src', mapRel), 'utf8');
  const listSrc = readFileSync(resolve(process.cwd(), 'src', 'pages/infrastructure/ServerList.vue'), 'utf8');

  it('switches servers with one picker, not one button per server', () => {
    expect(mapSrc).toContain('<InfraServerPicker :hosts="ranked"');
    expect(mapSrc).not.toMatch(/v-for="h in hosts"/);
  });

  it('opens on the server needing attention most, fixed once the security answer is in', () => {
    expect(mapSrc).toContain('const ranked = computed(() => rankHosts(props.nodes, props.serverSecurity));');
    expect(mapSrc).toContain('if (!byName(server.value) && first && !loading) server.value = first;');
  });

  it('keeps the view and the server in the address, and List and Cards open a server in the map', () => {
    expect(script).toContain('const want = viewQuery(v, s);');
    expect(script).toContain('router.replace({ query: { ...route.query, ...want } })');
    expect(script).toContain('watch([view, mapServer]');
    expect(template).toContain('@map="onMap"');
    expect(template).toContain(':initial-server="mapServer"');
    expect(listSrc.match(/\$emit\('map', node\.name\)/g)).toHaveLength(2);
  });
});
