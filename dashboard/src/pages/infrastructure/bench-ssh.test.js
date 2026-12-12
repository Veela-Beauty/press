// @vitest-environment jsdom
// Infrastructure > Security > Bench SSH (prototype bench-ssh-access) with a made-up server. Run from the dashboard folder.
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'vue-sonner';
import BenchSshAccess from './BenchSshAccess.vue';
import { addBenchSshAddress, getBenchSshState, removeBenchSshAddress } from './infra-api';

vi.mock('./infra-api', () => ({
  getBenchSshState: vi.fn(),
  addBenchSshAddress: vi.fn(),
  removeBenchSshAddress: vi.fn(),
}));
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn() } }));
vi.mock('frappe-ui', () => ({
  // like the real one, a text button gets its name from its content, never from an aria-label
  Button: { props: ['label', 'loading', 'ariaLabel'], emits: ['click'], template: '<button type="button" @click="$emit(\'click\')"><slot>{{ label }}</slot></button>' },
  Dialog: {
    props: ['modelValue', 'options'],
    template: '<div v-if="modelValue" role="dialog"><h3>{{ options.title }}</h3><slot name="body-content" /><slot name="actions" /></div>',
  },
  FormControl: {
    props: ['modelValue', 'label', 'type', 'options'],
    emits: ['update:modelValue'],
    template: `<label><span>{{ label }}</span>
      <select v-if="type === 'select'" :value="modelValue" @change="$emit('update:modelValue', $event.target.value)">
        <option v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</option>
      </select>
      <input v-else :value="modelValue" @input="$emit('update:modelValue', $event.target.value)" /></label>`,
  },
}));

const NOW = '2026-12-24T10:20:00+01:00';
const ago = (hours) => new Date(new Date(NOW) - hours * 3600000).toISOString();
const ahead = (hours) => new Date(new Date(NOW).getTime() + hours * 3600000).toISOString();
const signin = (hours, person = 'Islam Hassan') => ({ time: ago(hours), person, bench: 'bench-0017-000006-f1', address: '41.233.108.21' });
const state = (changes = {}) => ({
  configured: true,
  now: NOW,
  door: { on: true, blocked_packets: 41906, blocked_since: ago(288), lists_age_days: 2 },
  extras: [
    { address: '94.200.66.18', who: 'Dubai office', added: ago(288), expires: null },
    { address: '88.247.121.66', who: 'Ahmed, hotel', added: ago(144), expires: ahead(26) },
    { address: '185.213.154.30', who: 'Marco, VPN', added: ago(1), expires: ahead(167.9) },
  ],
  signins: [...Array.from({ length: 14 }, (_, i) => signin(i + 1)), signin(200, 'Marco Maher')],
  proxy_signins: { 7: 5, 30: 9 },
  collecting_since: ago(288),
  my_address: '185.213.155.114',
  ...changes,
});
const denied = Object.assign(new Error('press.api.bench_ssh.get_state PermissionError'), { exc_type: 'PermissionError' });
const refusal = (message) => Object.assign(new Error('x'), { messages: [message] });

// a reply the test lets go when it wants
const held = () => {
  const reply = {};
  reply.promise = new Promise((resolve, reject) => Object.assign(reply, { resolve, reject }));
  return reply;
};

let page;
const open = async (answer = state()) => {
  if (answer) getBenchSshState.mockResolvedValue(answer);
  page = mount(BenchSshAccess, { global: { components: { 'lucide-info': { template: '<i />' }, 'lucide-triangle-alert': { template: '<i />' } } } });
  await flushPromises();
  return page;
};
const button = (label, within = page) => within.findAll('button').find((b) => b.text() === label);
const press = async (label, within = page) => {
  await button(label, within).trigger('click');
  await flushPromises();
};
const rows = (section) => page.find(`[data-test="${section}"]`).findAll('tbody tr');
const dialog = () => page.find('[role="dialog"]');
const inputs = () => dialog().findAll('input');
const fill = async (address, who) => {
  await inputs()[0].setValue(address);
  await inputs()[1].setValue(who);
};
const submit = async () => {
  await dialog().find('[data-test="add"]').trigger('click');
  await flushPromises();
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe('reading', () => {
  it('shows a skeleton and no numbers until the first answer', async () => {
    getBenchSshState.mockReturnValue(new Promise(() => {}));
    await open(null);
    expect(page.find('[role="status"]').exists()).toBe(true);
    expect(page.find('[data-test="door"]').exists()).toBe(false);
    expect(rows('extras')).toHaveLength(3);
    expect(rows('signins')).toHaveLength(12);
    expect(page.text()).not.toContain('No extra addresses');
    expect(page.emitted('allowed')).toBeUndefined();
  });

  it('shows the door, the extra addresses newest first with their time left, and 12 sign-ins', async () => {
    await open();
    expect(page.emitted('allowed')).toBeTruthy();
    expect(page.find('[data-test="door"]').text()).toBe('On');
    const status = page.find('[data-test="status"]').text();
    expect(status).toContain('Allows Egypt, Saudi Arabia, our servers and 3 extra addresses');
    expect(status).toContain('41,906');
    expect(status).toContain('packets blocked since 12 Dec');
    expect(status).toContain('Country lists 2 days old');
    const extras = rows('extras').map((r) => r.text());
    expect(extras[0]).toContain('185.213.154.30');
    expect(extras[0]).toContain('7 days');
    expect(extras[1]).toContain('1 day');
    expect(extras[2]).toContain('No expiry');
    expect(rows('signins')).toHaveLength(12);
    expect(page.text()).toContain('5 sign-ins through the SSH proxy are not listed');
    await press('Show all 14');
    expect(rows('signins')).toHaveLength(14);
    await press('Show fewer');
    expect(rows('signins')).toHaveLength(12);
  });

  it('counts 7 or 30 days from the server clock', async () => {
    await open();
    await page.find('[data-test="signins"] select').setValue('30');
    expect(page.text()).toContain('Show all 15');
    expect(page.text()).toContain('9 sign-ins through the SSH proxy');
  });

  it.each([
    ['is refused', denied],
    ['gets a proxy error page', new TypeError('not JSON')],
    ['gets a server error', refusal('Internal Server Error')],
  ])('does not ask for the switch when the first read %s', async (_, error) => {
    getBenchSshState.mockRejectedValue(error);
    await open(null);
    expect(page.emitted('allowed')).toBeUndefined();
    expect(page.text()).not.toContain('Could not read');
  });

  it('shows the switch and Retry when the API answers that press-f1 could not be read', async () => {
    getBenchSshState.mockResolvedValueOnce({ configured: true, error: 'Could not read press-f1.' });
    await open(null);
    expect(page.emitted('allowed')).toBeTruthy();
    expect(page.find('[role="alert"]').text()).toMatch(/Could not read press-f1 at \d\d:\d\d\./);
    expect(page.text()).not.toContain('Showing');
    expect(page.find('[data-test="extras"]').exists()).toBe(false);
    getBenchSshState.mockResolvedValue(state());
    await press('Retry');
    expect(page.text()).not.toContain('Could not read');
    expect(rows('extras')).toHaveLength(3);
  });

  it.each([
    ['the API says press-f1 gave nothing', () => getBenchSshState.mockResolvedValue({ configured: true, error: 'x' })],
    ['there is no answer at all', () => getBenchSshState.mockRejectedValue(new TypeError('a proxy error page'))],
  ])('keeps the last answer on screen and says from when it is, when %s', async (_, fail) => {
    await open();
    fail();
    await page.setProps({ shown: true });
    await flushPromises();
    expect(page.find('[role="alert"]').text()).toMatch(/Could not read press-f1 at \d\d:\d\d\. Showing \d\d:\d\d\./);
    expect(rows('extras')).toHaveLength(3);
  });

  it('says it is not set up, with nothing to press', async () => {
    await open({ configured: false, message: 'Not set up: bench_ssh_gate_host is missing from the site config.' });
    expect(page.text()).toContain('Not set up: bench_ssh_gate_host is missing');
    expect(page.findAll('button').map((b) => b.text())).toEqual(['']); // the info button only
    expect(page.find('[data-test="extras"]').exists()).toBe(false);
  });

  it('warns when the door is off and shows no status line', async () => {
    await open(state({ door: { on: false } }));
    expect(page.find('[data-test="door"]').text()).toBe('Off');
    expect(page.find('[role="alert"]').text()).toBe('The door is off. The bench SSH ports are open to everyone.');
    expect(page.find('[data-test="status"]').exists()).toBe(false);
  });

  it('teaches the empty lists', async () => {
    await open(state({ extras: [], signins: [] }));
    expect(page.text()).toContain('No extra addresses');
    expect(page.text()).toContain('Allows Egypt, Saudi Arabia and our servers');
    expect(page.text()).toContain('No sign-ins yet');
    expect(page.text()).toContain('Collecting since 12 Dec.');
    expect(page.findAll('table')).toHaveLength(0);
  });

  it('does not say "yet" when only the chosen period is empty', async () => {
    await open(state({ signins: [signin(200)] }));
    expect(page.text()).toContain('No sign-ins in the last 7 days');
  });
});

describe('adding', () => {
  it('asks for an address and a reason before sending', async () => {
    await open();
    await press('Add address');
    await submit();
    expect(dialog().find('[data-test="address-error"]').text()).toBe('Enter an address or a range.');
    expect(dialog().find('[data-test="who-error"]').text()).toBe('Say who this is and why.');
    await fill('185.213.154.300', 'Marco');
    await submit();
    expect(dialog().find('[data-test="address-error"]').text()).toContain('Not a valid address.');
    expect(addBenchSshAddress).not.toHaveBeenCalled();
  });

  it('takes the current address, sends it and reads again', async () => {
    await open();
    await press('Add address');
    await dialog().find('[data-test="mine"]').trigger('click');
    expect(inputs()[0].element.value).toBe('185.213.155.114');
    await inputs()[1].setValue('  Me, hotel  ');
    addBenchSshAddress.mockResolvedValue({ address: '185.213.155.114', covered: false });
    await submit();
    expect(addBenchSshAddress).toHaveBeenCalledWith({ address: '185.213.155.114', duration: '7d', who: 'Me, hotel' });
    expect(toast.success).toHaveBeenCalledWith('Added 185.213.155.114 for 7 days.', { duration: 4000 });
    expect(dialog().exists()).toBe(false);
    expect(getBenchSshState).toHaveBeenCalledTimes(2);
  });

  it('offers no current address when the server is not sure of it', async () => {
    await open(state({ my_address: null }));
    await press('Add address');
    expect(dialog().find('[data-test="mine"]').exists()).toBe(false);
  });

  it('says a new address was already allowed, but not on a renewal', async () => {
    await open();
    await press('Add address');
    await fill('41.233.108.40', 'Home');
    await dialog().find('select').setValue('never');
    addBenchSshAddress.mockResolvedValue({ address: '41.233.108.40', covered: true });
    await submit();
    expect(toast.success.mock.calls[0][0]).toBe(
      'Added 41.233.108.40 until you remove it. A country or server already allowed it. This entry now keeps it allowed on its own.',
    );
    await press('Add address');
    await fill('185.213.154.30', 'Marco, VPN');
    addBenchSshAddress.mockResolvedValue({ address: '185.213.154.30', covered: true });
    await submit();
    expect(toast.success.mock.calls[1][0]).toBe('Added 185.213.154.30 for 7 days.');
  });

  it('shows a refusal about the address under it, and any other above the buttons', async () => {
    await open();
    await press('Add address');
    await fill('95.216.141.38', 'Dev box');
    addBenchSshAddress.mockRejectedValue(refusal('This address is already allowed. Nothing to add.'));
    await submit();
    expect(dialog().find('[data-test="address-error"]').text()).toBe('This address is already allowed. Nothing to add.');
    expect(getBenchSshState).toHaveBeenCalledTimes(1);
    addBenchSshAddress.mockRejectedValue(new TypeError('a proxy error page'));
    await submit();
    expect(dialog().find('[data-test="add-error"]').text()).toBe('press-f1 did not confirm the change. Check the list before trying again.');
    expect(getBenchSshState).toHaveBeenCalledTimes(2);
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe('a late reply to an add', () => {
  it.each([
    ['succeeds', (reply) => reply.resolve({ address: '41.33.1.2', covered: false })],
    ['fails', (reply) => reply.reject(refusal('This address is already allowed. Nothing to add.'))],
  ])('leaves a newly opened dialog alone when the earlier one %s', async (outcome, settle) => {
    await open();
    await press('Add address');
    await fill('41.33.1.2', 'First');
    const late = held();
    addBenchSshAddress.mockReturnValueOnce(late.promise);
    await submit();
    await press('Cancel', dialog());
    await press('Add address');
    await fill('41.33.9.9', 'Second');
    settle(late);
    await flushPromises();
    expect(inputs().map((i) => i.element.value)).toEqual(['41.33.9.9', 'Second']);
    expect(dialog().find('[data-test="address-error"]').exists()).toBe(false);
    expect(toast.success.mock.calls.map((c) => c[0])).toEqual(outcome === 'succeeds' ? ['Added 41.33.1.2 for 7 days.'] : []);
    addBenchSshAddress.mockResolvedValue({ address: '41.33.9.9', covered: false });
    await submit();
    expect(addBenchSshAddress).toHaveBeenLastCalledWith({ address: '41.33.9.9', duration: '7d', who: 'Second' });
  });
});

describe('removing', () => {
  const ask = () => button('Remove 185.213.154.30').trigger('click');

  it('asks first, naming the address', async () => {
    await open();
    await ask();
    expect(dialog().text()).toContain('Remove 185.213.154.30?');
    expect(dialog().text()).toContain(
      'It is blocked at once, unless another entry, Egypt, Saudi Arabia or our servers already include it.',
    );
    await press('Cancel', dialog());
    expect(removeBenchSshAddress).not.toHaveBeenCalled();
  });

  it('removes, says so and reads again', async () => {
    await open();
    await ask();
    removeBenchSshAddress.mockResolvedValue({ address: '185.213.154.30' });
    await press('Remove', dialog());
    expect(removeBenchSshAddress).toHaveBeenCalledWith('185.213.154.30');
    expect(toast.success).toHaveBeenCalledWith('Removed 185.213.154.30.');
    expect(dialog().exists()).toBe(false);
    expect(getBenchSshState).toHaveBeenCalledTimes(2);
  });

  it('sends one removal for two presses', async () => {
    await open();
    await ask();
    removeBenchSshAddress.mockReturnValue(new Promise(() => {}));
    await press('Remove', dialog());
    await press('Remove', dialog());
    expect(removeBenchSshAddress).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['succeeds', (reply) => reply.resolve({})],
    ['fails', (reply) => reply.reject(refusal('press-f1 refused: busy'))],
  ])('leaves the next removal alone when an earlier one %s late', async (outcome, settle) => {
    await open();
    await ask();
    const late = held();
    removeBenchSshAddress.mockReturnValueOnce(late.promise);
    await press('Remove', dialog());
    await press('Cancel', dialog());
    await button('Remove 94.200.66.18').trigger('click');
    settle(late);
    await flushPromises();
    expect(dialog().text()).toContain('Remove 94.200.66.18?');
    expect(dialog().find('[data-test="remove-error"]').exists()).toBe(false);
    // the toast names what was really removed, never what is on screen now
    expect(toast.success.mock.calls).toEqual(outcome === 'succeeds' ? [['Removed 185.213.154.30.']] : []);
    removeBenchSshAddress.mockResolvedValue({});
    await press('Remove', dialog());
    expect(removeBenchSshAddress).toHaveBeenLastCalledWith('94.200.66.18');
  });

  it('stays open with the reason when refused', async () => {
    await open();
    await ask();
    removeBenchSshAddress.mockRejectedValue(refusal('press-f1 refused: busy'));
    await press('Remove', dialog());
    expect(dialog().find('[data-test="remove-error"]').text()).toBe('press-f1 refused: busy');
  });
});

describe('text from the server', () => {
  it('is never read as HTML', async () => {
    const bad = '<img src=x onerror=alert(1)>';
    await open(state({ signins: [{ time: ago(1), person: bad, bench: bad, address: bad }] }));
    expect(page.find('img').exists()).toBe(false);
    expect(rows('signins')[0].text()).toContain(bad);
    const source = readFileSync(resolve(process.cwd(), 'src/pages/infrastructure/BenchSshAccess.vue'), 'utf8');
    expect(source).not.toMatch(/v-html|innerHTML/);
  });
});
