import { describe, it, expect } from 'vitest';
import { ageText, oldestText, seenText, diffLines, errorOf, sourceLayers, wentRows, versusText, anyWent, radarPoints } from './harvest';

describe('ages', () => {
	it('hours under a day, days after', () => {
		expect([0, 5, 23, 24, 98].map(ageText)).toEqual(['1 h ago', '5 h ago', '23 h ago', '1 d ago', '4 d ago']);
	});
	it('the oldest waiting item, in days', () => {
		expect(oldestText([])).toBe('nothing waiting');
		expect(oldestText([{ age_hours: 5 }])).toBe('oldest today');
		expect(oldestText([{ age_hours: 30 }])).toBe('oldest 1 day');
		expect(oldestText([{ age_hours: 98 }, { age_hours: 2 }])).toBe('oldest 4 days');
	});
});

describe('seen', () => {
	it('once, times, and people when more than one', () => {
		expect(seenText({ seen_count: 1, seen_people: 1 })).toBe('once');
		expect(seenText({ seen_count: 7, seen_people: 1 })).toBe('7 times');
		expect(seenText({ seen_count: 3, seen_people: 2 })).toBe('3 times, 2 people');
	});
});

describe('the proposed change', () => {
	it('marks added, removed and context lines, and drops empty ones', () => {
		expect(diffLines('  4. Clear the cache\n+ Restart too\n- Deploy after review\n')).toEqual([
			{ kind: 'ctx', text: '  4. Clear the cache' },
			{ kind: 'add', text: '+ Restart too' },
			{ kind: 'del', text: '- Deploy after review' },
		]);
		expect(diffLines(null)).toEqual([]);
	});
	it('splits on Windows line endings too', () => {
		expect(diffLines('+ a\r\n- b\r\n')).toEqual([
			{ kind: 'add', text: '+ a' },
			{ kind: 'del', text: '- b' },
		]);
	});
});

describe('errors', () => {
	it('the server message first, then the error text', () => {
		expect(errorOf({ messages: ['This item was already decided: Approved.'] })).toBe('This item was already decided: Approved.');
		expect(errorOf(new Error('Network'))).toBe('Network');
		expect(errorOf(undefined)).toBe('Something went wrong');
	});
});

describe('the lessons-per-day chart', () => {
	it('one layer per source, in a fixed order, with Watch Tower colours', () => {
		const layers = sourceLayers({ 'PC lesson': [1, 2], 'Agent run': [0, 1], 'Your correction': [3, 0] });
		expect(layers.map((l) => l.name)).toEqual(['From the PCs', 'Agent runs', 'Your corrections']);
		expect(layers.map((l) => l.color)).toEqual(['#2a78d6', '#eb6834', '#4a3aa7']);
		expect(layers[2].values).toEqual([3, 0]);
	});
	it('a source with no rows gets an empty list', () => {
		expect(sourceLayers({}).map((l) => l.values)).toEqual([[], [], []]);
	});
});

describe('where approved lessons went', () => {
	it('names, units and places, singular and plural', () => {
		expect(
			wentRows([
				{ target_type: 'Skill', count: 13, names: 4 },
				{ target_type: 'App', count: 1, names: 1 },
				{ target_type: 'Project', count: 0, names: 0 },
			]),
		).toEqual([
			{ title: 'Skills', what: '13 changes', where: '4 skills' },
			{ title: 'Apps', what: '1 lesson', where: '1 app repo' },
			{ title: 'Projects', what: '0 lessons', where: '0 projects' },
		]);
	});
	it('skips a target type it does not know', () => {
		expect(wentRows([{ target_type: 'Team', count: 1, names: 1 }])).toEqual([]);
	});
	it('the comparison line', () => expect(versusText(6)).toBe('previous 24 h: 6'));
	it('anyWent: true when one count is above zero, false for all zeros or no data', () => {
		expect(anyWent([{ count: 0 }, { count: 2 }])).toBe(true);
		expect(anyWent([{ count: 0 }, { count: 0 }])).toBe(false);
		expect(anyWent(undefined)).toBe(false);
	});
});

describe('the radar', () => {
	const parts = [1, 2, 3, 4, 5].map((i) => ({ name: `P${i}`, max: 10, value: 10 }));
	it('a full part sits on the outer ring, the first axis straight up', () => {
		const [x, y] = radarPoints(parts, 'value', { r: 100, cx: 200, cy: 150 })[0];
		expect([Math.round(x), Math.round(y)]).toEqual([200, 50]);
	});
	it('an empty or missing value sits in the centre, a value over the maximum on the ring', () => {
		const odd = [{ max: 10, value: 0 }, { max: 10 }, { max: 10, value: 30 }];
		const pts = radarPoints(odd, 'value', { r: 100, cx: 200, cy: 150 }).map(([x, y]) => [Math.round(x), Math.round(y)]);
		expect(pts[0]).toEqual([200, 150]);
		expect(pts[1]).toEqual([200, 150]);
		expect(Math.round(Math.hypot(pts[2][0] - 200, pts[2][1] - 150))).toBe(100);
	});
});
