import { describe, it, expect } from 'vitest';
import { ageText, oldestText, seenText, diffLines, errorOf } from './harvest';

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
