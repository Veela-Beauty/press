import { readFileSync, readdirSync } from 'fs';
import { resolve } from 'path';
import { describe, it, expect } from 'vitest';
import { parse, compileTemplate } from '@vue/compiler-sfc';
import { FIRST_ROWS, fmtTokens, fmtUsd, shareText, shareWidth, visibleRows } from './usage-cost-derive.js';

// Run from the dashboard folder (yarn vitest run): paths are relative to dashboard/src.
const src = readFileSync(resolve(process.cwd(), 'src/components/admin/AiUsageCost.vue'), 'utf8');

describe('usage cost helpers', () => {
	it('shows tokens in K and M and zero as 0', () => {
		expect(fmtTokens(0)).toBe('0');
		expect(fmtTokens(null)).toBe('0');
		expect(fmtTokens(950)).toBe('950');
		expect(fmtTokens(12400)).toBe('12 K');
		expect(fmtTokens(1198000)).toBe('1.20 M');
	});
	it('shows dollars with two decimals', () => {
		expect(fmtUsd(7.456)).toBe('$7.46');
		expect(fmtUsd(undefined)).toBe('$0.00');
	});
	it('shows a share of a limit, "-" without a limit, and "<1%" for a small one', () => {
		expect(shareText(null)).toBe('-');
		expect(shareText(0)).toBe('0%');
		expect(shareText(0.4)).toBe('<1%');
		expect(shareText(12.4)).toBe('12%');
		expect(shareWidth(null)).toBe('0%');
		expect(shareWidth(150)).toBe('100%');
		expect(shareWidth(4)).toBe('4%');
	});
});

describe('seats shown in the table', () => {
	const rows = Array.from({ length: 40 }, (_, i) => ({ user: 'u' + i }));
	it('shows the first 15, or all of them', () => {
		expect(FIRST_ROWS).toBe(15);
		expect(visibleRows(rows, false)).toHaveLength(15);
		expect(visibleRows(rows, true)).toHaveLength(40);
		expect(visibleRows(rows.slice(0, 3), false)).toHaveLength(3);
		expect(visibleRows(rows, false)[0].user).toBe('u0');
	});
});

describe('AiUsageCost.vue', () => {
	it('has a Show all button only above the first 15 seats', () => {
		expect(src).toContain("'Show all ' + userUsage.length");
		expect(src).toContain('v-if="userUsage.length > firstRows"');
		expect(src).toContain('v-for="u in shownUsage"');
	});
	it('parses and its template compiles', () => {
		const { descriptor, errors } = parse(src, { filename: 'AiUsageCost.vue' });
		const tpl = compileTemplate({ source: descriptor.template.content, filename: 'AiUsageCost.vue', id: 'usage-cost' });
		expect(errors).toEqual([]);
		expect(tpl.errors).toEqual([]);
	});
	it('reads the per-seat numbers from get_usage_cost and shows the six columns', () => {
		expect(src).toContain('sanad_ai_control_center.api.get_usage_cost');
		['tokens_counted', 'notional_cost_usd', 'spend_period_usd', 'user_usage'].forEach((k) => expect(src).toContain(k));
		['User', 'Type', 'Share of limit', 'Tokens', 'Spend', 'Notional'].forEach((h) => expect(src).toContain('>' + h + '</th>'));
	});
	it('keeps the labels in sentence case, with no long dash and no colour-only bar', () => {
		expect(src).not.toMatch(/\buppercase\b/);
		expect(src).not.toMatch(/[–—]/);
		expect(src).not.toMatch(/bg-(red|yellow|green)-500/);
	});
});

describe('colours of the admin screens', () => {
	// The dashboard's built CSS has no indigo (checked on press-ctrl, 30 Nov): an indigo class draws nothing, so the Weekly active
	// users bars looked empty. Blue, green, gray, red, yellow and orange exist.
	it('uses no indigo class in src/components/admin', () => {
		const dir = resolve(process.cwd(), 'src/components/admin');
		const files = readdirSync(dir).filter((f) => f.endsWith('.vue'));
		const bad = files.filter((f) => /(bg|text|border)-indigo-/.test(readFileSync(resolve(dir, f), 'utf8')));
		expect(bad).toEqual([]);
	});
	it('draws the Weekly active users bars in blue and says "1 user"', () => {
		const insights = readFileSync(resolve(process.cwd(), 'src/components/admin/AiInsights.vue'), 'utf8');
		['bg-blue-900', 'bg-blue-500', 'bg-blue-300'].forEach((c) => expect(insights).toContain(c));
		expect(insights).toContain("=== 1 ? 'user' : 'users'");
	});
});

describe('Analytics tabs', () => {
	// The portal's tabs have one style (components/_shared/tabClasses.js): bold near-black active text, no underline, no border.
	const tabs = readFileSync(resolve(process.cwd(), 'src/components/admin/AnalyticsGovernance.vue'), 'utf8');
	it('uses the shared tab classes, not its own underline and border', () => {
		expect(tabs).toContain("from '../_shared/tabClasses.js'");
		expect(tabs).toContain('tabClass(tab === t.id)');
		expect(tabs).not.toMatch(/border-b/);
	});
});
