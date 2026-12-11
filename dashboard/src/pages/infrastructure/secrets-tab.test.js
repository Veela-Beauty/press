// @vitest-environment jsdom
// The Secrets tab (prototype secrets-tab-unlock): locked, loading, open, cannot reach. Run from the dashboard folder.
import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SecretsTab from './SecretsTab.vue';

vi.mock('frappe-ui', () => ({
  Button: { props: ['label'], emits: ['click'], template: '<button @click="$emit(\'click\')">{{ label }}</button>' },
}));

const VAULT = 'https://infisical.sanadeoi.mvpstorm.com';
let tab;

const say = async (data = 'accurate-secrets:page', origin = VAULT, source) => {
  const frame = tab.find('iframe').element;
  // jsdom's MessageEvent takes no window as its source, so the three read parts are set on a plain event
  const event = new Event('message');
  const from = source === undefined ? frame.contentWindow : source;
  Object.defineProperties(event, { data: { value: data }, origin: { value: origin }, source: { value: from } });
  window.dispatchEvent(event);
  await tab.vm.$nextTick();
};
const load = () => tab.find('iframe').trigger('load');
const wait = async (ms) => {
  vi.advanceTimersByTime(ms);
  await tab.vm.$nextTick();
};
const press = () => tab.find('button').trigger('click');
const loading = () => tab.find('[role="status"]').exists();
const lost = () => tab.text().includes('Cannot reach the vault');
const open = () => tab.find('iframe').exists() && !loading() && !lost();

beforeEach(() => {
  vi.useFakeTimers();
  const icon = { template: '<i />' }; // the build resolves the lucide tags; here they stand for nothing
  const components = { 'lucide-lock-keyhole': icon, 'lucide-unplug': icon };
  tab = mount(SecretsTab, { props: { url: VAULT }, attachTo: document.body, global: { components } });
});
afterEach(() => {
  tab.unmount();
  vi.useRealTimers();
});

describe('Secrets tab', () => {
  it('is locked at first: one button, and nothing is loaded from the vault', () => {
    expect(tab.find('iframe').exists()).toBe(false);
    expect(tab.findAll('button').map((b) => b.text())).toEqual(['Open Secrets']);
  });

  it('loads the vault on the press, in a frame that may ask for a passkey and is not sandboxed', async () => {
    await press();
    const frame = tab.find('iframe');
    expect(frame.attributes('src')).toBe(VAULT);
    expect(frame.attributes('allow')).toBe('publickey-credentials-get *; publickey-credentials-create *');
    expect(frame.attributes('sandbox')).toBeUndefined();
    expect(loading()).toBe(true);
  });

  it('opens once the page has said it arrived and has loaded, and says so', async () => {
    await press();
    await say();
    expect(loading()).toBe(true);
    await load();
    expect(open()).toBe(true);
    expect(tab.emitted('opened').at(-1)).toEqual([true]);
    expect(tab.findAll('button')).toHaveLength(0);
    await load(); // a later page inside the vault changes nothing
    await wait(200000);
    expect(open()).toBe(true);
  });

  it('opens when the word arrives just after the load', async () => {
    await press();
    await load();
    await wait(1000);
    await say();
    await wait(5000);
    expect(open()).toBe(true);
  });

  it('cannot reach: a page that loads and stays silent ("Forbidden"), then Try again starts over', async () => {
    await press();
    await load();
    await wait(2999);
    expect(lost()).toBe(false);
    await wait(1);
    expect(lost()).toBe(true);
    expect(tab.find('iframe').exists()).toBe(false);
    expect(tab.findAll('button').map((b) => b.text())).toEqual(['Try again']);
    await press();
    expect(loading()).toBe(true);
    await say();
    await load();
    expect(open()).toBe(true);
  });

  it('cannot reach: nothing at all within the limit', async () => {
    await press();
    await wait(149999);
    expect(loading()).toBe(true);
    await wait(1);
    expect(lost()).toBe(true);
  });

  it('shows a page that said it arrived but never finished loading, at the limit', async () => {
    await press();
    await say();
    await wait(150000);
    expect(open()).toBe(true);
  });

  it('believes only the vault: another origin, another window or other words change nothing', async () => {
    await press();
    await say('accurate-secrets:page', 'https://example.com');
    await say('accurate-secrets:page', `${VAULT}.example.com`);
    await say('accurate-secrets:page', VAULT.replace('https:', 'http:'));
    await say('accurate-secrets:page', VAULT, window);
    await say('hello');
    await load();
    await wait(3000);
    expect(lost()).toBe(true);
  });

  it('says where the switch is when the browser has local network blocked for the panel', async () => {
    const query = vi.fn().mockResolvedValue({ state: 'denied' });
    Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query } });
    await press();
    await load();
    await wait(3000);
    await Promise.resolve();
    await tab.vm.$nextTick();
    expect(query).toHaveBeenCalledWith({ name: 'local-network-access' });
    expect(tab.text()).toContain('turn it on, then try again');
    expect(tab.text()).not.toContain('Turn on Tailscale');
    delete navigator.permissions;
  });

  it('leaving the page mid-load drops its counts and its listener', async () => {
    const removed = vi.spyOn(window, 'removeEventListener');
    await press();
    await load(); // the 3 s silence count is running, with the 150 s one
    const before = vi.getTimerCount(); // jsdom keeps one of its own for the frame
    tab.unmount();
    expect(vi.getTimerCount()).toBe(before - 2);
    expect(removed.mock.calls.map((c) => c[0])).toContain('message');
    removed.mockRestore();
  });
});
