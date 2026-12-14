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
vi.mock('vue-sonner', () => ({ toast: { error: (...a) => globalThis.__toastErr?.(...a), success: (...a) => globalThis.__toastOk?.(...a) } }));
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
		expect(w.find('[data-testid="people"]').exists()).toBe(false);
		expect(w.text()).toContain('2 gets twice as many as 1.');
		expect(w.text()).toContain('It does not stop requests.');
	});
});

describe('AiProviders add account: the subscription token flow', () => {
	beforeEach(() => { document.body.innerHTML = ''; calls.log.length = 0; globalThis.__toastErr = undefined; });
	const people = (w) => w.find('[data-testid="people"]').findAll('input[type="checkbox"]');
	const serves = (w) => w.find('[data-testid="serves"]').findAll('input[type="checkbox"]');

	it('names the field, lists the live people, ticks every model, hides Weight and budget', async () => {
		const w = await open();
		await choose(w, 'claude_token');
		expect(field(w, 'Subscription token').exists()).toBe(true);
		expect(field(w, 'API key').exists()).toBe(false);
		expect(people(w).map((b) => b.element.value)).toEqual(['AGSEAT-00001', 'AGSEAT-00002', 'AGSEAT-00003']);
		expect(people(w).some((b) => b.element.checked)).toBe(false);
		expect(serves(w).map((b) => [b.element.value, b.element.checked])).toEqual([
			['claude-opus-own', true], ['claude-sonnet-own', true], ['claude-haiku-own', true],
		]);
		expect(field(w, 'Serve as model').exists()).toBe(false);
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

	it('sends the ticked people and models with a token, and neither with an API key', async () => {
		const w = await open();
		await choose(w, 'claude_token');
		await field(w, 'Subscription token').setValue('sk-ant-oat01-xyz');
		await people(w)[0].setValue(true);
		await serves(w)[2].setValue(false);
		await button(w, 'Test & connect').trigger('click');
		await flushPromises();
		const sent = calls.log.find(([m]) => m.endsWith('connect_account'))[1];
		expect(sent).toMatchObject({ provider: 'claude_token', only_for_seat: 'AGSEAT-00001', more_seats: [],
			serve_as_model: 'claude-opus-own', serve_as_models: ['claude-opus-own', 'claude-sonnet-own'] });
		calls.log.length = 0;
		await button(w, 'Add account').trigger('click');
		await flushPromises();
		await field(w, 'Serve as model').setValue('claude-sonnet');
		await field(w, 'API key').setValue('sk-ant-api03-xyz');
		await button(w, 'Test & connect').trigger('click');
		await flushPromises();
		const api = calls.log.find(([m]) => m.endsWith('connect_account'))[1];
		expect(api).toMatchObject({ provider: 'anthropic', serve_as_model: 'claude-sonnet' });
		expect(api.only_for_seat).toBeUndefined();
		expect(api.serve_as_models).toBeUndefined();
	});

	it('a token without a person or without a model is not sent', async () => {
		const errors = [];
		globalThis.__toastErr = (m) => errors.push(m);
		const w = await open();
		await choose(w, 'claude_token');
		await field(w, 'Subscription token').setValue('sk-ant-oat01-xyz');
		await flushPromises();
		await button(w, 'Test & connect').trigger('click');
		await flushPromises();
		expect(errors.join(' ')).toContain('Only for');
		await people(w)[0].setValue(true);
		for (const box of serves(w)) await box.setValue(false);
		await button(w, 'Test & connect').trigger('click');
		await flushPromises();
		expect(errors.join(' ')).toContain('Serves as');
		expect(calls.log.some(([m]) => m.endsWith('connect_account'))).toBe(false);
	});

	it('says under a tick when another account serves that model for other people, and keeps Save off', async () => {
		calls.handler = (method) => (method.endsWith('get_accounts_overview')
			? Promise.resolve({ groups: [{ model: 'claude-sonnet-own', accounts: [{ name: 'AGACCT-00001', account_label: 'Ana Max',
				serve_as_model: 'claude-sonnet-own', serves: ['claude-sonnet-own'], enabled: 1, only_for_seat: 'AGSEAT-00002', more_seats: [] }] }] })
			: handler(method));
		const w = mount(AiProviders, { attachTo: document.body });
		await flushPromises();
		await button(w, 'Add account').trigger('click');
		await flushPromises();
		await choose(w, 'claude_token');
		await field(w, 'Subscription token').setValue('sk-ant-oat01-xyz');
		const box = w.find('[data-testid="serves"]');
		expect(box.text()).not.toContain('serves it for other people');
		await people(w)[0].setValue(true);
		expect(box.text()).toContain('Ana Max serves it for other people. Untick it.');
		expect(button(w, 'Test & connect').attributes('disabled')).toBeDefined();
		await serves(w)[1].setValue(false);
		expect(button(w, 'Test & connect').attributes('disabled')).toBeUndefined();
		await people(w)[0].setValue(false);
		await people(w)[1].setValue(true);
		expect(box.text()).not.toContain('serves it for other people');
	});
});

describe('AiProviders add account: review cases', () => {
	beforeEach(() => { document.body.innerHTML = ''; calls.log.length = 0; globalThis.__toastErr = undefined; });
	const seatCalls = () => calls.log.filter(([m]) => m.endsWith('get_governance_overview')).length;

	it('the models of the token flow never carry over to the API key flow', async () => {
		const w = await open();
		await choose(w, 'claude_token');
		expect(w.vm.f.serves).toEqual(['claude-opus-own', 'claude-sonnet-own', 'claude-haiku-own']);
		await choose(w, 'anthropic');
		expect(field(w, 'Serve as model').element.value).toBe('');
		expect(w.vm.f.serves).toEqual([]);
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

describe('AiProviders add account: Only for', () => {
	beforeEach(() => { document.body.innerHTML = ''; calls.log.length = 0; globalThis.__toastErr = undefined; });
	const block = (w) => w.find('[data-testid="people"]');
	const boxes = (w) => block(w).findAll('input[type="checkbox"]');
	const tokenFlow = async () => { const w = await open(); await choose(w, 'claude_token'); return w; };

	it('is only in the token flow, open, and starts with nobody ticked', async () => {
		const w = await open();
		expect(block(w).exists()).toBe(false);
		await choose(w, 'claude_token');
		expect(block(w).exists()).toBe(true);
		expect(block(w).find('details').attributes('open')).toBeDefined();
		expect(w.find('[data-testid="people-count"]').text()).toBe('Choose people');
	});

	it('lists live people only and narrows with the search', async () => {
		const w = await tokenFlow();
		expect(boxes(w).map((b) => b.element.value)).toEqual(['AGSEAT-00001', 'AGSEAT-00002', 'AGSEAT-00003']);
		await block(w).find('[data-testid="people-search"]').setValue('ben');
		expect(boxes(w).map((b) => b.element.value)).toEqual(['AGSEAT-00003']);
		await block(w).find('[data-testid="people-search"]').setValue('nobody');
		expect(block(w).text()).toContain('No one matches.');
	});

	it('shows the count and sends the first ticked person first, the others after', async () => {
		const w = await tokenFlow();
		await field(w, 'Subscription token').setValue('sk-ant-oat01-xyz');
		for (const i of [0, 1, 2]) await boxes(w)[i].setValue(true);
		expect(w.find('[data-testid="people-count"]').text()).toBe('3 selected');
		await button(w, 'Test & connect').trigger('click');
		await flushPromises();
		const sent = calls.log.find(([m]) => m.endsWith('connect_account'))[1];
		expect(sent).toMatchObject({ provider: 'claude_token', only_for_seat: 'AGSEAT-00001', more_seats: ['AGSEAT-00002', 'AGSEAT-00003'] });
	});

	it('forgets the people on a provider switch and when the dialog closes', async () => {
		const w = await tokenFlow();
		await boxes(w)[0].setValue(true);
		await choose(w, 'anthropic');
		expect(w.vm.people).toEqual([]);
		await choose(w, 'claude_token');
		await boxes(w)[0].setValue(true);
		await button(w, 'Cancel').trigger('click');
		await flushPromises();
		expect(w.vm.people).toEqual([]);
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

	it('gives the field a label and a hint that says the plan is shared', async () => {
		const w = await tokenFlow();
		expect(block(w).find('#people-label').text()).toBe('Only for');
		expect(block(w).find('#people-hint').text()).toContain('Everyone ticked shares the plan');
		expect(block(w).find('[data-testid="people-search"]').attributes('aria-label')).toBe('Search people');
	});
});

describe('AiProviders edit: the people of a pool that shares its model names', () => {
	beforeEach(() => { document.body.innerHTML = ''; calls.log.length = 0; globalThis.__toastErr = undefined; globalThis.__toastOk = undefined; });
	const ALL = ['claude-opus-own', 'claude-sonnet-own', 'claude-haiku-own'];
	const acct = (n, label, people, extra = {}) => ({ name: `AGACCT-0000${n}`, account_label: label, provider: 'claude_token', serve_as_model: ALL[0], serves: ALL,
		enabled: 1, connected: true, only_for_seat: people[0], more_seats: people.slice(1), modified: `2026-12-14 10:00:0${n}.000001`, ...extra });
	const editFirst = async (accounts, reply) => {
		calls.handler = (method) => {
			if (method.endsWith('get_accounts_overview')) return Promise.resolve({ groups: [{ model: ALL[0], accounts }] });
			if (method.endsWith('update_account')) return Promise.resolve(reply || { ok: true });
			return handler(method);
		};
		const w = mount(AiProviders, { attachTo: document.body });
		await flushPromises();
		await button(w, 'Edit').trigger('click');
		await flushPromises();
		return w;
	};
	const boxes = (w, id) => w.find(`[data-testid="${id}"]`).findAll('input[type="checkbox"]');
	const line = (w) => w.find('[data-testid="pool-partners"]');
	const updates = () => calls.log.filter(([m]) => m.endsWith('update_account')).map(([, a]) => a);
	const save = (w) => button(w, 'Save');
	const S = ['AGSEAT-00001', 'AGSEAT-00002'];

	it('shows one line for the partner instead of the red block, keeps Save on, and sends one save', async () => {
		const oks = [];
		globalThis.__toastOk = (m) => oks.push(m);
		const w = await editFirst([acct(7, 'claude_token', S), acct(9, 'claude_token 2', S)], { ok: true, also_changed: ['claude_token 2'] });
		expect(line(w).exists()).toBe(false);
		await boxes(w, 'people')[2].setValue(true);
		expect(line(w).text()).toBe('Saving also changes claude_token 2 the same way.');
		expect(w.find('[data-testid="serves"]').text()).not.toContain('serves it for other people');
		expect(save(w).attributes('disabled')).toBeUndefined();
		await save(w).trigger('click');
		await flushPromises();
		expect(updates()).toEqual([expect.objectContaining({ account: 'AGACCT-00007', only_for_seat: 'AGSEAT-00001', more_seats: ['AGSEAT-00002', 'AGSEAT-00003'] })]);
		expect(oks).toEqual(['Account saved. Also changed claude_token 2.']);
	});

	it('takes the line away when the people are back as they were, and when a person is removed it shows too', async () => {
		const w = await editFirst([acct(7, 'claude_token', S), acct(9, 'claude_token 2', S)]);
		await boxes(w, 'people')[2].setValue(true);
		expect(line(w).exists()).toBe(true);
		await boxes(w, 'people')[2].setValue(false);
		expect(line(w).exists()).toBe(false);
		await boxes(w, 'people')[1].setValue(false);
		expect(line(w).text()).toBe('Saving also changes claude_token 2 the same way.');
		expect(save(w).attributes('disabled')).toBeUndefined();
	});

	it('an account that shares a name for other people still blocks the save, and is not named as a partner', async () => {
		const w = await editFirst([
			acct(7, 'claude_token', S, { serves: [ALL[0], ALL[1]] }),
			acct(9, 'claude_token 2', S, { serves: [ALL[0], ALL[1]] }),
			acct(5, 'Ana Max', ['AGSEAT-00003'], { serves: [ALL[2]] }),
		]);
		await boxes(w, 'people')[2].setValue(true);
		expect(line(w).text()).toBe('Saving also changes claude_token 2 the same way.');
		expect(save(w).attributes('disabled')).toBeUndefined();
		await boxes(w, 'serves')[2].setValue(true);
		expect(w.find('[data-testid="serves"]').text()).toContain('Ana Max serves it for other people. Untick it.');
		expect(line(w).text()).not.toContain('Ana Max');
		expect(save(w).attributes('disabled')).toBeDefined();
	});

	it('an account with other people on the same names is no partner: red block, no line, Save off', async () => {
		const w = await editFirst([acct(7, 'claude_token', S), acct(9, 'claude_token 2', ['AGSEAT-00001'])]);
		await boxes(w, 'people')[2].setValue(true);
		expect(line(w).exists()).toBe(false);
		expect(w.find('[data-testid="serves"]').text()).toContain('claude_token 2 serves it for other people. Untick it.');
		expect(save(w).attributes('disabled')).toBeDefined();
	});

	it('a partner that shares only one of several names counts, and stops counting when that name is unticked', async () => {
		const w = await editFirst([acct(7, 'claude_token', S, { serves: [ALL[0], ALL[1]] }), acct(9, 'claude_token 2', S, { serves: [ALL[1], ALL[2]] })]);
		await boxes(w, 'people')[2].setValue(true);
		expect(line(w).text()).toBe('Saving also changes claude_token 2 the same way.');
		await boxes(w, 'serves')[1].setValue(false);
		expect(line(w).exists()).toBe(false);
		expect(save(w).attributes('disabled')).toBeUndefined();
	});

	it('ticking or unticking a model is sent for this account only', async () => {
		const w = await editFirst([acct(7, 'claude_token', S), acct(9, 'claude_token 2', S)]);
		await boxes(w, 'people')[2].setValue(true);
		await boxes(w, 'serves')[2].setValue(false);
		await save(w).trigger('click');
		await flushPromises();
		expect(updates()).toHaveLength(1);
		expect(updates()[0]).toMatchObject({ account: 'AGACCT-00007', serve_as_models: [ALL[0], ALL[1]] });
	});

	it('a disabled partner with people counts; a pool of three names both', async () => {
		let w = await editFirst([acct(7, 'claude_token', S), acct(9, 'claude_token 2', S, { enabled: 0 })]);
		await boxes(w, 'people')[2].setValue(true);
		expect(line(w).text()).toBe('Saving also changes claude_token 2 the same way.');
		document.body.innerHTML = '';
		w = await editFirst([acct(7, 'claude_token', S), acct(9, 'claude_token 2', S), acct(8, 'claude_token 3', S)]);
		await boxes(w, 'people')[2].setValue(true);
		expect(line(w).text()).toBe('Saving also changes claude_token 2 and claude_token 3 the same way.');
	});

	it('adding an account never shows the line', async () => {
		const w = await open();
		await choose(w, 'claude_token');
		await boxes(w, 'people')[0].setValue(true);
		expect(line(w).exists()).toBe(false);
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

	it('lists every model of a token on one row', async () => {
		calls.handler = (method) => (method.endsWith('get_accounts_overview')
			? Promise.resolve({ groups: [{ model: 'claude-opus-own', accounts: [{ name: 'AGACCT-00001', account_label: 'Claude Max',
				serve_as_model: 'claude-opus-own', serves: ['claude-opus-own', 'claude-sonnet-own'], connected: true, spend_to_date: 4.5 }] }] })
			: handler(method));
		const w = mount(AiProviders, { attachTo: document.body });
		await flushPromises();
		expect(w.find('[data-testid="serves-as"]').findAll('span').map((s) => s.text())).toEqual(['claude-opus-own', 'claude-sonnet-own']);
		expect(w.findAll('table')[0].findAll('tbody tr').length).toBe(1);
		expect(w.text()).toContain('$4.50');
	});
});
