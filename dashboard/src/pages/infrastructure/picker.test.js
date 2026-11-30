// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { h, nextTick } from 'vue';

// frappe-ui's Button as the page uses it: prefix, main slot, suffix; its <button> exposed as rootRef
vi.mock('frappe-ui', () => ({
  Button: {
    inheritAttrs: false,
    emits: ['click'],
    setup(_, { slots, attrs, emit, expose }) {
      const { ref } = require('vue');
      const rootRef = ref(null);
      expose({ rootRef });
      // a fragment root, like frappe-ui's (its root is a Tooltip), so $el is not the <button>
      return () => [h('button', { ...attrs, ref: rootRef, onClick: (e) => emit('click', e) },
        [slots.prefix?.(), h('span', slots.default?.()), slots.suffix?.()])];
    },
  },
}));

import InfraServerPicker from './InfraServerPicker.vue';

const hosts = [
  { name: 'press-f1', stacks: 6, tone: 'crit', attention: true, label: 'Critical 2' },
  { name: 'lipton-prod-104', stacks: 1, tone: 'amber', attention: true, label: 'Update 12' },
  { name: 'atlas-idp', stacks: 3, tone: 'ok', attention: false, label: 'nothing open' },
  { name: 'lipton-stg-105', stacks: 3, tone: 'ok', attention: false, label: 'nothing open' },
];
const stubs = { 'lucide-chevron-down': true, 'lucide-search': true };

async function opened(props = {}) {
  const w = mount(InfraServerPicker, { props: { hosts, modelValue: 'atlas-idp', missing: 3, ...props }, global: { stubs }, attachTo: document.body });
  await w.find('button[aria-haspopup]').trigger('click');
  await nextTick();
  return w;
}

describe('server picker (PRS-SP-33)', () => {
  it('shows the open server and a singular stack count', () => {
    const w = mount(InfraServerPicker, { props: { hosts, modelValue: 'lipton-prod-104' }, global: { stubs } });
    expect(w.find('button[aria-haspopup]').text()).toContain('lipton-prod-104');
    expect(w.find('button[aria-haspopup]').text()).toContain('1 stack');
    expect(w.find('button[aria-haspopup]').text()).not.toContain('1 stacks');
  });

  it('lists the servers needing attention first, then the rest, and starts on the open one', async () => {
    const w = await opened();
    expect(w.findAll('[role=option]').map((o) => o.findAll('span')[1].text())).toEqual(['press-f1', 'lipton-prod-104', 'atlas-idp', 'lipton-stg-105']);
    expect(w.find('[data-active]').text()).toContain('atlas-idp');
    expect(document.activeElement?.getAttribute('role')).toBe('combobox');
    w.unmount();
  });

  it('filters as you type and picks the first match with Enter, then gives focus back', async () => {
    const w = await opened();
    const input = w.find('input');
    await input.setValue('lip');
    expect(w.findAll('[role=option]')).toHaveLength(2);
    await input.trigger('keydown', { key: 'ArrowDown' });
    await input.trigger('keydown', { key: 'Enter' });
    expect(w.emitted('update:modelValue')[0]).toEqual(['lipton-stg-105']);
    expect(w.find('[role=listbox]').exists()).toBe(false);
    await nextTick();
    expect(document.activeElement?.getAttribute('aria-haspopup')).toBe('listbox');
    w.unmount();
  });

  it('closes with Esc without picking', async () => {
    const w = await opened();
    await w.find('input').trigger('keydown', { key: 'Escape' });
    expect(w.find('[role=listbox]').exists()).toBe(false);
    expect(w.emitted('update:modelValue')).toBeUndefined();
    w.unmount();
  });

  it('Enter on the add link adds, it does not pick a server', async () => {
    const w = await opened();
    const add = w.findAll('button').find((b) => b.text().includes('Add one as a managed host'));
    await add.trigger('keydown', { key: 'Enter' });
    expect(w.emitted('update:modelValue')).toBeUndefined();
    await add.trigger('click');
    expect(w.emitted('add')).toHaveLength(1);
    w.unmount();
  });
});
