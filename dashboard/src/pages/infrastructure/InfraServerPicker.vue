<template>
  <!-- One picker for the map's server (prototype PRS-SP-33, approved 30 Nov): search, the servers needing attention
       worst first, then all servers A to Z. Arrows and Enter pick, Esc closes. -->
  <div ref="root" class="relative">
    <!-- frappe-ui's Button wraps its main slot in a truncate span, so the name and count sit in a fixed-width row -->
    <Button ref="trigger" aria-haspopup="listbox" :aria-expanded="open" @click="open ? close() : openList()">
      <template #prefix><span class="h-2 w-2 shrink-0 rounded-full" :class="DOT[current?.tone || 'ok']" /></template>
      <span class="flex w-[236px] items-center gap-2">
        <span class="min-w-0 flex-1 truncate text-left font-medium">{{ current?.name || __('No server') }}</span>
        <span v-if="current" class="shrink-0 text-gray-500">{{ __('{0} stacks', [current.stacks]) }}</span>
      </span>
      <template #suffix><lucide-chevron-down class="h-4 w-4 shrink-0 text-gray-600" /></template>
    </Button>

    <div
      v-if="open"
      class="absolute left-0 top-9 z-20 flex w-[380px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-lg border border-gray-200 bg-white shadow-xl"
      style="max-height: 480px"
      @keydown="onKey"
    >
      <label class="m-2 flex h-7 items-center gap-2 rounded bg-gray-100 px-2">
        <lucide-search class="h-4 w-4 shrink-0 text-gray-500" />
        <input
          ref="search"
          v-model="query"
          type="search"
          class="w-full border-0 bg-transparent p-0 text-base focus:ring-0"
          :aria-label="__('Find a server')"
          :placeholder="__('Find a server')"
        />
      </label>
      <ul class="flex-1 overflow-y-auto pb-1" role="listbox" :aria-label="__('Servers')">
        <template v-for="g in groups" :key="g.label">
          <li class="px-3 pb-0.5 pt-2 text-xs font-semibold text-gray-600" role="presentation">{{ g.label }}</li>
          <li
            v-for="h in g.hosts"
            :key="h.name"
            role="option"
            :aria-selected="h.name === modelValue"
            class="flex h-8 cursor-pointer items-center gap-2 px-3 text-base"
            :class="flat[active]?.name === h.name ? 'bg-gray-100' : 'hover:bg-gray-50'"
            @mouseenter="active = flat.indexOf(h)"
            @click="pick(h)"
          >
            <span class="h-2 w-2 shrink-0 rounded-full" :class="DOT[h.tone]" />
            <span class="min-w-0 flex-1 truncate">{{ h.name }}</span>
            <span class="shrink-0 rounded-md px-1.5 py-px text-xs" :class="CHIP[h.tone]">{{ h.label }}</span>
          </li>
        </template>
        <li v-if="!flat.length" class="px-3 py-3 text-sm text-gray-500" role="presentation">{{ __('No server matches "{0}"', [query.trim()]) }}</li>
      </ul>
      <div v-if="missing" class="border-t border-gray-100 px-3 py-2 text-xs text-gray-500">
        {{ missing === 1 ? __('1 server is not on the map yet.') : __('{0} servers are not on the map yet.', [missing]) }}
        <button type="button" class="text-blue-600 hover:underline" @click="close(); $emit('add')">{{ __('Add one as a managed host') }}</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { Button } from 'frappe-ui';
import { __ } from './i18n';

const props = defineProps({
  hosts: { type: Array, default: () => [] }, // rankHosts(): worst first, then A to Z
  modelValue: { type: String, default: '' },
  missing: { type: Number, default: 0 }, // servers on the page that the map cannot draw yet
});
const emit = defineEmits(['update:modelValue', 'add']);

const DOT = { crit: 'bg-red-600', high: 'bg-red-500', amber: 'bg-amber-500', ok: 'bg-green-600' };
const CHIP = { crit: 'bg-red-100 font-semibold text-red-800', high: 'bg-red-50 font-semibold text-red-700', amber: 'bg-amber-50 font-semibold text-amber-700', ok: 'text-gray-500' };

const open = ref(false);
const query = ref('');
const active = ref(0);
const root = ref(null);
const trigger = ref(null);
const search = ref(null);

const current = computed(() => props.hosts.find((h) => h.name === props.modelValue) || null);
const shown = computed(() => {
  const q = query.value.trim().toLowerCase();
  return q ? props.hosts.filter((h) => h.name.toLowerCase().includes(q)) : props.hosts;
});
const groups = computed(() => [
  { label: __('Needs attention, worst first'), hosts: shown.value.filter((h) => h.attention) },
  { label: __('All servers, A to Z'), hosts: shown.value.filter((h) => !h.attention) },
].filter((g) => g.hosts.length));
const flat = computed(() => groups.value.flatMap((g) => g.hosts));
watch(query, () => { active.value = 0; });

async function openList() {
  open.value = true;
  query.value = '';
  active.value = Math.max(0, flat.value.findIndex((h) => h.name === props.modelValue));
  await nextTick();
  search.value?.focus();
}
function close(refocus = false) {
  open.value = false;
  if (refocus) nextTick(() => trigger.value?.$el?.focus?.());
}
function pick(h) {
  emit('update:modelValue', h.name);
  close(true);
}
function onKey(e) {
  if (e.key === 'Escape') {
    e.stopPropagation();
    close(true);
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const n = flat.value.length;
    if (n) active.value = (active.value + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
  } else if (e.key === 'Enter' && flat.value[active.value]) {
    e.preventDefault();
    pick(flat.value[active.value]);
  }
}
const onOutside = (e) => { if (open.value && !root.value?.contains(e.target)) close(); };
onMounted(() => document.addEventListener('pointerdown', onOutside));
onUnmounted(() => document.removeEventListener('pointerdown', onOutside));
</script>
