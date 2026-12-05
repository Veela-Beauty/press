// @vitest-environment jsdom
// The two ways to and from the All skills list: the button on the Harvest page, and Harvest in a skill's trail.
import { describe, it, expect, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import { createRouter, createMemoryHistory } from 'vue-router';

const answer = (globalThis.__hvLinks = { data: null });
vi.mock('frappe-ui', () => ({
	createResource: () => reactive({ data: globalThis.__hvLinks.data, loading: false, error: null, reload() {} }),
}));

// imported after the mocks: this vitest (0.9) does not hoist vi.mock above static imports
const { default: Harvest } = await import('./Harvest.vue');
const { default: HarvestSkill } = await import('./HarvestSkill.vue');

const router = createRouter({
	history: createMemoryHistory(),
	routes: [
		{ path: '/watch-tower/harvest', name: 'Watch Tower Harvest', component: {} },
		{ path: '/watch-tower/harvest/skills', name: 'Watch Tower Harvest Skills', component: {} },
		{ path: '/watch-tower/harvest/skills/:skill', name: 'Watch Tower Harvest Skill', component: {}, props: true },
		{ path: '/watch-tower/harvest/:name', name: 'Watch Tower Harvest Item', component: {}, props: true },
	],
});
const trail = {
	props: ['items'],
	template: '<nav><a v-for="item in items" :key="item.label" :href="item.route">{{ item.label }}</a></nav>',
};
const stubs = { Header: { template: '<div><slot /></div>' }, Breadcrumbs: trail, WtStackedBars: true, WtTile: true, WtRadar: true };

describe('the All skills button', () => {
	it('sits in the header of Where approved lessons went and opens the list', async () => {
		await router.push('/watch-tower/harvest');
		answer.data = {
			waiting: [],
			days: ['2026-12-05'],
			per_day: {},
			new_24h: 0,
			previous_24h: 0,
			went: [],
			repeats: null,
			team: null,
		};
		const w = mount(Harvest, { global: { plugins: [router], stubs } });
		const header = w.findAll('.wt-card-h').find((h) => h.text().includes('Where approved lessons went'));
		const link = header.find('a');
		expect(link.text()).toBe('All skills');
		expect(link.attributes('href')).toBe('/watch-tower/harvest/skills');
		expect(link.classes()).toContain('wt-btn');
	});
});

describe('Harvest in a skill page trail', () => {
	const trailOf = async (query) => {
		await router.push({ path: '/watch-tower/harvest/skills/clean-code', query });
		answer.data = null;
		const w = mount(HarvestSkill, { props: { skill: 'clean-code' }, global: { plugins: [router], stubs } });
		return w.findAll('nav a').map((a) => [a.text(), a.attributes('href')]);
	};
	it('goes back to the list when the skill was opened from it', async () => {
		expect(await trailOf({ from: 'skills' })).toEqual([
			['Watch Tower', '/watch-tower/overview'],
			['Harvest', '/watch-tower/harvest/skills'],
			['clean-code', '/watch-tower/harvest/skills/clean-code'],
		]);
	});
	it('goes to Harvest when it was opened from an item', async () => {
		expect((await trailOf({}))[1]).toEqual(['Harvest', '/watch-tower/harvest']);
	});
});
