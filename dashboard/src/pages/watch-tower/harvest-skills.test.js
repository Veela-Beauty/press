import { describe, it, expect, beforeEach } from 'vitest';
import {
	SKILLS_PAGE_SIZE,
	SKILL_COLUMNS,
	SKILL_FILTERS,
	SKILL_SORTS,
	barWidth,
	dayLabel,
	hasPage,
	inRepo,
	placeParts,
	placesText,
	setFilter,
	setSort,
	skillsPage,
	skillsView,
	versionText,
	weakestParts,
} from './harvest-skills';

const repoPlace = { where: 'Skills repo', branch: '', people: [] };
const pcPlace = { where: 'This PC only', branch: '', people: ['Eslam'] };
const skill = (name, score, extra = {}) => ({
	name,
	score,
	versions: 2,
	changed: '2026-11-30',
	waiting: 0,
	weakest: 'Examples 0/20',
	low_score: score < 60,
	lives_in: [repoPlace],
	...extra,
});
const names = (page) => page.rows.map((r) => r.name);

describe('the filters', () => {
	const rows = [
		skill('a-skill', 90),
		skill('b-skill', 70, { waiting: 2 }),
		skill('c-skill', 79, { lives_in: [pcPlace] }),
		skill('d-skill', 80),
	];
	it('are the four of the prototype, in order', () => {
		expect(SKILL_FILTERS.map((f) => f.key)).toEqual(['all', 'waiting', 'below_80', 'outside']);
		expect(SKILL_FILTERS.map((f) => f.label)).toEqual(['All', 'Lessons waiting', 'Below 80', 'Not in the skills repo']);
	});
	it('keep the right rows', () => {
		const kept = (filter) => names(skillsPage(rows, { filter, sort: 'name' }));
		expect(kept('all')).toEqual(['a-skill', 'b-skill', 'c-skill', 'd-skill']);
		expect(kept('waiting')).toEqual(['b-skill']);
		expect(kept('below_80')).toEqual(['b-skill', 'c-skill']);
		expect(kept('outside')).toEqual(['c-skill']);
		expect(kept('nonsense')).toHaveLength(4);
	});
	it('"Not in the skills repo" follows the server: a branch-only skill is outside when the repo was read, inside when it was not', () => {
		const branchOnly = skill('e-skill', 90, { lives_in: [{ where: 'Skills repo', branch: 'skills-wt-a', people: ['Eslam'] }] });
		const all = [...rows, branchOnly];
		const outside = (repoRead) => names(skillsPage(all, { filter: 'outside', sort: 'name', repoRead }));
		expect(outside(true)).toEqual(['c-skill', 'e-skill']);
		expect(outside(undefined)).toEqual(['c-skill', 'e-skill']);
		expect(outside(false)).toEqual(['c-skill']);
	});
	it('a skill is in the repo when one of its places is the skills repo, a branch folder included', () => {
		expect(inRepo(skill('x', 1))).toBe(true);
		expect(inRepo(skill('x', 1, { lives_in: [{ where: 'Skills repo', branch: 'skills-wt-a', people: ['Eslam'] }] }))).toBe(true);
		expect(inRepo(skill('x', 1, { lives_in: [pcPlace, { where: 'sanad-ui repo', branch: '', people: [] }] }))).toBe(false);
		expect(inRepo({})).toBe(false);
	});
	it('a skill opens its page only with a place in the skills repo itself, not a branch folder alone', () => {
		const branchOnly = { where: 'Skills repo', branch: 'skills-wt-a', people: ['Eslam'] };
		expect(hasPage(skill('x', 1))).toBe(true);
		expect(hasPage(skill('x', 1, { lives_in: [branchOnly, repoPlace] }))).toBe(true);
		expect(hasPage(skill('x', 1, { lives_in: [branchOnly] }))).toBe(false);
		expect(hasPage(skill('x', 1, { lives_in: [pcPlace] }))).toBe(false);
		expect(hasPage({})).toBe(false);
	});
});

describe('the sorts', () => {
	const rows = [
		skill('b-skill', 70, { changed: '2026-11-01', waiting: 1 }),
		skill('a-skill', 70, { changed: '2026-11-30', waiting: 3 }),
		skill('c-skill', 55, { changed: '', waiting: 3 }),
		skill('d-skill', 95, { changed: '2026-10-01', waiting: 0 }),
	];
	const order = (sort) => names(skillsPage(rows, { sort }));
	it('lowest score first, the name settles a tie', () => {
		expect(order('score')).toEqual(['c-skill', 'a-skill', 'b-skill', 'd-skill']);
	});
	it('name A to Z', () => {
		expect(order('name')).toEqual(['a-skill', 'b-skill', 'c-skill', 'd-skill']);
	});
	it('a name with a hyphen sorts by its letters as written, not by a dictionary that skips punctuation', () => {
		const odd = [skill('ai-film', 1), skill('aiding', 1), skill('ai_x', 1)];
		expect(names(skillsPage(odd, { sort: 'name' }))).toEqual(['ai-film', 'ai_x', 'aiding'].sort());
	});
	it('version newest first, a skill with no day last', () => {
		expect(order('changed')).toEqual(['a-skill', 'b-skill', 'd-skill', 'c-skill']);
	});
	it('lessons most first, then the lower score, then the name', () => {
		expect(order('waiting')).toEqual(['c-skill', 'a-skill', 'b-skill', 'd-skill']);
	});
	it('an unknown sort is the default, lowest score first', () => {
		expect(order('nonsense')).toEqual(order('score'));
	});
	it('says its order beside the head and its aria-sort', () => {
		expect(Object.fromEntries(Object.entries(SKILL_SORTS).map(([k, s]) => [k, s.how]))).toEqual({
			name: 'A to Z',
			changed: 'newest first',
			score: 'lowest first',
			waiting: 'most first',
		});
		expect(SKILL_SORTS.score.direction).toBe('ascending');
		expect(SKILL_SORTS.changed.direction).toBe('descending');
	});
	it('does not reorder the rows it was given', () => {
		const before = names({ rows });
		skillsPage(rows, { sort: 'name' });
		expect(names({ rows })).toEqual(before);
	});
});

describe('the pages of 20', () => {
	const rows = Array.from({ length: 45 }, (_, i) => skill(`skill-${String(i).padStart(2, '0')}`, i));
	it('hold 20 rows, then 20, then the rest', () => {
		expect(SKILLS_PAGE_SIZE).toBe(20);
		const pages = [0, 1, 2].map((page) => skillsPage(rows, { page }));
		expect(pages.map((p) => p.rows.length)).toEqual([20, 20, 5]);
		expect(pages[2].rows[0].name).toBe('skill-40');
		expect(pages.map((p) => [p.total, p.pages])).toEqual([[45, 3], [45, 3], [45, 3]]);
	});
	it('a page past the end shows the last, a negative one the first', () => {
		expect(skillsPage(rows, { page: 9 }).page).toBe(2);
		expect(skillsPage(rows, { page: -3 }).page).toBe(0);
	});
	it('no rows is one empty page', () => {
		expect(skillsPage([], {})).toEqual({ rows: [], total: 0, pages: 1, page: 0 });
		expect(skillsPage(undefined, {}).total).toBe(0);
	});
});

describe('the view the list keeps', () => {
	beforeEach(() => Object.assign(skillsView, { filter: 'all', sort: 'score', page: 0 }));
	it('opens on All, lowest score first, page 1', () => {
		expect({ ...skillsView }).toEqual({ filter: 'all', sort: 'score', page: 0 });
	});
	it('a new filter or sort goes back to page 1', () => {
		skillsView.page = 2;
		setFilter('waiting');
		expect({ ...skillsView }).toEqual({ filter: 'waiting', sort: 'score', page: 0 });
		skillsView.page = 2;
		setSort('name');
		expect({ ...skillsView }).toEqual({ filter: 'waiting', sort: 'name', page: 0 });
	});
});

describe('the cells', () => {
	it('the columns, the sortable ones named', () => {
		expect(SKILL_COLUMNS.map((c) => c.label)).toEqual(['Skill', 'Version', 'Score', 'Weakest part', 'Lessons', 'Lives in']);
		expect(SKILL_COLUMNS.filter((c) => c.sort).map((c) => c.sort)).toEqual(['name', 'changed', 'score', 'waiting']);
		expect(SKILL_COLUMNS.filter((c) => c.wide).map((c) => c.label)).toEqual(['Weakest part', 'Lives in']);
	});
	it('a day as the prototype writes it', () => {
		expect(dayLabel('2026-11-30')).toBe('30 Nov');
		expect(dayLabel('2026-02-08')).toBe('8 Feb');
		expect(['', null, undefined, 'soon', '2026-13-01'].map(dayLabel)).toEqual(['', '', '', '', '']);
	});
	it('a version, or not in git', () => {
		expect(versionText({ versions: 9 })).toBe('v9');
		expect(versionText({ versions: 0 })).toBe('not in git');
	});
	it('the weakest part and its fraction', () => {
		expect(weakestParts('Examples 0/20')).toEqual({ part: 'Examples', fraction: '0/20' });
		expect(weakestParts('Edge cases 2/15')).toEqual({ part: 'Edge cases', fraction: '2/15' });
		expect(weakestParts('')).toEqual({ part: '', fraction: '' });
		expect(weakestParts(null)).toEqual({ part: '', fraction: '' });
		expect(weakestParts('odd text')).toEqual({ part: 'odd text', fraction: '' });
	});
	it('a place: the repo alone, a branch folder, or who holds it', () => {
		expect(placeParts(repoPlace)).toEqual({ text: 'Skills repo', note: '', branch: false });
		expect(placeParts({ where: 'Skills repo', branch: 'skills-wt-send-check', people: ['Eslam'] })).toEqual({
			text: 'Skills repo',
			note: 'skills-wt-send-check',
			branch: true,
		});
		expect(placeParts({ where: 'This PC only', branch: '', people: ['Eslam', 'Marco Maher'] })).toEqual({
			text: 'This PC only',
			note: 'Eslam, Marco Maher',
			branch: false,
		});
		expect(placeParts({ where: 'sanad-ui repo', branch: '' }).note).toBe('');
	});
	it('all the places in one line for the narrow layout', () => {
		const row = {
			lives_in: [repoPlace, { where: 'Skills repo', branch: 'skills-wt-a', people: ['Eslam'] }, { where: 'sanad-ui repo', branch: '', people: ['Eslam'] }],
		};
		expect(placesText(row)).toBe('Skills repo, Skills repo skills-wt-a, sanad-ui repo Eslam');
		expect(placesText({})).toBe('');
	});
	it('the score bar stays inside its track', () => {
		expect([-5, 0, 54, 100, 140, 'x', null].map(barWidth)).toEqual([0, 0, 54, 100, 100, 0, 0]);
	});
});
