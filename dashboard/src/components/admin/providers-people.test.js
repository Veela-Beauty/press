import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { onlyForPeople, personName, onlyForShort, onlyForTitle } from './policies-derive';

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
