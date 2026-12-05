import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, it, expect } from 'vitest';
import { parse, compileTemplate } from '@vue/compiler-sfc';
import { appliedIps, errorOf, failText, failed, gaveUp, NGINX_FAIL, POLL_MAX_MS, rowsOf, shouldPoll, subText } from './gateway-blocklist';

const DATA = {
	blocked: [
		{ ip: '125.229.173.196', why: 'Key-guessing bot', when: '5 Dec 2026' },
		{ ip: '18.141.188.41', why: 'Key-guessing bot', when: '5 Dec 2026' },
	],
	pending: ['18.141.188.41'],
	status: null,
};

describe('rowsOf', () => {
	it('keeps the why text as written and flags pending rows', () => {
		expect(rowsOf(DATA)).toEqual([
			{ ip: '125.229.173.196', why: 'Key-guessing bot', when: '5 Dec 2026', pending: false },
			{ ip: '18.141.188.41', why: 'Key-guessing bot', when: '5 Dec 2026', pending: true },
		]);
	});
	it('shows the why text with its first letter capitalised', () => {
		const rows = rowsOf({ blocked: [{ ip: '1.1.1.1', why: 'key-guessing bot', when: 'x' }, { ip: '2.2.2.2', why: '', when: 'x' }, { ip: '3.3.3.3', when: 'x' }] });
		expect(rows.map((r) => r.why)).toEqual(['Key-guessing bot', '', '']);
	});
	it('is empty for no data', () => {
		expect(rowsOf(null)).toEqual([]);
		expect(rowsOf({ blocked: [] })).toEqual([]);
	});
});

describe('subText and failed', () => {
	it('words the sub line', () => expect(subText(7)).toBe('7 blocked at the gateway · nginx deny list'));
	it('fails only on ok === false', () => {
		expect(failed({ ok: false, at: 'x', message: 'm' })).toBe(true);
		expect(failed({ ok: true })).toBe(false);
		expect(failed(null)).toBe(false);
		expect(failed(undefined)).toBe(false);
	});
});

describe('failText', () => {
	it('shows the server message as written', () => {
		const m = 'The request was refused: the IP is not valid. Nothing changed.';
		expect(failText({ ok: false, message: m })).toBe(m);
	});
	it('falls back to the nginx sentence when the message is empty', () => {
		expect(failText({ ok: false, message: '' })).toBe(NGINX_FAIL);
		expect(failText({ ok: false, message: '   ' })).toBe(NGINX_FAIL);
		expect(failText({ ok: false })).toBe(NGINX_FAIL);
		expect(NGINX_FAIL).toBe('The last change was not applied: nginx refused the list, so the previous list is back. Nothing else changed.');
	});
});

describe('gaveUp', () => {
	const base = { data: DATA, waiting: ['18.141.188.41'], since: 0 };
	it('is true when the 3 minutes ended and an IP is still pending', () => {
		expect(gaveUp({ ...base, now: POLL_MAX_MS })).toBe(true);
	});
	it('is false inside the 3 minutes, when settled, or with no data', () => {
		expect(gaveUp({ ...base, now: 1000 })).toBe(false);
		expect(gaveUp({ data: { ...DATA, pending: [] }, waiting: [], since: 0, now: POLL_MAX_MS })).toBe(false);
		expect(gaveUp({ ...base, data: null, now: POLL_MAX_MS })).toBe(false);
	});
});

describe('appliedIps and shouldPoll', () => {
	it('lists waited IPs that left the list', () => {
		expect(appliedIps(['18.141.188.41'], { blocked: [DATA.blocked[0]] })).toEqual(['18.141.188.41']);
		expect(appliedIps(['18.141.188.41'], DATA)).toEqual([]);
	});
	it('polls while pending, stops when settled or after 3 minutes', () => {
		const base = { data: DATA, waiting: ['18.141.188.41'], since: 0, now: 15000 };
		expect(shouldPoll(base)).toBe(true);
		expect(shouldPoll({ ...base, data: { ...DATA, pending: [] }, waiting: [] })).toBe(false);
		expect(shouldPoll({ ...base, now: POLL_MAX_MS })).toBe(false);
		expect(shouldPoll({ ...base, data: null })).toBe(false);
	});
	it('polls when the server has not marked the IP pending yet', () => {
		expect(shouldPoll({ data: { ...DATA, pending: [] }, waiting: ['18.141.188.41'], since: 0, now: 1000 })).toBe(true);
	});
});

describe('errorOf', () => {
	it('reads Frappe messages first', () => {
		expect(errorOf({ messages: ['No access'] })).toBe('No access');
		expect(errorOf(null)).toBe('Something went wrong');
	});
});

describe('GatewayBlockList.vue', () => {
	const rel = 'components/admin/GatewayBlockList.vue';
	const src = readFileSync(resolve(process.cwd(), 'src', rel), 'utf8');
	it('parses and its template compiles', () => {
		const { descriptor, errors } = parse(src, { filename: rel });
		const tpl = compileTemplate({ source: descriptor.template.content, filename: rel, id: rel });
		expect(errors).toEqual([]);
		expect(tpl.errors).toEqual([]);
	});
	it('calls the documented methods, GET for the list', () => {
		expect(src).toContain("const API = 'sanad_ai_control_center.gateway.blocklist_api'");
		expect(src).toContain('url: `${API}.get_block_list`');
		expect(src).toContain("method: 'GET'");
		expect(src).toContain('call(`${API}.unblock`, { ip: target.value })');
	});
	it('uses the approved wording', () => {
		[
			'Blocked IPs',
			'Unblock',
			'It can reach the gateway again within a minute. It still needs a valid key to get an answer.',
			'Unblocking, within a minute',
			'Still waiting. Reload to check.',
			'No IP is blocked.',
			'Try again',
			' is unblocked.',
		].forEach((t) => expect(src).toContain(t));
	});
	it('shows the server message, a read error line, and stops on unmount', () => {
		expect(src).toContain('failText(data.status)');
		expect(src).toContain('Could not refresh the list');
		expect(src).toContain('onError: afterError');
		expect(src).toContain('let unmounted = false');
		expect(src).toContain('unmounted = true');
	});
	it('has no long dash, side stripe, uppercase labels or pill buttons', () => {
		expect(src).not.toMatch(/[–—]/);
		expect(src).not.toMatch(/border-l-[2-9]|border-s-[2-9]|border-inline-start|border-left/);
		expect(src).not.toMatch(/uppercase|tracking-|rounded-full/);
	});
});
