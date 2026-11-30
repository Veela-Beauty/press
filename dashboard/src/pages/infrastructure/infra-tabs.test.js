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
  it('has Servers, Inventory and Security, in that order', () => {
    const ids = [...script.matchAll(/\{ id: '(\w+)', label: '(\w+)' \}/g)].map((m) => m[1]);
    expect(ids).toEqual(['servers', 'inventory', 'security']);
  });

  it('frames the security monitoring on its own address, only once opened, shown only on its tab', () => {
    expect(script).toContain("const WAZUH_URL = 'https://kestrel-41.mvpstorm.com/'");
    expect(template).toMatch(/v-if="wazuhOpened"\s+v-show="tab === 'security'"\s+:src="WAZUH_URL"/);
    expect(script).toContain("const wazuhOpened = ref(tab.value === 'security')");
  });

  it('opens a tab only from the known tabs in the address, else Servers', () => {
    expect(script).toContain("FRAME_URL[route.query.tab] ? route.query.tab : 'servers'");
    expect(script).toContain('const FRAME_URL = { inventory: INVENTORY_URL, security: WAZUH_URL }');
  });

  it('"Open full screen" follows the open tab', () => {
    expect(template).toContain(':href="FRAME_URL[tab]"');
  });
});
