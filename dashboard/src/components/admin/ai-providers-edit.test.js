// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { h } from 'vue';
import { escapeHtml } from './policies-derive';

const calls = (globalThis.__editCalls = { log: [], handler: null });

vi.mock('frappe-ui', () => ({
	call: (method, args) => { globalThis.__editCalls.log.push([method, args]); return globalThis.__editCalls.handler(method, args); },
	Dialog: { props: ['modelValue', 'options'], render() { return this.modelValue ? h('div', { 'data-title': this.options?.title }, [this.$slots['body-content']?.(), this.$slots.actions?.()]) : null; } },
	Button: { props: ['disabled'], emits: ['click'], render() { return h('button', { disabled: this.disabled, onClick: (e) => this.$emit('click', e) }, this.$slots.default?.()); } },
	FormControl: {
		props: ['label', 'modelValue', 'type', 'options', 'disabled', 'placeholder'],
		emits: ['update:modelValue'],
		render() {
			const tag = this.type === 'select' ? 'select' : 'input';
			const set = (e) => this.$emit('update:modelValue', e.target.value);
			return h('div', [
				h('label', this.label),
				h(tag, { 'data-label': this.label, value: this.modelValue, disabled: this.disabled, placeholder: this.placeholder, onInput: set, onChange: set },
					(this.options || []).map((o) => h('option', { value: o.value }, o.label))),
			]);
		},
	},
}));
vi.mock('vue-sonner', () => ({ toast: { error: (m) => globalThis.__editToast.push(['error', m]), success: (m) => globalThis.__editToast.push(['success', m]) } }));
vi.mock('../../utils/components', () => ({ confirmDialog: (opts) => { globalThis.__editConfirm = opts; } }));

import AiProviders from './AiProviders.vue';

const catalog = [
	{ provider_key: 'anthropic', label: 'Anthropic API key', auth_class: 'api_key', model_names: ['claude-sonnet'], how_to: [] },
	{ provider_key: 'claude_token', label: 'Claude subscription token', auth_class: 'api_key',
		model_names: ['claude-opus-own', 'claude-sonnet-own'], how_to: [] },
];
const seats = [
	{ name: 'AGSEAT-00001', user: 'owner@example.com', subscription: 'basher.example', status: 'active' },
	{ name: 'AGSEAT-00002', user: 'ana@example.com', subscription: 'basher.example', status: 'active' },
	{ name: 'AGSEAT-00003', user: 'ben@example.com', subscription: 'basher.example', status: 'active' },
];
const overview = { groups: [
	{ model: 'claude-sonnet-own', accounts: [{ name: 'AGACCT-00007', account_label: 'Team Max', provider: 'claude_token',
		serve_as_model: 'claude-sonnet-own', serves: ['claude-sonnet-own', 'claude-opus-own'], connected: true, weight: 1, monthly_budget: null,
		only_for_seat: 'AGSEAT-00001', more_seats: ['AGSEAT-00002'], only_for: 'owner@example.com (basher.example)',
		modified: '2026-12-03 10:00:05.000001' }] },
	{ model: 'claude-sonnet', accounts: [{ name: 'AGACCT-00003', account_label: 'Pay <b>per</b> token', provider: 'anthropic',
		serve_as_model: 'claude-sonnet', connected: true, weight: 2, monthly_budget: 50, only_for_seat: null, more_seats: [] }] },
] };
const handler = (method) => {
	if (method.endsWith('get_provider_catalog')) return Promise.resolve(catalog);
	if (method.endsWith('get_governance_overview')) return Promise.resolve({ seats });
	if (method.endsWith('get_accounts_overview')) return Promise.resolve(overview);
	if (method.endsWith('list_accounts')) return Promise.resolve([]);
	return Promise.resolve({ ok: true });
};
const field = (w, label) => w.find(`[data-label="${label}"]`);
const buttons = (w, text) => w.findAll('button').filter((b) => b.text() === text);
const button = (w, text) => buttons(w, text)[0];
const sent = (suffix) => calls.log.filter(([m]) => m.endsWith(suffix)).map(([, a]) => a);
const mountPage = async () => {
	calls.handler = handler;
	const w = mount(AiProviders, { attachTo: document.body });
	await flushPromises();
	return w;
};
const editRow = async (w, i) => { await buttons(w, 'Edit')[i].trigger('click'); await flushPromises(); };

describe('escapeHtml', () => {
	it('escapes the five HTML characters and copes with empty values', () => {
		expect(escapeHtml(`<b a="1">'&'</b>`)).toBe('&lt;b a=&quot;1&quot;&gt;&#39;&amp;&#39;&lt;/b&gt;');
		expect(escapeHtml(undefined)).toBe('');
	});
});

describe('AiProviders: Edit and Delete on a pool account', () => {
	beforeEach(() => {
		document.body.innerHTML = '';
		calls.log.length = 0;
		globalThis.__editToast = [];
		globalThis.__editConfirm = null;
	});

	it('every account row has Edit and Delete', async () => {
		const w = await mountPage();
		expect(buttons(w, 'Edit')).toHaveLength(2);
		expect(buttons(w, 'Delete')).toHaveLength(2);
	});

	it('Edit opens the token account filled in, provider locked, and Save keeps the key when the box is empty', async () => {
		const w = await mountPage();
		await editRow(w, 0);
		expect(w.find('[data-title]').attributes('data-title')).toBe('Edit account');
		expect(field(w, 'Provider').element.disabled).toBe(true);
		expect(field(w, 'Account label').element.value).toBe('Team Max');
		expect(field(w, 'Subscription token').attributes('placeholder')).toBe('leave empty to keep the current one');
		const ticked = (id) => w.find(`[data-testid="${id}"]`).findAll('input[type="checkbox"]').filter((b) => b.element.checked).map((b) => b.element.value);
		expect(ticked('people')).toEqual(['AGSEAT-00001', 'AGSEAT-00002']);
		expect(ticked('serves')).toEqual(['claude-opus-own', 'claude-sonnet-own']);
		await button(w, 'Save').trigger('click');
		await flushPromises();
		expect(sent('connect_account')).toEqual([]);
		expect(sent('update_account')).toEqual([{
			account: 'AGACCT-00007', modified: '2026-12-03 10:00:05.000001', token: '', account_label: 'Team Max', serve_as_model: 'claude-sonnet-own',
			weight: 1, monthly_budget: null, serve_as_models: ['claude-sonnet-own', 'claude-opus-own'], only_for_seat: 'AGSEAT-00001', more_seats: ['AGSEAT-00002'],
		}]);
		expect(globalThis.__editToast).toContainEqual(['success', 'Account saved']);
		expect(w.find('[data-title]').exists()).toBe(false);
	});

	it('Edit of an API key account sends the new weight and no people', async () => {
		const w = await mountPage();
		await editRow(w, 1);
		await field(w, 'Weight').setValue('3');
		await button(w, 'Save').trigger('click');
		await flushPromises();
		const [args] = sent('update_account');
		expect(args).toMatchObject({ account: 'AGACCT-00003', weight: '3', monthly_budget: 50, serve_as_model: 'claude-sonnet' });
		expect(args).not.toHaveProperty('only_for_seat');
	});

	it('Add account after an edit is a fresh add again', async () => {
		const w = await mountPage();
		await editRow(w, 0);
		await button(w, 'Cancel').trigger('click');
		await flushPromises();
		await button(w, 'Add account').trigger('click');
		await flushPromises();
		expect(w.find('[data-title]').attributes('data-title')).toBe('Add account');
		expect(field(w, 'Provider').element.disabled).toBe(false);
		expect(button(w, 'Test & connect')).toBeDefined();
	});

	it('Delete asks first with the label escaped, then deletes and reloads', async () => {
		const w = await mountPage();
		await buttons(w, 'Delete')[1].trigger('click');
		expect(sent('delete_account')).toEqual([]);
		expect(globalThis.__editConfirm.message).toContain('Pay &lt;b&gt;per&lt;/b&gt; token');
		const hide = vi.fn();
		await globalThis.__editConfirm.onSuccess({ hide });
		await flushPromises();
		expect(sent('delete_account')).toEqual([{ account: 'AGACCT-00003' }]);
		expect(hide).toHaveBeenCalled();
		expect(sent('get_accounts_overview')).toHaveLength(2);
	});

	it('a refused delete keeps the dialog open and shows why', async () => {
		const w = await mountPage();
		calls.handler = (m, a) => (m.endsWith('delete_account') ? Promise.reject({ messages: ['Not permitted'] }) : handler(m, a));
		await buttons(w, 'Delete')[0].trigger('click');
		const hide = vi.fn();
		await globalThis.__editConfirm.onSuccess({ hide });
		await flushPromises();
		expect(hide).not.toHaveBeenCalled();
		expect(globalThis.__editToast).toContainEqual(['error', 'Not permitted']);
	});
});
