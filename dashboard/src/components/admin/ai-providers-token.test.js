// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { h } from 'vue';
import { isSubscriptionToken, seatChoices, stepParts } from './policies-derive';

const calls = (globalThis.__providerCalls = { log: [], handler: null });

vi.mock('frappe-ui', () => ({
	call: (method, args) => { globalThis.__providerCalls.log.push([method, args]); return globalThis.__providerCalls.handler(method, args); },
	Dialog: { props: ['modelValue', 'options'], render() { return this.modelValue ? h('div', { 'data-size': this.options?.size }, [this.$slots['body-content']?.(), this.$slots.actions?.()]) : null; } },
	Button: { props: ['disabled'], emits: ['click'], render() { return h('button', { disabled: this.disabled, onClick: (e) => this.$emit('click', e) }, this.$slots.default?.()); } },
	FormControl: {
		props: ['label', 'modelValue', 'type', 'options'],
		emits: ['update:modelValue'],
		render() {
			const tag = this.type === 'select' ? 'select' : 'input';
			const set = (e) => this.$emit('update:modelValue', e.target.value);
			return h('div', [
				h('label', this.label),
				h(tag, { 'data-label': this.label, value: this.modelValue, onInput: set, onChange: set },
					(this.options || []).map((o) => h('option', { value: o.value }, o.label))),
			]);
		},
	},
}));
vi.mock('vue-sonner', () => ({ toast: { error: (...a) => globalThis.__toastErr?.(...a), success: () => {} } }));
vi.mock('../../utils/components', () => ({ confirmDialog: () => {} }));

import AiProviders from './AiProviders.vue';

const catalog = [
	{ provider_key: 'anthropic', label: 'Anthropic API key', auth_class: 'api_key', model_names: ['claude-sonnet'],
		how_to: ['Open the Anthropic Console and sign in.', 'Go to Settings, then API keys, then Create key.'] },
	{ provider_key: 'claude_token', label: 'Claude subscription token', auth_class: 'api_key',
		model_names: ['claude-opus-own', 'claude-sonnet-own', 'claude-haiku-own'],
		how_to: ['Run `claude setup-token` and copy the token.', 'Paste it in Subscription token.'] },
	{ provider_key: 'antigravity', label: 'Google AI (Antigravity CLI)', auth_class: 'own_cli', model_names: [],
		how_to: ['Run `agy` and sign in with a personal Google account.'] },
];
const seats = [
	{ name: 'AGSEAT-00001', user: 'owner@example.com', subscription: 'basher.example', status: 'active' },
	{ name: 'AGSEAT-00002', user: 'ana@example.com', subscription: 'basher.example', status: 'active' },
	{ name: 'AGSEAT-00003', user: 'ben@example.com', subscription: 'basher.example', status: 'active' },
	{ name: 'AGSEAT-00009', user: 'gone@example.com', subscription: 'basher.example', status: 'revoked' },
];
const handler = (method) => {
	if (method.endsWith('get_provider_catalog')) return Promise.resolve(catalog);
	if (method.endsWith('get_governance_overview')) return Promise.resolve({ seats });
	if (method.endsWith('get_accounts_overview')) return Promise.resolve({ groups: [] });
	if (method.endsWith('list_accounts')) return Promise.resolve([]);
	return Promise.resolve({});
};
const field = (w, label) => w.find(`[data-label="${label}"]`);
const button = (w, text) => w.findAll('button').find((b) => b.text() === text);
const open = async () => {
	calls.handler = handler;
	const w = mount(AiProviders, { attachTo: document.body });
	await flushPromises();
	await button(w, 'Add account').trigger('click');
	await flushPromises();
	return w;
};
const choose = async (w, provider) => { await field(w, 'Provider').setValue(provider); await flushPromises(); };

describe('providers helpers', () => {
	it('detects a subscription token by prefix only', () => {
		expect(isSubscriptionToken('sk-ant-oat01-abc')).toBe(true);
		expect(isSubscriptionToken('  sk-ant-oat01-abc')).toBe(true);
		expect(isSubscriptionToken('sk-ant-api03-abc')).toBe(false);
		expect(isSubscriptionToken('')).toBe(false);
		expect(isSubscriptionToken(undefined)).toBe(false);
	});
	it('offers live seats as person and site, never a revoked seat', () => {
		expect(seatChoices(seats).map((c) => c.value)).toEqual(['AGSEAT-00001', 'AGSEAT-00002', 'AGSEAT-00003']);
		expect(seatChoices(undefined)).toEqual([]);
	});
	it('splits a guide step into text and code parts', () => {
		expect(stepParts('Run `agy` and sign in.')).toEqual([
			{ code: false, text: 'Run ' }, { code: true, text: 'agy' }, { code: false, text: ' and sign in.' },
		]);
		expect(stepParts('No command here.')).toEqual([{ code: false, text: 'No command here.' }]);
		expect(stepParts(undefined)).toEqual([]);
	});
});

describe('AiProviders add account: the guide', () => {
	beforeEach(() => { document.body.innerHTML = ''; calls.log.length = 0; globalThis.__toastErr = undefined; });

	it('shows the provider steps, commands as code, and changes them with the provider', async () => {
		const w = await open();
		expect(w.find('[data-testid="guide-steps"]').text()).toContain('Open the Anthropic Console and sign in.');
		await choose(w, 'claude_token');
		const steps = w.find('[data-testid="guide-steps"]');
		expect(steps.text()).toContain('Paste it in Subscription token.');
		expect(steps.find('code').text()).toBe('claude setup-token');
	});

	it('the Google row has steps and a Close button, no key, no model and no connect', async () => {
		const w = await open();
		await choose(w, 'antigravity');
		expect(w.find('[data-testid="guide-steps"]').text()).toContain('Run');
		expect(w.text()).toContain('No key is stored here.');
		expect(field(w, 'API key').exists()).toBe(false);
		expect(field(w, 'Serve as model').exists()).toBe(false);
		expect(button(w, 'Test & connect')).toBeUndefined();
		expect(button(w, 'Close')).toBeDefined();
		expect(w.find('[data-size]').attributes('data-size')).toBe('3xl');
		await button(w, 'Close').trigger('click');
		await flushPromises();
		expect(w.find('[data-testid="guide-steps"]').exists()).toBe(false);
	});

	it('the API key flow keeps Weight and Monthly budget and uses the wide dialog', async () => {
		const w = await open();
		expect(w.find('[data-size]').attributes('data-size')).toBe('5xl');
		expect(field(w, 'API key').exists()).toBe(true);
		expect(field(w, 'Weight').exists()).toBe(true);
		expect(field(w, 'Monthly budget (USD)').exists()).toBe(true);
		expect(field(w, 'Only for (person)').exists()).toBe(false);
		expect(w.text()).toContain('2 gets twice as many as 1.');
		expect(w.text()).toContain('It does not stop requests.');
	});
});

describe('AiProviders add account: the subscription token flow', () => {
	beforeEach(() => { document.body.innerHTML = ''; calls.log.length = 0; globalThis.__toastErr = undefined; });

	it('names the field, shows the person with the live seats, picks the model, hides Weight and budget', async () => {
		const w = await open();
		await choose(w, 'claude_token');
		expect(field(w, 'Subscription token').exists()).toBe(true);
		expect(field(w, 'API key').exists()).toBe(false);
		expect(field(w, 'Only for (person)').findAll('option').map((o) => o.text())).toEqual(['Choose a person', 'owner@example.com (basher.example)', 'ana@example.com (basher.example)', 'ben@example.com (basher.example)']);
		expect(field(w, 'Only for (person)').element.value).toBe('__none__');
		expect(field(w, 'Serve as model').findAll('option').map((o) => o.text())).toEqual(['claude-opus-own', 'claude-sonnet-own', 'claude-haiku-own']);
		expect(field(w, 'Serve as model').element.value).toBe('claude-opus-own');
		expect(field(w, 'Weight').exists()).toBe(false);
		expect(field(w, 'Monthly budget (USD)').exists()).toBe(false);
	});

	it('refuses an API key in the token flow and a token in the API key flow, with a plain message', async () => {
		const w = await open();
		await field(w, 'API key').setValue('sk-ant-oat01-xyz');
		await flushPromises();
		expect(w.find('[data-testid="secret-hint"]').text()).toBe('This is a subscription token. Choose “Claude subscription token” in Provider.');
		expect(button(w, 'Test & connect').attributes('disabled')).toBeDefined();
		await choose(w, 'claude_token');
		await field(w, 'Subscription token').setValue('sk-ant-api03-xyz');
		await flushPromises();
		expect(w.find('[data-testid="secret-hint"]').text()).toBe('This is not a subscription token. It starts with sk-ant-oat01-.');
		expect(button(w, 'Test & connect').attributes('disabled')).toBeDefined();
		await field(w, 'Subscription token').setValue('sk-ant-oat01-xyz');
		await flushPromises();
		expect(w.find('[data-testid="secret-hint"]').text()).toBe('From claude setup-token. Starts with sk-ant-oat01-.');
		expect(button(w, 'Test & connect').attributes('disabled')).toBeUndefined();
	});

	it('clears what was pasted when the provider changes', async () => {
		const w = await open();
		await field(w, 'API key').setValue('sk-ant-api03-xyz');
		await choose(w, 'claude_token');
		expect(field(w, 'Subscription token').element.value).toBe('');
	});

	it('sends the person and the mapped model with a token, and no person with an API key', async () => {
		const w = await open();
		await choose(w, 'claude_token');
		await field(w, 'Subscription token').setValue('sk-ant-oat01-xyz');
		await field(w, 'Only for (person)').setValue('AGSEAT-00001');
		await button(w, 'Test & connect').trigger('click');
		await flushPromises();
		const sent = calls.log.find(([m]) => m.endsWith('connect_account'))[1];
		expect(sent).toMatchObject({ provider: 'claude_token', only_for_seat: 'AGSEAT-00001', serve_as_model: 'claude-opus-own' });
		calls.log.length = 0;
		await button(w, 'Add account').trigger('click');
		await flushPromises();
		await field(w, 'Serve as model').setValue('claude-sonnet');
		await field(w, 'API key').setValue('sk-ant-api03-xyz');
		await button(w, 'Test & connect').trigger('click');
		await flushPromises();
		const api = calls.log.find(([m]) => m.endsWith('connect_account'))[1];
		expect(api.provider).toBe('anthropic');
		expect(api.only_for_seat).toBeUndefined();
	});

	it('a token without a person is not sent', async () => {
		const errors = [];
		globalThis.__toastErr = (m) => errors.push(m);
		const w = await open();
		await choose(w, 'claude_token');
		await field(w, 'Subscription token').setValue('sk-ant-oat01-xyz');
		await flushPromises();
		await button(w, 'Test & connect').trigger('click');
		await flushPromises();
		expect(calls.log.some(([m]) => m.endsWith('connect_account'))).toBe(false);
		expect(errors.join(' ')).toContain('Only for (person)');
	});
});

describe('AiProviders add account: review cases', () => {
	beforeEach(() => { document.body.innerHTML = ''; calls.log.length = 0; globalThis.__toastErr = undefined; });
	const seatCalls = () => calls.log.filter(([m]) => m.endsWith('get_governance_overview')).length;

	it('a model name from the token flow never carries over to the API key flow', async () => {
		const w = await open();
		await choose(w, 'claude_token');
		expect(field(w, 'Serve as model').element.value).toBe('claude-opus-own');
		await choose(w, 'anthropic');
		expect(field(w, 'Serve as model').element.value).toBe('');
	});

	it('a blank or spaces-only token is not sent', async () => {
		const errors = [];
		globalThis.__toastErr = (m) => errors.push(m);
		const w = await open();
		await field(w, 'Serve as model').setValue('claude-sonnet');
		await field(w, 'API key').setValue('   ');
		await button(w, 'Test & connect').trigger('click');
		await flushPromises();
		expect(calls.log.some(([m]) => m.endsWith('connect_account'))).toBe(false);
		expect(errors.join(' ')).toContain('API key');
	});

	it('reloads the seat list each time the token flow is entered', async () => {
		const w = await open();
		await choose(w, 'claude_token');
		const first = seatCalls();
		expect(first).toBeGreaterThan(0);
		await choose(w, 'anthropic');
		await choose(w, 'claude_token');
		expect(seatCalls()).toBeGreaterThan(first);
	});

	it('says so when the seat list cannot be loaded', async () => {
		const w = await open();
		calls.handler = (method) => (method.endsWith('get_governance_overview') ? Promise.reject(new Error('down')) : handler(method));
		await choose(w, 'claude_token');
		expect(w.text()).toContain('Could not load the seat list.');
	});

	it('announces the refusal in a live region and gives the disabled button its reason', async () => {
		const w = await open();
		await field(w, 'API key').setValue('sk-ant-oat01-xyz');
		await flushPromises();
		expect(w.find('[data-testid="secret-hint"]').attributes('aria-live')).toBe('polite');
		expect(button(w, 'Test & connect').attributes('title')).toContain('subscription token');
	});

	it('forgets a pasted token when the dialog closes', async () => {
		const w = await open();
		await field(w, 'API key').setValue('sk-ant-api03-xyz');
		await button(w, 'Cancel').trigger('click');
		await flushPromises();
		expect(w.vm.f.token).toBe('');
	});
});

describe('AiProviders add account: Also for (people)', () => {
	beforeEach(() => { document.body.innerHTML = ''; calls.log.length = 0; globalThis.__toastErr = undefined; });
	const block = (w) => w.find('[data-testid="more-people"]');
	const boxes = (w) => block(w).findAll('input[type="checkbox"]');
	const tokenFlow = async () => { const w = await open(); await choose(w, 'claude_token'); return w; };

	it('is only in the token flow and starts as None', async () => {
		const w = await open();
		expect(block(w).exists()).toBe(false);
		await choose(w, 'claude_token');
		expect(block(w).exists()).toBe(true);
		expect(w.find('[data-testid="more-people-count"]').text()).toBe('None');
	});

	it('lists live people only, never the first person, and narrows with the search', async () => {
		const w = await tokenFlow();
		expect(boxes(w).map((b) => b.element.value)).toEqual(['AGSEAT-00001', 'AGSEAT-00002', 'AGSEAT-00003']);
		await field(w, 'Only for (person)').setValue('AGSEAT-00001');
		await flushPromises();
		expect(boxes(w).map((b) => b.element.value)).toEqual(['AGSEAT-00002', 'AGSEAT-00003']);
		await block(w).find('[data-testid="people-search"]').setValue('ben');
		expect(boxes(w).map((b) => b.element.value)).toEqual(['AGSEAT-00003']);
		await block(w).find('[data-testid="people-search"]').setValue('nobody');
		expect(block(w).text()).toContain('No one matches.');
	});

	it('shows the count and sends the ticked people with the account', async () => {
		const w = await tokenFlow();
		await field(w, 'Subscription token').setValue('sk-ant-oat01-xyz');
		await field(w, 'Only for (person)').setValue('AGSEAT-00001');
		await flushPromises();
		await boxes(w)[0].setValue(true);
		await boxes(w)[1].setValue(true);
		expect(w.find('[data-testid="more-people-count"]').text()).toBe('2 selected');
		await button(w, 'Test & connect').trigger('click');
		await flushPromises();
		const sent = calls.log.find(([m]) => m.endsWith('connect_account'))[1];
		expect(sent).toMatchObject({ provider: 'claude_token', only_for_seat: 'AGSEAT-00001', more_seats: ['AGSEAT-00002', 'AGSEAT-00003'] });
	});

	it('makes the first person leave the list when they were already ticked', async () => {
		const w = await tokenFlow();
		await boxes(w)[1].setValue(true);
		expect(w.vm.morePeople).toEqual(['AGSEAT-00002']);
		await field(w, 'Only for (person)').setValue('AGSEAT-00002');
		await flushPromises();
		expect(w.vm.morePeople).toEqual([]);
	});

	it('forgets the people on a provider switch and when the dialog closes', async () => {
		const w = await tokenFlow();
		await boxes(w)[0].setValue(true);
		await choose(w, 'anthropic');
		expect(w.vm.morePeople).toEqual([]);
		await choose(w, 'claude_token');
		await boxes(w)[0].setValue(true);
		await button(w, 'Cancel').trigger('click');
		await flushPromises();
		expect(w.vm.morePeople).toEqual([]);
		expect(w.vm.peopleQuery).toBe('');
	});

	it('sends no people with an API key', async () => {
		const w = await open();
		await field(w, 'Serve as model').setValue('claude-sonnet');
		await field(w, 'API key').setValue('sk-ant-api03-xyz');
		await button(w, 'Test & connect').trigger('click');
		await flushPromises();
		expect(calls.log.find(([m]) => m.endsWith('connect_account'))[1].more_seats).toBeUndefined();
	});

	it('gives the optional field a label and a hint that names the risk', async () => {
		const w = await tokenFlow();
		expect(block(w).find('#more-people-label').text()).toBe('Also for (people)');
		expect(block(w).find('#more-people-hint').text()).toContain('you take that risk');
		expect(block(w).find('[data-testid="people-search"]').attributes('aria-label')).toBe('Search people');
	});
});

describe('AiProviders table', () => {
	beforeEach(() => { document.body.innerHTML = ''; calls.log.length = 0; });

	it('shows the person in the Only for column of a locked account, full email on hover', async () => {
		calls.handler = (method) => {
			if (method.endsWith('get_accounts_overview')) {
				return Promise.resolve({ groups: [{ model: 'claude-opus-own', accounts: [
					{ account_label: 'Claude Max', serve_as_model: 'claude-opus-own', connected: true, only_for: 'owner@example.com (basher.example)' },
					{ account_label: 'DeepSeek', serve_as_model: 'deepseek-chat', connected: true, only_for: null },
				] }] });
			}
			return handler(method);
		};
		const w = mount(AiProviders, { attachTo: document.body });
		await flushPromises();
		const cells = w.findAll('[data-testid="only-for"]');
		expect(cells.length).toBe(1);
		expect(cells[0].text()).toBe('Owner');
		expect(cells[0].attributes('title')).toBe('owner@example.com\nSite: basher.example');
		expect(w.findAll('th').map((t) => t.text())).toContain('Only for');
	});
});
