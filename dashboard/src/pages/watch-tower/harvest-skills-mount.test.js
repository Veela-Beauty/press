// @vitest-environment jsdom
// Harvest, All skills (prototype PRS-SP-36), mounted with the server's answer stubbed.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { reactive } from 'vue';
import { createRouter, createMemoryHistory } from 'vue-router';

const answer = (globalThis.__hvSkills = { resource: { data: null, loading: false, error: null } });
vi.mock('frappe-ui', () => ({
	createResource: () => reactive({ ...globalThis.__hvSkills.resource, reload() {} }),
}));

// imported after the mocks: this vitest (0.9) does not hoist vi.mock above static imports
const { default: HarvestSkills } = await import('./HarvestSkills.vue');
const { skillsView } = await import('./harvest-skills');

// a real router: this vitest (0.9) does not apply vi.mock to node_modules imports
const router = createRouter({
	history: createMemoryHistory(),
	routes: [
		{ path: '/watch-tower/harvest/skills', name: 'Watch Tower Harvest Skills', component: {} },
		{ path: '/watch-tower/harvest/skills/:skill', name: 'Watch Tower Harvest Skill', component: {}, props: true },
	],
});
await router.push('/watch-tower/harvest/skills');

const repo = [{ where: 'Skills repo', branch: '', people: [] }];
const pcOnly = [{ where: 'This PC only', branch: '', people: ['Eslam'] }];
const skill = (name, score, extra = {}) => ({
	name,
	score,
	versions: 3,
	changed: '2026-11-30',
	low_score: score < 60,
	weakest: 'Examples 0/20',
	waiting: 0,
	lives_in: repo,
	...extra,
});
const page = (skills, extra = {}) => {
	answer.resource = {
		loading: false,
		error: null,
		data: {
			skills,
			repo_read: true,
			counts: { all: skills.length, waiting: 1, below_80: 2, outside: 1 },
			...extra,
		},
	};
	return mount(HarvestSkills, { global: { plugins: [router], stubs: { Header: true, Breadcrumbs: true } } });
};
const many = Array.from({ length: 45 }, (_, i) => skill(`skill-${String(i).padStart(2, '0')}`, 10 + i));

beforeEach(() => Object.assign(skillsView, { filter: 'all', sort: 'score', page: 0 }));

describe('All skills', () => {
	it('opens on the lowest score first, 20 rows, with the six heads of the prototype', () => {
		const w = page(many);
		expect(w.findAll('thead th').map((th) => th.text())).toEqual(['Skill', 'Version', 'Scorelowest first', 'Weakest part', 'Lessons', 'Lives in']);
		const rows = w.findAll('tbody tr');
		expect(rows).toHaveLength(20);
		expect(rows[0].find('.mono').text()).toBe('skill-00');
	});

	it('the filter buttons carry the server counts and the active one is pressed', () => {
		const w = page(many);
		const buttons = w.findAll('.hs-filters button');
		expect(buttons.map((b) => b.text())).toEqual(['All 45', 'Lessons waiting 1', 'Below 80 2', 'Not in the skills repo 1']);
		expect(buttons.map((b) => b.attributes('aria-pressed'))).toEqual(['true', 'false', 'false', 'false']);
	});

	it('a filter shows only its rows and goes back to page 1', async () => {
		const w = page([skill('a-skill', 90, { waiting: 2 }), skill('b-skill', 50), skill('c-skill', 95, { lives_in: pcOnly })]);
		await w.findAll('.hs-filters button')[1].trigger('click');
		expect(w.findAll('tbody tr').map((r) => r.find('.mono').text())).toEqual(['a-skill']);
		await w.findAll('.hs-filters button')[3].trigger('click');
		expect(w.findAll('tbody tr').map((r) => r.find('.mono').text())).toEqual(['c-skill']);
	});

	it('the rows under Not in the skills repo are as many as its count says, a branch-only skill included', async () => {
		const branchOnly = [{ where: 'Skills repo', branch: 'skills-wt-x', people: ['Eslam'] }];
		const w = page(
			[skill('a-skill', 90), skill('b-skill', 80, { lives_in: branchOnly }), skill('c-skill', 70, { lives_in: pcOnly })],
			{ counts: { all: 3, waiting: 0, below_80: 1, outside: 2 } },
		);
		const buttons = w.findAll('.hs-filters button');
		await buttons[3].trigger('click');
		expect(w.findAll('tbody tr')).toHaveLength(Number(buttons[3].find('.hs-m').text()));
		expect(w.findAll('tbody tr').map((r) => r.find('.mono').text())).toEqual(['c-skill', 'b-skill']);
	});

	it('with the repo unread, Not in the skills repo keeps today\'s rule: a branch folder counts as in', async () => {
		const branchOnly = [{ where: 'Skills repo', branch: 'skills-wt-x', people: ['Eslam'] }];
		const w = page([skill('b-skill', 80, { lives_in: branchOnly }), skill('c-skill', 70, { lives_in: pcOnly })], {
			repo_read: false,
			counts: { all: 2, waiting: 0, below_80: 1, outside: 1 },
		});
		await w.findAll('.hs-filters button')[3].trigger('click');
		expect(w.findAll('tbody tr').map((r) => r.find('.mono').text())).toEqual(['c-skill']);
	});

	it('a sort head orders the rows and says its order beside it', async () => {
		const w = page([skill('b-skill', 50), skill('a-skill', 90)]);
		await w.findAll('thead th button')[0].trigger('click');
		expect(w.findAll('tbody tr').map((r) => r.find('.mono').text())).toEqual(['a-skill', 'b-skill']);
		expect(w.find('thead th').text()).toBe('SkillA to Z');
		expect(w.find('thead th').attributes('aria-sort')).toBe('ascending');
	});

	it('the pager goes to the next 20 and the last page holds the rest', async () => {
		const w = page(many);
		expect(w.find('.wt-pager').text()).toContain('Page 1 of 3');
		await w.findAll('.wt-pager button')[1].trigger('click');
		expect(w.findAll('tbody tr')[0].find('.mono').text()).toBe('skill-20');
		await w.findAll('.wt-pager button')[1].trigger('click');
		expect(w.findAll('tbody tr')).toHaveLength(5);
	});

	it('the Low chip has its own slot on every row, filled only under 60', () => {
		const w = page([skill('a-skill', 59), skill('b-skill', 60)]);
		const slots = w.findAll('.hs-lowslot');
		expect(slots).toHaveLength(2);
		expect(slots.map((s) => s.text())).toEqual(['Low', '']);
	});

	it('a repo skill opens its page from the list; one only on a PC is plain text', () => {
		const w = page([skill('a-skill', 90), skill('b-skill', 95, { lives_in: pcOnly })]);
		const links = w.findAll('tbody a');
		expect(links.map((a) => a.text())).toEqual(['a-skill']);
		expect(links[0].attributes('href')).toBe('/watch-tower/harvest/skills/a-skill?from=skills');
		expect(w.findAll('tbody tr')[1].find('a').exists()).toBe(false);
	});

	it('a skill only in a branch folder of the skills repo is plain text too: its page would not open', () => {
		const branchOnly = [{ where: 'Skills repo', branch: 'skills-wt-x', people: ['Eslam'] }];
		const w = page([skill('a-skill', 90, { lives_in: branchOnly })]);
		expect(w.find('tbody a').exists()).toBe(false);
		expect(w.find('tbody .mono').text()).toBe('a-skill');
	});

	it('shows the version, the weakest part, the waiting lessons and where each lives', () => {
		const w = page([
			skill('a-skill', 90, { versions: 9, waiting: 2, lives_in: [...repo, { where: 'Skills repo', branch: 'skills-wt-x', people: ['Eslam'] }] }),
			skill('b-skill', 95, { versions: 0, changed: '', lives_in: pcOnly }),
		]);
		const [a, b] = w.findAll('tbody tr').map((r) => r.findAll('td').map((td) => td.text().replace(/\s+/g, ' ')));
		expect(a.slice(1)).toEqual(['v9 · 30 Nov', '90', 'Examples 0/20', '2 waiting', 'Skills repo, Skills reposkills-wt-x']);
		expect(b.slice(1)).toEqual(['not in git', '95', 'Examples 0/20', '', 'This PC onlyEslam']);
	});

	it('says plainly when the skills repo could not be read', () => {
		expect(page([skill('a-skill', 90)], { repo_read: false }).find('.hs-note').text()).toContain('could not be read');
		expect(page([skill('a-skill', 90)]).find('.hs-note').exists()).toBe(false);
	});

	it('an empty answer and an empty filter each say so', async () => {
		expect(page([]).text()).toContain('No skills to list yet.');
		const w = page([skill('a-skill', 90)]);
		await w.findAll('.hs-filters button')[1].trigger('click');
		expect(w.text()).toContain('No skills match this filter.');
	});

	it('a failed load shows the message and a Try again button', () => {
		answer.resource = { loading: false, data: null, error: { messages: ['Only the platform owner can open Harvest.'] } };
		const w = mount(HarvestSkills, { global: { plugins: [router], stubs: { Header: true, Breadcrumbs: true } } });
		expect(w.text()).toContain('Only the platform owner can open Harvest.');
		expect(w.find('button').text()).toBe('Try again');
	});
});

describe('the filter in the address (the Harvest number cards open the list with it)', () => {
	const open = async (query) => {
		await router.push({ path: '/watch-tower/harvest/skills', query });
		return page([skill('a-skill', 90), skill('b-skill', 50, { waiting: 1 }), skill('c-skill', 95, { lives_in: pcOnly })]);
	};
	const pressed = (w) => w.findAll('.hs-filters button[aria-pressed="true"]').map((b) => b.text().replace(/\s+\d+$/, ''));

	it('?filter=below_80 starts on Below 80, lowest score first, on page 1', async () => {
		Object.assign(skillsView, { sort: 'name', page: 3 });
		const w = await open({ filter: 'below_80' });
		expect(pressed(w)).toEqual(['Below 80']);
		expect(skillsView).toMatchObject({ filter: 'below_80', sort: 'score', page: 0 });
		expect(w.findAll('tbody tr').map((r) => r.find('.mono').text())).toEqual(['b-skill']);
	});

	it('?filter=outside starts on Not in the skills repo', async () => {
		const w = await open({ filter: 'outside' });
		expect(pressed(w)).toEqual(['Not in the skills repo']);
	});

	it('?filter=nonsense is ignored and the list stays on All', async () => {
		const w = await open({ filter: 'nonsense' });
		expect(pressed(w)).toEqual(['All']);
		expect(skillsView.filter).toBe('all');
	});

	it('no filter in the address keeps the view the owner left', async () => {
		Object.assign(skillsView, { filter: 'waiting', sort: 'name', page: 0 });
		const w = await open({});
		expect(pressed(w)).toEqual(['Lessons waiting']);
		expect(skillsView.sort).toBe('name');
	});

	it('the filter leaves the address once applied, so Back does not undo a later choice', async () => {
		await open({ filter: 'below_80' });
		await flushPromises();
		expect(router.currentRoute.value.query).toEqual({});
	});
});
