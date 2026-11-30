import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, it, expect } from 'vitest';
import { parse } from '@vue/compiler-sfc';

// Owner, 30 Nov: "Insights — Adoption: AI slop here". The Insights tab's own text stays plain. Run from the dashboard folder.
const rel = 'components/admin/AiInsights.vue';
const template = parse(readFileSync(resolve(process.cwd(), 'src', rel), 'utf8'), { filename: rel }).descriptor.template.content;

describe('Insights tab text', () => {
  it('has no long or short dash, ellipsis or math sign', () => {
    expect(template).not.toMatch(/[—–…×÷]/);
  });

  it('has no uppercase labels', () => {
    expect(template).not.toMatch(/\buppercase\b/);
  });

  it('does not repeat the tab name in its heading', () => {
    expect(template).not.toMatch(/>\s*Insights\b/);
    expect(template).toContain('>Adoption</h3>');
  });
});
