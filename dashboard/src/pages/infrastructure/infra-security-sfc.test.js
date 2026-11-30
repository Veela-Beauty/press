import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, it, expect } from 'vitest';
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc';

// Run from the dashboard folder (yarn vitest run): paths are relative to dashboard/src.
const read = (rel) => readFileSync(resolve(process.cwd(), 'src', rel), 'utf8');
const FILES = ['NeedsAttention', 'ServerList', 'ServerChildRows', 'InfraDashboard'].map((n) => `pages/infrastructure/${n}.vue`);

describe.each(FILES)('%s', (rel) => {
  const src = read(rel);
  const { descriptor, errors } = parse(src, { filename: rel });
  it('parses', () => expect(errors).toEqual([]));
  it('compiles its script and template', () => {
    const script = compileScript(descriptor, { id: rel });
    const tpl = compileTemplate({ source: descriptor.template.content, filename: rel, id: rel, compilerOptions: { bindingMetadata: script.bindings } });
    expect(tpl.errors).toEqual([]);
  });
});

describe('server security wiring', () => {
  it.each(['NeedsAttention', 'ServerList'])('%s imports __ and uses it in its template', (name) => {
    const rel = `pages/infrastructure/${name}.vue`;
    const { descriptor } = parse(read(rel), { filename: rel });
    const script = compileScript(descriptor, { id: rel });
    expect(script.bindings.__).toBeDefined();
    expect(descriptor.template.content).toContain("__('");
  });
  it('the page loads the hub read and passes it down', () => {
    const src = read('pages/infrastructure/InfraDashboard.vue');
    expect(src).toContain('useServerSecurity()');
    expect(src).toContain(':server-security="secData"');
    expect(src).toContain("name: 'Watch Tower Client'");
  });
  it('a failed or unsettled hub read never shows the last answer or the green All clear', () => {
    const page = read('pages/infrastructure/InfraDashboard.vue');
    expect(page).toContain('secFailed.value ? null : serverSecurity.data');
    expect(page).toContain(':server-security-loading="secLoading"');
    expect(page).not.toContain(':server-security="serverSecurity.data"');
    const na = read('pages/infrastructure/NeedsAttention.vue');
    expect(na).toContain('serverSecurityLoading: { type: Boolean');
    expect(na).toContain('props.serverSecurityLoading');
    for (const text of ["__('Needs attention')", "__('All clear')", "__('Nothing needs attention.')", "__('Security checked from outside {0}.'"]) expect(na).toContain(text);
  });
  it('the cards line is amber where a task is waiting', () => {
    expect(read('pages/infrastructure/ServerList.vue')).toContain("cellsOf(node).update > 0 ? 'font-semibold text-amber-700'");
  });
  it('the rows under a server span the added columns, so their background reaches the right edge', () => {
    expect(read('pages/infrastructure/ServerChildRows.vue')).toContain('extra: { type: Number');
    const rows = read('pages/infrastructure/ServerChildRows.vue');
    expect(rows).toContain(':colspan="1 + extra"');
    expect(rows).toContain(':colspan="6 + extra"');
    expect(rows).not.toContain('<td colspan="6"');
    expect(rows).not.toContain('<td colspan="7"');
    expect(read('pages/infrastructure/ServerList.vue')).toContain(':extra="SEC_COLS.length + 1"');
  });
  it('findings the page does not show are counted with a link to the hub desk list', () => {
    expect(read('pages/infrastructure/NeedsAttention.vue')).toContain('/app/client-finding?');
  });
  it('the one row for sites behind a security fix links to the Updates page only when the router knows it', () => {
    expect(read('pages/infrastructure/NeedsAttention.vue')).toContain('$router.hasRoute(r.link.name)');
    expect(read('pages/infrastructure/infra-derive.js')).toContain("name: 'Watch Tower Updates'");
  });
  it('new rows never use a coloured side stripe', () => {
    const src = read('pages/infrastructure/NeedsAttention.vue') + read('pages/infrastructure/ServerList.vue');
    expect(src).not.toMatch(/border-l-[2-9]|border-s-[2-9]|border-inline-start: [2-9]px/);
  });
});
