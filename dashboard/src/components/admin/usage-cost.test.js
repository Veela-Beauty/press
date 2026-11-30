import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, it, expect } from 'vitest';
import { parse, compileTemplate } from '@vue/compiler-sfc';
import { fmtTokens, fmtUsd, shareText, shareWidth } from './usage-cost-derive.js';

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

describe('AiUsageCost.vue', () => {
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
