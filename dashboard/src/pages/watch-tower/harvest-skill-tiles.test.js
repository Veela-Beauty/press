// @vitest-environment jsdom
// Harvest number row (owner 5 Dec, prototype PRS-SP-36 view #overview): the two cards Skills below 80 and Not in the
// skills repo, read from get_skills on their own, each opening All skills already filtered.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { reactive } from 'vue';
import { createRouter, createMemoryHistory } from 'vue-router';

const OVERVIEW = 'sanad_ai_control_center.harvest.api.get_overview';
const SKILLS = 'sanad_ai_control_center.harvest.api.get_skills';
const answers = (globalThis.__hvTiles = {});
const live = (globalThis.__hvTilesLive = {});
vi.mock('frappe-ui', () => ({
	createResource: (options) => {
		const resource = reactive({ ...globalThis.__hvTiles[options.url], reload() {} });
		globalThis.__hvTilesLive[options.url] = resource;
		return resource;
	},
}));

// imported after the mocks: this vitest (0.9) does not hoist vi.mock above static imports
const { default: Harvest } = await import('./Harvest.vue');

const router = createRouter({
	history: createMemoryHistory(),
	routes: [
		{ path: '/watch-tower/harvest', name: 'Watch Tower Harvest', component: {} },
		{ path: '/watch-tower/harvest/skills', name: 'Watch Tower Harvest Skills', component: {} },
		{ path: '/watch-tower/harvest/:name', name: 'Watch Tower Harvest Item', component: {}, props: true },
	],
});
const stubs = { Header: true, Breadcrumbs: true, WtStackedBars: true, WtPager: true, HarvestWaiting: true };

const overview = {
	waiting: [],
	days: ['2026-12-05'],
	per_day: {},
	new_24h: 3,
	previous_24h: 2,
	went: [],
	repeats: { this_week: 1, last_week: 2, weeks: [] },
	team: null,
};
const repo = [{ where: 'Skills repo', branch: '', people: [] }];
const pcOnly = [{ where: 'This PC only', branch: '', people: ['Eslam'] }];
const pcAndRepo = [...repo, { where: 'This PC only', branch: '', people: ['Eslam'] }];
const skill = (name, score, lives_in = repo) => ({ name, score, low_score: score < 60, lives_in });
const skills = {
	skills: [skill('a', 90), skill('b', 70), skill('c', 50, pcOnly), skill('d', 40, pcOnly), skill('e', 75, pcAndRepo)],
	repo_read: true,
	counts: { all: 5, waiting: 0, below_80: 4, outside: 2 },
};
const mountPage = async ({ skillsResource }) => {
	answers[OVERVIEW] = { data: overview, loading: false, error: null };
	answers[SKILLS] = skillsResource;
	await router.push('/watch-tower/harvest');
	return mount(Harvest, { global: { plugins: [router], stubs } });
};
const numbers = (w) => w.find('.hv-numbers');

beforeEach(() => {
	for (const key of Object.keys(answers)) delete answers[key];
});

describe('the Skills cards in the Harvest number row', () => {
	it('shows Skills below 80 with its line and the amber chip, and Not in the skills repo with its line', async () => {
		const w = await mountPage({ skillsResource: { data: skills, loading: false, error: null } });
		const parts = (t) => [t.find('.t').text(), t.find('.v').text(), t.find('.c').text(), t.find('.wt-flag').exists() ? t.find('.wt-flag').text() : ''];
		const tiles = numbers(w).findAll('.wt-tile');
		expect(parts(tiles.find((t) => t.find('.t').text() === 'Skills below 80'))).toEqual(['Skills below 80', '4', 'of 5 · lowest first', '2 below 60']);
		expect(parts(tiles.find((t) => t.find('.t').text() === 'Not in the skills repo'))).toEqual(['Not in the skills repo', '2', '2 on this PC only', '']);
		expect(numbers(w).findAll('.animate-pulse')).toHaveLength(0);
	});

	it('has no chip when no skill is below 60', async () => {
		const answer = { ...skills, skills: [skill('a', 90), skill('b', 70)], counts: { all: 2, waiting: 0, below_80: 1, outside: 0 } };
		const w = await mountPage({ skillsResource: { data: answer, loading: false, error: null } });
		const tile = numbers(w).findAll('.wt-tile').find((t) => t.text().startsWith('Skills below 80'));
		expect(tile.find('.wt-flag').exists()).toBe(false);
		expect(tile.text()).toContain('of 2 · lowest first');
	});

	it('the card for the waiting row keeps its place: five cards, no empty slot', async () => {
		const w = await mountPage({ skillsResource: { data: skills, loading: false, error: null } });
		expect(numbers(w).findAll('.wt-tile')).toHaveLength(5);
	});

	it('shows two grey skeleton cards while the skills are read, then the cards', async () => {
		const w = await mountPage({ skillsResource: { data: null, loading: true, error: null } });
		expect(numbers(w).findAll('.animate-pulse')).toHaveLength(2);
		expect(numbers(w).findAll('.wt-tile')).toHaveLength(3);
		expect(numbers(w).text()).not.toContain('Skills below 80');
		live[SKILLS].loading = false;
		live[SKILLS].data = skills;
		await flushPromises();
		expect(numbers(w).findAll('.animate-pulse')).toHaveLength(0);
		expect(numbers(w).text()).toContain('Skills below 80');
	});

	it('says "Could not be read just now" on a failed read, with no number and no way in', async () => {
		const w = await mountPage({ skillsResource: { data: null, loading: false, error: { messages: ['boom'] } } });
		const failed = numbers(w).findAll('.wt-tile').filter((t) => t.text().includes('Could not be read just now'));
		expect(failed.map((t) => t.find('.t').text())).toEqual(['Skills below 80', 'Not in the skills repo']);
		for (const tile of failed) {
			expect(tile.find('.v').text()).toBe('');
			expect(tile.attributes('role')).toBeUndefined();
		}
		await failed[0].trigger('click');
		await flushPromises();
		expect(router.currentRoute.value.name).toBe('Watch Tower Harvest');
	});

	it('a click on Skills below 80 opens All skills filtered to Below 80, and the other to Not in the skills repo', async () => {
		const w = await mountPage({ skillsResource: { data: skills, loading: false, error: null } });
		const tile = (label) => numbers(w).findAll('.wt-tile').find((t) => t.text().startsWith(label));
		await tile('Skills below 80').trigger('click');
		await flushPromises();
		expect(router.currentRoute.value.name).toBe('Watch Tower Harvest Skills');
		expect(router.currentRoute.value.query).toEqual({ filter: 'below_80' });
		await router.push('/watch-tower/harvest');
		await tile('Not in the skills repo').trigger('click');
		await flushPromises();
		expect(router.currentRoute.value.query).toEqual({ filter: 'outside' });
	});

	it('the cards are buttons that take the keyboard', async () => {
		const w = await mountPage({ skillsResource: { data: skills, loading: false, error: null } });
		const tile = numbers(w).findAll('.wt-tile').find((t) => t.text().startsWith('Skills below 80'));
		expect(tile.attributes('role')).toBe('button');
		expect(tile.attributes('tabindex')).toBe('0');
	});
});
