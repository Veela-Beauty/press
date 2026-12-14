import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { onlyForPeople, personName, onlyForShort, onlyForTitle, catalogOrder, heldModels, poolPartners, sameSeats, listLabels } from './policies-derive';

describe('Serves as: one token, several models', () => {
	it('sends the ticked names in catalog order, a name gone from the catalog last', () => {
		const order = ['claude-opus-own', 'claude-sonnet-own', 'claude-haiku-own'];
		expect(catalogOrder(['claude-haiku-own', 'claude-opus-own'], order)).toEqual(['claude-opus-own', 'claude-haiku-own']);
		expect(catalogOrder(['old-own', 'claude-sonnet-own'], order)).toEqual(['claude-sonnet-own', 'old-own']);
		expect(catalogOrder(undefined, order)).toEqual([]);
	});
	it('marks a model held by another account for other people, like the server check', () => {
		const rows = [
			{ name: 'A', provider: 'Ana Max', serves: ['claude-sonnet-own'], seats: ['S2'], enabled: 1 },
			{ name: 'B', provider: 'Same people', serves: ['claude-opus-own'], seats: ['S1'], enabled: 1 },
			{ name: 'C', provider: 'Off, nobody', serves: ['claude-haiku-own'], seats: [], enabled: 0 },
			{ name: 'D', provider: 'Pool key', serves: ['claude-haiku-own'], seats: [], enabled: 1 },
		];
		expect(heldModels(rows, null, ['S1'])).toEqual({ 'claude-sonnet-own': 'Ana Max', 'claude-haiku-own': 'Pool key' });
		expect(heldModels(rows, 'A', ['S1'])).toEqual({ 'claude-haiku-own': 'Pool key' });
	});
});

describe('Serves as: a pool that shares its names changes its people together', () => {
	const rows = [
		{ name: 'A', provider: 'claude_token', serves: ['claude-opus-own', 'claude-sonnet-own'], seats: ['S1', 'S2'], enabled: 1 },
		{ name: 'B', provider: 'claude_token 2', serves: ['claude-sonnet-own', 'claude-haiku-own'], seats: ['S2', 'S1'], enabled: 0 },
		{ name: 'C', provider: 'Ana Max', serves: ['claude-sonnet-own'], seats: ['S3'], enabled: 1 },
		{ name: 'D', provider: 'Same people, other name', serves: ['claude-haiku-own'], seats: ['S1', 'S2'], enabled: 1 },
		{ provider: 'Not connected yet', serves: ['cheap'], seats: [] },
	];
	it('finds the accounts with the same people before the edit that share a ticked name, disabled ones too', () => {
		expect(poolPartners(rows, 'A', ['S1', 'S2'], ['claude-opus-own', 'claude-sonnet-own']).map((r) => r.name)).toEqual(['B']);
		expect(poolPartners(rows, 'A', ['S1', 'S2'], ['claude-opus-own', 'claude-haiku-own']).map((r) => r.name)).toEqual(['B', 'D']);
	});
	it('finds nobody when the shared name is unticked, the people differ, or there were no people', () => {
		expect(poolPartners(rows, 'A', ['S1', 'S2'], ['claude-opus-own'])).toEqual([]);
		expect(poolPartners(rows, 'A', ['S1'], ['claude-sonnet-own'])).toEqual([]);
		expect(poolPartners(rows, 'A', [], ['claude-sonnet-own'])).toEqual([]);
		expect(poolPartners(undefined, 'A', ['S1'], undefined)).toEqual([]);
	});
	it('does not count a partner as holding a model for other people, an account with other people still does', () => {
		expect(heldModels(rows, 'A', ['S1', 'S2', 'S3'], ['B'])).toEqual({ 'claude-haiku-own': 'Same people, other name', 'claude-sonnet-own': 'Ana Max' });
		expect(heldModels(rows, 'A', ['S1', 'S2', 'S3'], ['B', 'D'])).toEqual({ 'claude-sonnet-own': 'Ana Max' });
		expect(heldModels(rows, 'A', ['S1', 'S2', 'S3'])).toHaveProperty('claude-haiku-own', 'claude_token 2');
	});
	it('compares people as sets and joins labels in words', () => {
		expect(sameSeats(['S2', 'S1'], ['S1', 'S2', 'S1'])).toBe(true);
		expect(sameSeats(['S1'], ['S1', 'S2'])).toBe(false);
		expect(listLabels(['A'])).toBe('A');
		expect(listLabels(['A', 'B'])).toBe('A and B');
		expect(listLabels(['A', 'B', 'C'])).toBe('A, B and C');
		expect(listLabels(undefined)).toBe('');
	});
});

const read = (rel) => readFileSync(resolve(process.cwd(), 'src', rel), 'utf8');
const SITE = 'optiflowerp.sandbox.mvpstorm.com';
const four = `marco.maher@optiflowsys.com (${SITE}), eslamelgogary@optiflowsys.com (${SITE}), louay.hossam@optiflowsys.com (${SITE}), abdelrahman.essam@optiflowsys.com (${SITE})`;

describe('Only for: short names on the Providers table', () => {
	it('splits the overview text into people', () => {
		expect(onlyForPeople(four)).toHaveLength(4);
		expect(onlyForPeople(four)[0]).toEqual({ user: 'marco.maher@optiflowsys.com', site: SITE });
		expect(onlyForPeople(null)).toEqual([]);
		expect(onlyForPeople('solo@example.com')).toEqual([{ user: 'solo@example.com', site: '' }]);
	});

	it('makes a name from the email', () => {
		expect(personName('marco.maher@optiflowsys.com')).toBe('Marco Maher');
		expect(personName('abdelrahman_essam@x.com')).toBe('Abdelrahman Essam');
		expect(personName('eslamelgogary@optiflowsys.com')).toBe('Eslamelgogary');
		expect(personName('')).toBe('');
	});

	it('shows two names then +N, all of them when two or fewer', () => {
		expect(onlyForShort(onlyForPeople(four))).toBe('Marco Maher, Eslamelgogary +2');
		expect(onlyForShort(onlyForPeople(`a.b@x.com (${SITE}), c@x.com (${SITE})`))).toBe('A B, C');
		expect(onlyForShort([])).toBe('');
	});

	it('hover lists every email, and the site once when they share it', () => {
		expect(onlyForTitle(onlyForPeople(four)).split('\n')).toEqual([
			'marco.maher@optiflowsys.com', 'eslamelgogary@optiflowsys.com', 'louay.hossam@optiflowsys.com',
			'abdelrahman.essam@optiflowsys.com', `Site: ${SITE}`,
		]);
		expect(onlyForTitle(onlyForPeople('a@x.com (one.site), b@x.com (two.site)'))).toBe('a@x.com (one.site)\nb@x.com (two.site)');
	});
});

describe('Sanad AI panel: the title shows once', () => {
	it.each(['AiProviders', 'AiSeats', 'AiSubscriptions', 'AiBuySeats'])('%s draws no heading of its own (the panel shows the tab name)', (name) => {
		expect(read(`components/admin/${name}.vue`)).not.toMatch(/<h[12][\s>]/);
	});
});
