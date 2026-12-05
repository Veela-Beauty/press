import { describe, it, expect } from 'vitest';
import { ageText, oldestText, seenText, diffLines, errorOf, sourceLayers, wentRows, versusText, anyWent, radarPoints, repeatLayers, anyRepeats, teamPage, TEAM_ROWS, hasTokens, tokensText, waitingTotal, tileOldest, oldestHoursText, filterParams, hasFilters, waitingSub, shownLabel, bulkAsk, bulkDone, readAgoText, minutesAgoText } from './harvest';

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

describe('repeat mistakes per week', () => {
	it('one slate layer with the weekly values', () => {
		expect(repeatLayers({ per_week: [1, 2] })).toEqual([{ name: 'Repeat mistakes', color: '#5b6b7b', values: [1, 2] }]);
		expect(repeatLayers(undefined)[0].values).toEqual([]);
	});
	it('anyRepeats is false for all zeros or no data', () => {
		expect(anyRepeats({ per_week: [0, 0, 0] })).toBe(false);
		expect(anyRepeats({ per_week: [0, 2] })).toBe(true);
		expect(anyRepeats(undefined)).toBe(false);
	});
});

describe('releases on the Skills row', () => {
	const row = (target_type, releases) => wentRows([{ target_type, count: 1, names: 1, releases }])[0];
	it('plural and singular on a Skill row', () => {
		expect(row('Skill', 2).releases).toBe('2 releases');
		expect(row('Skill', 1).releases).toBe('1 release');
	});
	it('no text for null, missing, or on App and Project rows', () => {
		expect(row('Skill', null)).not.toHaveProperty('releases');
		expect(row('Skill', undefined)).not.toHaveProperty('releases');
		expect(row('App', 3)).not.toHaveProperty('releases');
		expect(row('Project', 3)).not.toHaveProperty('releases');
	});
});

describe('the team table', () => {
	const team = Array.from({ length: 12 }, (_, i) => ({ person: `P${i + 1}`, shared: i, approved: 0 }));
	it('5 rows a page', () => {
		expect(TEAM_ROWS).toBe(5);
		expect(teamPage(team, 0).map((t) => t.person)).toEqual(['P1', 'P2', 'P3', 'P4', 'P5']);
		expect(teamPage(team, 1).map((t) => t.person)).toEqual(['P6', 'P7', 'P8', 'P9', 'P10']);
		expect(teamPage(team, 2)).toHaveLength(2);
		expect(teamPage(undefined, 0)).toEqual([]);
	});
});

describe('tokens per person', () => {
	it('shows millions with one decimal, smaller counts in full', () => {
		expect(tokensText(69209877)).toBe('69.2 M');
		expect(tokensText(1000000)).toBe('1.0 M');
		expect(tokensText(2128)).toBe('2,128');
		expect(tokensText(0)).toBe('0');
		expect(tokensText(undefined)).toBe('');
	});
	it('shows the column only when the server read tokens', () => {
		expect(hasTokens([{ person: 'A', tokens: 0 }])).toBe(true);
		expect(hasTokens([{ person: 'A' }])).toBe(false);
		expect(hasTokens(undefined)).toBe(false);
	});
});

describe('the waiting tile', () => {
	it('uses the whole count and the oldest age from cc 0.13.1', () => {
		const data = { waiting: [{ age_hours: 5 }], waiting_total: 834, oldest_hours: 98 };
		expect(waitingTotal(data)).toBe(834);
		expect(tileOldest(data)).toBe('oldest 4 days');
		expect(oldestHoursText(30)).toBe('oldest 1 day');
	});
	it('an older server without the new keys falls back to the rows', () => {
		const data = { waiting: [{ age_hours: 50 }, { age_hours: 2 }] };
		expect(waitingTotal(data)).toBe(2);
		expect(tileOldest(data)).toBe('oldest 2 days');
	});
	it('says nothing is waiting at zero', () => {
		expect(tileOldest({ waiting: [], waiting_total: 0, oldest_hours: null })).toBe('nothing waiting');
	});
});

describe('the waiting filters', () => {
	it('sends only the filters that are set', () => {
		expect(filterParams({ q: '', kind: '', target_type: '', source_type: '' })).toEqual({});
		expect(filterParams({ q: ' cache ', kind: 'Trap', target_type: '', source_type: 'Agent run' })).toEqual({
			q: 'cache',
			kind: 'Trap',
			source_type: 'Agent run',
		});
	});
	it('cuts the search to 100 characters and ignores blanks', () => {
		expect(filterParams({ q: 'x'.repeat(150) }).q).toHaveLength(100);
		expect(hasFilters({ q: '   ' })).toBe(false);
		expect(hasFilters({ target_type: 'App' })).toBe(true);
	});
});

describe('the waiting card words', () => {
	it('the sub line shows N of M only when filtered', () => {
		expect(waitingSub(834, 834, false)).toBe('oldest first · 834 waiting');
		expect(waitingSub(46, 834, true)).toBe('oldest first · 46 of 834 waiting');
	});
	it('the bulk buttons carry the count', () => {
		expect(shownLabel('reject', 46)).toBe('Reject 46 shown');
		expect(shownLabel('approve', 0)).toBe('Approve 0 shown');
	});
	it('the confirm and the done line', () => {
		expect(bulkAsk('approve', 11)).toEqual({
			title: 'Approve 11 lessons?',
			text: 'Every lesson shown, on every page of this filter, goes where it says.',
			confirm: 'Approve 11',
		});
		expect(bulkAsk('reject', 1).title).toBe('Reject 1 lesson?');
		expect(bulkAsk('reject', 3).text).toBe('Every lesson shown, on every page of this filter, is rejected with this reason.');
		expect(bulkDone('Approved', 11)).toBe('Approved 11 lessons.');
		expect(bulkDone('Rejected', 1)).toBe('Rejected 1 lesson.');
	});
});

describe('when the skills list was read', () => {
	it('minutes, hours, days from the server clock', () => {
		const asOf = '2026-12-05 12:00:00.123456';
		expect(readAgoText('2026-12-05 11:56:00', asOf)).toBe('Read 4 min ago');
		expect(readAgoText('2026-12-05 11:59:50', asOf)).toBe('Read just now');
		expect(readAgoText('2026-12-05 09:00:00', asOf)).toBe('Read 3 h ago');
		expect(readAgoText('2026-12-03T12:00:00', asOf)).toBe('Read 2 d ago');
	});
	it('nothing when the server sent no time', () => {
		expect(readAgoText(null, '2026-12-05 12:00:00')).toBe('');
		expect(readAgoText(undefined)).toBe('');
	});
});

describe('read time from the server', () => {
	it('uses the minutes the server counted', () => {
		expect(minutesAgoText(0)).toBe('Read just now');
		expect(minutesAgoText(4)).toBe('Read 4 min ago');
		expect(minutesAgoText(180)).toBe('Read 3 h ago');
		expect(minutesAgoText(2880)).toBe('Read 2 d ago');
		expect(minutesAgoText(null)).toBe('');
		expect(minutesAgoText(-1)).toBe('');
	});
});
