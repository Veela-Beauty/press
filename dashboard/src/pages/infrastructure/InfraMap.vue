<template>
  <!-- Infrastructure Map (prototype docs/prototypes/infra-map, approved 28 Nov): one managed Docker host's stacks,
       what each runs and which networks they share. Read only; the containers' controls stay in the List view. -->
  <div class="relative flex flex-col overflow-hidden rounded-lg border border-gray-200" style="height: calc(100vh - 190px); min-height: 480px">
    <div class="flex flex-wrap items-center gap-2 border-b border-gray-200 px-3 py-2">
      <!-- one picker for 2 or 30 servers (prototype PRS-SP-33); the rest is the portal's own Button (size sm) -->
      <InfraServerPicker :hosts="ranked" :model-value="host?.name || ''" :missing="missing" @update:model-value="show" @add="emit('add')" />
      <div class="mx-1 h-5 w-px bg-gray-200" />
      <Button :aria-label="__('Zoom out')" @click="zoomBy(1 / 1.2)"><template #icon><lucide-minus class="h-4 w-4" /></template></Button>
      <span class="w-10 text-center text-base tabular-nums text-gray-600">{{ Math.round(zoom * 100) }}%</span>
      <Button :aria-label="__('Zoom in')" @click="zoomBy(1.2)"><template #icon><lucide-plus class="h-4 w-4" /></template></Button>
      <Button @click="fit()">{{ __('Fit') }}</Button>
      <div class="mx-1 h-5 w-px bg-gray-200" />
      <Button @click="setAll(true)">{{ __('Expand all') }}</Button>
      <Button @click="setAll(false)">{{ __('Collapse all') }}</Button>
      <Button @click="resetLayout">{{ __('Reset layout') }}</Button>
      <label class="ml-1 flex h-7 w-72 items-center gap-2 rounded bg-gray-100 px-2 text-base">
        <lucide-search class="h-4 w-4 shrink-0 text-gray-500" />
        <input v-model="query" type="search" class="w-full border-0 bg-transparent p-0 text-base focus:ring-0" :aria-label="__('Find a container, image or address')" :placeholder="__('Find a container, image or address')" />
      </label>
      <span v-if="q" class="text-xs text-gray-500">{{ found }}</span>
      <div class="ml-auto flex items-center gap-3 text-xs text-gray-500">
        <span class="flex items-center gap-1"><span class="h-2 w-2 rounded-full bg-green-600" />{{ __('all running') }}</span>
        <span class="flex items-center gap-1"><span class="h-2 w-2 rounded-full bg-amber-600" />{{ __('some stopped') }}</span>
        <span class="flex items-center gap-1"><span class="h-2 w-2 rounded-full bg-gray-400" />{{ __('stopped') }}</span>
        <span class="flex items-center gap-1"><span class="w-4 border-t border-dashed border-gray-400" />{{ __('shared network') }}</span>
        <span>{{ __('Drag a box to move it, Ctrl + scroll to zoom') }}</span>
      </div>
    </div>

    <div
      ref="wrap"
      class="relative flex-1 touch-none overflow-hidden bg-gray-50"
      :class="drag?.pan ? 'cursor-grabbing' : 'cursor-grab'"
      @wheel="onWheel"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
    >
      <div v-if="!hosts.length" class="p-6 text-sm text-gray-600">{{ __('No managed Docker server yet. Add one with Add host in the List view.') }}</div>
      <div v-else-if="!host" class="flex gap-4 p-6" :aria-label="__('Loading')">
        <div v-for="i in 3" :key="i" class="h-24 w-64 animate-pulse rounded-md bg-gray-200" />
      </div>
      <div v-else-if="!stacks.length" class="p-6 text-sm text-gray-600">
        {{ managedHealth(host) === 'unknown' ? __('{0} could not be read: {1}', [host.name, host.last_error || __('no answer')]) : __('No containers on {0}', [host.name]) }}
      </div>
      <div v-else-if="q && !found" class="p-6 text-sm text-gray-600">{{ __('Nothing on {0} matches "{1}"', [host.name, query.trim()]) }}</div>

      <div class="absolute left-0 top-0 origin-top-left" :style="{ transform: `translate(${tx}px, ${ty}px) scale(${zoom})` }">
        <svg class="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1" aria-hidden="true">
          <path
            v-for="e in lines"
            :key="e.key"
            :d="e.d"
            fill="none"
            stroke-dasharray="4 3"
            :class="hotLine(e) ? 'stroke-blue-600' : 'stroke-gray-300'"
            :stroke-width="hotLine(e) ? 2 : 1"
            :opacity="dimmed(e.stack) ? 0.35 : 1"
          />
        </svg>
        <button
          v-for="(xy, n) in lay.nodes"
          :key="n"
          type="button"
          class="absolute rounded-md border px-3 text-left"
          :class="net === n || (sel && nets[n].includes(sel)) ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-white hover:border-gray-400'"
          :style="{ left: `${xy[0]}px`, top: `${xy[1]}px`, width: `${NODE_W}px`, height: `${NODE_H}px` }"
          :title="n"
          @click="net = net === n ? null : n"
        >
          <span class="flex items-center gap-1.5 text-xs font-semibold text-gray-900"><lucide-share-2 class="h-3 w-3" />{{ netLabel(n) }}</span>
          <span class="block text-[11px] text-gray-500">{{ __('joins {0} stacks', [nets[n].length]) }}</span>
        </button>
        <div
          v-for="b in boxes"
          :key="b.s.name"
          data-box
          class="absolute rounded-md border bg-white shadow-sm"
          :class="[sel === b.s.name ? 'border-gray-900 ring-1 ring-gray-900' : b.hit ? 'border-blue-500 ring-1 ring-blue-500' : 'border-gray-200', b.dim ? 'opacity-40' : '', b.s.loose ? 'border-dashed' : '']"
          :style="{ left: `${b.x}px`, top: `${b.y}px`, width: `${BOX_W}px` }"
        >
          <div
            class="flex cursor-move items-center gap-2 rounded-t-md border-b border-gray-200 bg-blue-50/60 px-3"
            :style="{ height: `${BOX.head}px` }"
            @pointerdown.stop="startDrag($event, b)"
          >
            <span class="h-2 w-2 shrink-0 rounded-full" :class="DOT[b.state]" :title="__('{0} of {1} running', [b.running, b.s.containers.length])" />
            <button type="button" :data-name="b.s.name" class="truncate text-sm font-semibold text-gray-900 hover:underline" @click="sel = b.s.name">{{ b.s.name }}</button>
            <span class="flex-1" />
            <span class="rounded border border-gray-300 px-1.5 text-xs text-gray-600" :title="__('containers')">{{ b.s.containers.length }}</span>
            <button
              type="button"
              class="flex h-6 w-6 items-center justify-center rounded border border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
              :aria-expanded="b.open"
              :aria-label="b.open ? __('Hide the containers of {0}', [b.s.name]) : __('Show the containers of {0}', [b.s.name])"
              @click="toggle(b.s.name)"
            >
              <lucide-minus v-if="b.open" class="h-3 w-3" /><lucide-plus v-else class="h-3 w-3" />
            </button>
          </div>
          <div class="flex items-center gap-2 px-3 text-xs text-gray-600" :style="{ height: `${BOX.line}px` }">
            <lucide-box class="h-3 w-3 shrink-0" />
            {{ __('{0} of {1} running', [b.running, b.s.containers.length]) }}<template v-if="b.webs">{{ ` · ${b.webs === 1 ? __('1 web address') : __('{0} web addresses', [b.webs])}` }}</template>
          </div>
          <div v-if="b.place" class="flex items-center gap-2 px-3 text-xs text-gray-600" :style="{ height: `${BOX.place}px` }">
            <lucide-folder class="h-3 w-3 shrink-0" /><span class="truncate" :class="b.s.loose ? '' : 'font-mono'" :title="b.place">{{ b.place }}</span>
          </div>
          <div :style="{ height: `${BOX.pad}px` }" />
          <ul v-if="b.open" class="border-t border-gray-100" :style="{ paddingTop: `${BOX.pad}px` }">
            <li v-for="c in b.s.containers" :key="c.id" class="px-3 text-xs" :class="rowHit(c, q) || c.name === focusUnit ? 'bg-blue-50' : ''" :title="[c.image, ...c.published, ...c.web].join('  ')">
              <div class="flex items-center gap-2" :style="{ height: `${BOX.row}px` }">
                <span class="h-1.5 w-1.5 shrink-0 rounded-full" :class="c.running ? 'bg-green-600' : 'bg-gray-400'" />
                <span class="truncate text-gray-900">{{ c.name }}</span>
                <span class="ml-auto max-w-[110px] shrink-0 truncate font-mono text-gray-400">{{ shortImage(c.image) }}</span>
              </div>
              <div v-if="c.needs.length" class="truncate pl-3.5 text-[11px] text-gray-500" :style="{ height: `${BOX.needs}px` }">
                {{ __('needs {0}', [c.needs.join(', ')]) }}
              </div>
            </li>
          </ul>
        </div>
      </div>
    </div>

    <InfraMapDetails v-if="selStack" :stack="selStack" :server="host.name" :nets="nets" @close="closeDetails" />
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { Button } from 'frappe-ui';
import { __ } from './i18n';
import {
  BOX, BOX_W, NODE_W, NODE_H, mapHosts, stacksOf, sharedNetworks, stackState, runningCount, webs, shortImage, netLabel,
  placeLine, rowHit, matches, boxHeight, layout, edges, rankHosts,
} from './infra-map';
import { managedHealth } from './infra-derive';
import InfraMapDetails from './InfraMapDetails.vue';
import InfraServerPicker from './InfraServerPicker.vue';

const props = defineProps({
  nodes: { type: Array, default: () => [] },
  serverSecurity: { type: Object, default: null }, // the hub's answer, to put the servers needing attention first
  securityLoading: { type: Boolean, default: false },
  initialServer: { type: String, default: '' }, // from the address (?server=)
  missing: { type: Number, default: 0 }, // servers on the page the map cannot draw yet
});
const emit = defineEmits(['server', 'add']);

const DOT = { ok: 'bg-green-600', part: 'bg-amber-600', off: 'bg-gray-400' };
const STORE = 'infra-map-';

const hosts = computed(() => mapHosts(props.nodes));
const ranked = computed(() => rankHosts(props.nodes, props.serverSecurity));
const server = ref(props.initialServer || '');
// No server chosen yet: the one needing attention most. It is fixed once the security answer is in, so a poll never
// moves the map to another server under the reader.
const byName = (name) => hosts.value.find((h) => h.name === name) || null;
const host = computed(() => byName(server.value) || (props.securityLoading ? null : byName(ranked.value[0]?.name)));
watch([() => ranked.value[0]?.name, () => props.securityLoading], ([first, loading]) => {
  if (!byName(server.value) && first && !loading) server.value = first;
}, { immediate: true });
const stacks = computed(() => stacksOf(host.value));
const nets = computed(() => sharedNetworks(stacks.value));

// Per server: which boxes are open (this visit) and where a box was dragged (kept in this browser)
const opened = reactive({});
const moved = reactive({});
const NONE = new Set();
// Positions saved earlier in this browser; anything that is not [x, y] numbers is ignored
function savedPositions(name) {
  const out = Object.create(null);
  try {
    for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(STORE + name) || '{}') || {})) {
      if (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)) out[k] = v;
    }
  } catch {
    // unreadable storage: start from the automatic layout
  }
  return out;
}
function store(name, value) {
  try {
    if (value) localStorage.setItem(STORE + name, JSON.stringify(value));
    else localStorage.removeItem(STORE + name);
  } catch {
    // storage full or blocked: positions stay for this visit only
  }
}
watch(() => host.value?.name, (name) => {
  if (!name) return;
  if (!opened[name]) opened[name] = new Set();
  if (!moved[name]) moved[name] = savedPositions(name);
}, { immediate: true });
const openSet = () => opened[host.value?.name] || NONE;
const positions = () => moved[host.value?.name] || {};

const query = ref('');
const q = computed(() => query.value.trim().toLowerCase());
const sel = ref(null);
const net = ref(null);
// A stopped container picked in Needs attention: its stack opens and lights up, the others fade (Esc clears)
const focus = ref(null);
const focusUnit = ref(null);

const isOpen = (s) => openSet().has(s.name) || (!!q.value && matches(s, q.value)) || focus.value === s.name;
const lay = computed(() => layout(stacks.value, nets.value, isOpen));
const posOf = (name) => positions()[name] || lay.value.auto[name];
const lines = computed(() => edges(nets.value, lay.value.nodes, posOf));
const dimmed = (name) => (!!q.value && !matches(stacks.value.find((s) => s.name === name), q.value))
  || (!!focus.value && focus.value !== name);
const hotLine = (e) => net.value === e.net || sel.value === e.stack;
const boxes = computed(() => stacks.value.map((s) => {
  const [x, y] = posOf(s.name);
  return {
    s, x, y, open: isOpen(s), state: stackState(s), running: runningCount(s), webs: webs(s).length, place: placeLine(s),
    hit: (!!q.value && matches(s, q.value)) || focus.value === s.name, dim: dimmed(s.name),
  };
}));
const found = computed(() => {
  const n = stacks.value.filter((s) => matches(s, q.value)).length;
  return n ? __('{0} of {1} stacks', [n, stacks.value.length]) : '';
});
const selStack = computed(() => stacks.value.find((s) => s.name === sel.value) || null);

// --- Zoom, pan, fit ---
const wrap = ref(null);
const zoom = ref(0.8);
const tx = ref(24);
const ty = ref(24);
function zoomAt(f, cx, cy) {
  const z = Math.max(0.25, Math.min(2, zoom.value * f));
  tx.value = cx - (cx - tx.value) * (z / zoom.value);
  ty.value = cy - (cy - ty.value) * (z / zoom.value);
  zoom.value = z;
}
const zoomBy = (f) => zoomAt(f, (wrap.value?.clientWidth || 0) / 2, (wrap.value?.clientHeight || 0) / 2);
// Ctrl (or Cmd) + scroll zooms, and so does a trackpad pinch; a plain scroll keeps scrolling the page
function onWheel(e) {
  if (!e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  const r = wrap.value.getBoundingClientRect();
  zoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left, e.clientY - r.top);
}
// Fit everything, or only the named stacks' boxes
function fit(names) {
  const only = Array.isArray(names) ? new Set(names) : null;
  const rects = [
    ...boxes.value.filter((b) => !only || only.has(b.s.name)).map((b) => [b.x, b.y, b.x + BOX_W, b.y + boxHeight(b.s, b.open)]),
    ...(only ? [] : Object.values(lay.value.nodes).map(([x, y]) => [x, y, x + NODE_W, y + NODE_H])),
  ];
  if (!rects.length || !wrap.value?.clientWidth || !wrap.value.clientHeight) return;
  const x0 = Math.min(...rects.map((r) => r[0]));
  const y0 = Math.min(...rects.map((r) => r[1]));
  const x1 = Math.max(...rects.map((r) => r[2]));
  const y1 = Math.max(...rects.map((r) => r[3]));
  const vw = wrap.value.clientWidth;
  const vh = wrap.value.clientHeight;
  zoom.value = Math.max(0.25, Math.min(1.1, (vw - 48) / (x1 - x0), (vh - 48) / (y1 - y0)));
  tx.value = (vw - (x1 - x0) * zoom.value) / 2 - x0 * zoom.value;
  ty.value = 24 - y0 * zoom.value;
}

// --- Drag a box by its head; drag the background to pan ---
const drag = ref(null);
function startDrag(e, b) {
  if (e.target.closest('button') || e.button !== 0) return;
  drag.value = { name: b.s.name, x: e.clientX, y: e.clientY, l: b.x, t: b.y };
  wrap.value.setPointerCapture(e.pointerId);
}
function onDown(e) {
  if (e.target.closest('button, input, [data-box]') || e.button !== 0) return;
  drag.value = { pan: true, x: e.clientX, y: e.clientY, tx: tx.value, ty: ty.value };
  wrap.value.setPointerCapture(e.pointerId);
}
function onMove(e) {
  const d = drag.value;
  if (!d) return;
  if (d.pan) {
    tx.value = d.tx + e.clientX - d.x;
    ty.value = d.ty + e.clientY - d.y;
    return;
  }
  positions()[d.name] = [d.l + (e.clientX - d.x) / zoom.value, d.t + (e.clientY - d.y) / zoom.value];
  d.moved = true;
}
function onUp() {
  const d = drag.value;
  drag.value = null;
  if (d?.moved) store(host.value.name, positions());
}

// --- Tools ---
function toggle(name) {
  const o = openSet();
  if (o.has(name)) o.delete(name);
  else o.add(name);
}
async function setAll(open) {
  const o = openSet();
  o.clear();
  if (open) stacks.value.forEach((s) => o.add(s.name));
  await nextTick();
  fit();
}
async function resetLayout() {
  if (!host.value) return;
  moved[host.value.name] = Object.create(null);
  store(host.value.name, null);
  await nextTick();
  fit();
}
// Closing the details puts the focus back on the stack's name in the map
async function closeDetails() {
  const name = sel.value;
  sel.value = null;
  await nextTick();
  wrap.value?.querySelector(`[data-name="${CSS.escape(name || '')}"]`)?.focus();
}
function clearFocus() {
  focus.value = null;
  focusUnit.value = null;
}
const onKey = (e) => {
  if (e.key !== 'Escape') return;
  if (sel.value) closeDetails();
  else if (focus.value) clearFocus();
};

// Open one server (a chip, or Needs attention beside the map); with a container, light up its stack. The same
// container again turns the light off.
async function show(name, unit) {
  if (!hosts.value.some((h) => h.name === name)) return false;
  const again = !!unit && server.value === name && focusUnit.value === unit;
  server.value = name;
  sel.value = null;
  net.value = null;
  const stack = unit && !again ? stacks.value.find((s) => s.containers.some((c) => c.name === unit)) : null;
  focus.value = stack ? stack.name : null;
  focusUnit.value = stack ? unit : null;
  await nextTick();
  fit(stack ? [stack.name] : undefined);
  return true;
}
defineExpose({ show, hasHost: (name) => hosts.value.some((h) => h.name === name) });

watch(() => host.value?.name, (name) => { if (name) emit('server', name); }, { immediate: true });

// Fit once the first server has data (the tree loads after the page)
watch(() => host.value?.name && stacks.value.length > 0, async (ready, was) => {
  if (ready && !was) { await nextTick(); fit(); }
}, { immediate: true });
onMounted(() => document.addEventListener('keydown', onKey));
onUnmounted(() => document.removeEventListener('keydown', onKey));
</script>
