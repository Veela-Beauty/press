<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2">

      <!-- Source: Press / Managed (the page title already says Infrastructure; the counts replace the old tiles) -->
      <div class="flex items-center gap-1.5">
      <span class="text-xs text-gray-500">Source</span>
      <div class="flex items-center rounded-md bg-gray-100 p-0.5">
        <button
          v-for="k in kindOptions"
          :key="k.value"
          class="rounded px-2 py-0.5 text-xs transition-colors"
          :class="kindSeg === k.value ? 'bg-white text-gray-800 shadow-sm' : 'text-gray-500 hover:text-gray-700'"
          @click="kindSeg = k.value; page = 1"
        >{{ k.label }}<span class="ml-1 text-gray-400">{{ kindCount(k.value) }}</span></button>
      </div>
      </div>

      <!-- Health -->
      <div class="flex items-center gap-1.5">
      <span class="text-xs text-gray-500">Health</span>
      <div class="flex items-center rounded-md bg-gray-100 p-0.5">
        <button
          v-for="s in statusOptions"
          :key="s.value"
          class="rounded px-2 py-0.5 text-xs transition-colors"
          :class="statusSeg === s.value ? 'bg-white text-gray-800 shadow-sm' : 'text-gray-500 hover:text-gray-700'"
          @click="statusSeg = s.value; page = 1"
        >{{ s.label }}<span v-if="s.value !== 'all'" class="ml-1 text-gray-400">{{ healthCount(s.value) }}</span></button>
      </div>
      </div>

      <!-- Runtime (docker/plain) - only meaningful when managed hosts are in view -->
      <div v-if="kindSeg !== 'press'" class="flex items-center gap-1.5">
      <span class="text-xs text-gray-500">Runtime</span>
      <div class="flex items-center rounded-md bg-gray-100 p-0.5">
        <button
          v-for="t in typeOptions"
          :key="t.value"
          class="rounded px-2 py-0.5 text-xs transition-colors"
          :class="typeSeg === t.value ? 'bg-white text-gray-800 shadow-sm' : 'text-gray-500 hover:text-gray-700'"
          @click="typeSeg = t.value; page = 1"
        >{{ t.label }}<span v-if="t.value !== 'all'" class="ml-1 text-gray-400">{{ runtimeCount(t.value) }}</span></button>
      </div>
      </div>

      <FormControl type="text" placeholder="Search..." v-model="q" class="w-44 text-sm" @input="page = 1" />
      <div class="flex-1" />
      <Button variant="solid" @click="$emit('add')">Add host</Button>
    </div>

    <div v-if="filtered.length === 0" class="py-12 text-center text-sm text-gray-400">
      No servers match your filter.
    </div>

    <!-- List view -->
    <template v-else-if="view === 'list'">
      <div class="overflow-x-auto rounded-lg border border-gray-200">
        <table class="w-full text-sm">
          <thead>
            <tr class="border-b border-gray-200 bg-gray-50">
              <th class="w-12 px-3 py-2"></th>
              <th class="cursor-pointer select-none py-2 pr-3 text-left font-medium text-gray-600 hover:text-gray-900" @click="toggleSort('name')">Name {{ sortCaret('name') }}</th>
              <th class="px-3 py-2 text-left font-medium text-gray-600">Type</th>
              <th class="cursor-pointer select-none px-3 py-2 text-left font-medium text-gray-600 hover:text-gray-900" @click="toggleSort('cpu')">CPU {{ sortCaret('cpu') }}</th>
              <th class="cursor-pointer select-none px-3 py-2 text-left font-medium text-gray-600 hover:text-gray-900" @click="toggleSort('mem')">Mem {{ sortCaret('mem') }}</th>
              <th class="cursor-pointer select-none px-3 py-2 text-left font-medium text-gray-600 hover:text-gray-900" @click="toggleSort('disk')">Disk {{ sortCaret('disk') }}</th>
              <th class="px-3 py-2 text-left font-medium text-gray-600">Status</th>
              <th v-for="c in SEC_COLS" :key="c.id" class="whitespace-nowrap px-3 py-2 text-right font-medium text-gray-600" :title="c.hint">{{ c.label }}</th>
              <th class="whitespace-nowrap px-3 py-2 text-left font-medium text-gray-600" :title="__('Whether the security monitoring hears this server')">{{ __('Security') }}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            <template v-for="node in paged" :key="node.name">
            <tr
              :id="`server-row-${node.name}`"
              class="cursor-pointer hover:bg-gray-50 focus:bg-gray-50 focus:outline-none"
              tabindex="0"
              :aria-expanded="expanded.has(node.name)"
              @click="toggle(node.name)"
              @keydown.enter.prevent="toggle(node.name)"
              @keydown.space.prevent="toggle(node.name)"
            >
              <td class="px-3 py-2.5">
                <span class="flex items-center gap-2">
                  <lucide-chevron-right class="h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform" :class="expanded.has(node.name) ? 'rotate-90' : ''" />
                  <span class="inline-block h-[7px] w-[7px] rounded-full" :class="dotClass(nodeDot(node))" />
                </span>
              </td>
              <td class="py-2.5 pr-3 font-mono font-medium text-gray-900">
                {{ node.name }}
                <Button v-if="onMap(node)" class="ml-2 font-sans" :aria-label="__('Open {0} in the map', [node.name])" @click.stop="$emit('map', node.name)" @keydown.enter.stop @keydown.space.stop>{{ __('Map') }}</Button>
              </td>
              <td class="px-3 py-2.5">
                <span class="rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="isManaged(node) ? 'bg-blue-50 text-blue-700' : 'bg-gray-100 text-gray-600'">
                  {{ isManaged(node) ? 'Managed' : 'Press' }}
                </span>
              </td>
              <td class="px-3 py-2.5"><MeterBar v-if="cpuPct(node) != null" :value="cpuPct(node)" /><span v-else class="text-gray-400" :title="HOST_STATS_NOTE">n/a</span></td>
              <td class="px-3 py-2.5"><MeterBar v-if="memPct(node) != null" :value="memPct(node)" /><span v-else class="text-gray-400" :title="HOST_STATS_NOTE">n/a</span></td>
              <td class="px-3 py-2.5"><MeterBar v-if="diskPct(node) != null" :value="diskPct(node)" /><span v-else class="text-gray-400" :title="HOST_STATS_NOTE">n/a</span></td>
              <td class="px-3 py-2.5">
                <span class="flex items-center gap-1.5">
                  <span class="inline-block h-[7px] w-[7px] shrink-0 rounded-full" :class="dotClass(statusInfo(node).dot)" />
                  <span class="text-xs" :class="textClass(statusInfo(node).dot)">{{ statusInfo(node).text }}</span>
                </span>
              </td>
              <td v-for="c in SEC_COLS" :key="c.id" class="px-3 py-2.5 text-right tabular-nums">
                <span v-if="cellsOf(node)[c.id] == null" class="text-gray-400" :title="SEC_UNKNOWN">{{ __('n/a') }}</span>
                <span v-else-if="c.warn && cellsOf(node)[c.id] > 0" class="rounded-md bg-amber-50 px-1.5 py-px text-xs font-semibold text-amber-700">{{ formatCount(cellsOf(node)[c.id]) }}</span>
                <span v-else :class="cellsOf(node)[c.id] ? 'text-gray-700' : 'text-gray-400'">{{ formatCount(cellsOf(node)[c.id]) }}</span>
              </td>
              <td class="px-3 py-2.5">
                <span class="flex items-center gap-1.5">
                  <span class="inline-block h-[7px] w-[7px] shrink-0 rounded-full" :class="dotClass(cellsOf(node).wazuh.dot)" />
                  <span class="text-xs" :class="textClass(cellsOf(node).wazuh.dot)">{{ cellsOf(node).wazuh.text }}</span>
                </span>
              </td>
            </tr>
            <ServerChildRows
              v-if="expanded.has(node.name)"
              :node="node"
              :extra="SEC_COLS.length + 1"
              @openUnit="(u) => $emit('openUnit', node.name, u)"
              @reload="$emit('reload')"
            />
            </template>
          </tbody>
        </table>
      </div>
      <div v-if="more" class="flex justify-center pt-1"><Button variant="subtle" @click="page++">Load {{ remaining }} more</Button></div>
    </template>

    <!-- Cards view -->
    <template v-else>
      <div class="grid gap-3" style="grid-template-columns: repeat(auto-fill, minmax(330px, 1fr))">
        <div v-for="node in paged" :key="node.name" class="cursor-pointer rounded-lg border border-gray-200 p-4 hover:bg-gray-50" tabindex="0" @click="$emit('open', node.name)" @keyup.enter="$emit('open', node.name)">
          <div class="mb-3 flex items-center gap-2">
            <span class="inline-block h-[7px] w-[7px] shrink-0 rounded-full" :class="dotClass(nodeDot(node))" />
            <span class="flex-1 truncate font-mono text-sm font-medium text-gray-900">{{ node.name }}</span>
            <span class="rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="isManaged(node) ? 'bg-blue-50 text-blue-700' : 'bg-gray-100 text-gray-600'">{{ isManaged(node) ? 'Managed' : 'Press' }}</span>
          </div>
          <div class="flex flex-col gap-1.5">
            <div class="flex items-center justify-between text-xs text-gray-500"><span>CPU</span><MeterBar v-if="cpuPct(node) != null" :value="cpuPct(node)" /><span v-else class="text-gray-400" :title="HOST_STATS_NOTE">n/a</span></div>
            <div class="flex items-center justify-between text-xs text-gray-500"><span>Mem</span><MeterBar v-if="memPct(node) != null" :value="memPct(node)" /><span v-else class="text-gray-400" :title="HOST_STATS_NOTE">n/a</span></div>
            <div class="flex items-center justify-between text-xs text-gray-500"><span>Disk</span><MeterBar v-if="diskPct(node) != null" :value="diskPct(node)" /><span v-else class="text-gray-400" :title="HOST_STATS_NOTE">n/a</span></div>
          </div>
          <div v-if="cellsOf(node).update == null" class="mt-2 text-xs text-gray-500">{{ securityLine(cellsOf(node)) }}</div>
          <div v-else class="mt-2 text-xs text-gray-500">
            <span :class="cellsOf(node).update > 0 ? 'font-semibold text-amber-700' : ''">{{ __('Update now') }} {{ formatCount(cellsOf(node).update) }}</span>
            &middot; <span :class="cellsOf(node).reboot > 0 ? 'font-semibold text-amber-700' : ''">{{ __('Reboot') }} {{ formatCount(cellsOf(node).reboot) }}</span>
            &middot; {{ __('Security') }} {{ cellsOf(node).wazuh.text }}
          </div>
          <div class="mt-3 flex items-center border-t border-gray-100 pt-2">
            <span class="flex flex-1 items-center gap-1.5">
              <span class="inline-block h-[7px] w-[7px] shrink-0 rounded-full" :class="dotClass(statusInfo(node).dot)" />
              <span class="text-xs" :class="textClass(statusInfo(node).dot)">{{ statusInfo(node).text }}</span>
            </span>
            <Button v-if="onMap(node)" :aria-label="__('Open {0} in the map', [node.name])" @click.stop="$emit('map', node.name)" @keyup.enter.stop>{{ __('Map') }}</Button>
          </div>
        </div>
      </div>
      <div v-if="more" class="flex justify-center pt-1"><Button variant="subtle" @click="page++">Load {{ remaining }} more</Button></div>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, reactive, nextTick } from 'vue';
import { Button, FormControl } from 'frappe-ui';
import { nodeDot, loadState, isManaged, issues, cpuPct, memPct, diskPct, securityReady, securityIndex, securityCells, securityLine, formatCount } from './infra-derive';
import { __ } from './i18n';
import MeterBar from './MeterBar.vue';
import ServerChildRows from './ServerChildRows.vue';

const props = defineProps({
  nodes: { type: Array,  default: () => [] },
  view:  { type: String, default: 'list' }, // 'list' | 'cards'
  // the hub's get_server_security answer: null while loading or when it failed
  serverSecurity: { type: Object, default: null },
});
defineEmits(['open', 'add', 'openUnit', 'reload', 'map']);
// The map draws managed Docker hosts only (prototype PRS-SP-33: a Map link on each)
const onMap = (n) => isManaged(n) && n.server_type === 'docker';

const HOST_STATS_NOTE = 'Host stats unavailable: the sidecar could not read the host /proc (re-run it with the host /proc + root mounts).';

// Server security columns (decision D17). warn = amber only where a task is waiting.
const SEC_COLS = [
  { id: 'update', label: __('Update now'), hint: __('Critical and high flaws a plain update fixes'), warn: true },
  { id: 'reboot', label: __('Reboot'), hint: __('Flaws a reboot clears'), warn: true },
];
const SEC_UNKNOWN = __('Not known yet');
const secIndex = computed(() => securityIndex(props.serverSecurity));
const cellsOf = (node) => securityCells(secIndex.value[node.name], securityReady(props.serverSecurity));

const q         = ref('');
const kindSeg   = ref('all');   // 'all' | 'press' | 'managed'
const statusSeg = ref('all');
const typeSeg   = ref('all');   // docker/plain runtime, managed only
const sortKey   = ref('name');
const sortDir   = ref('asc');
const page      = ref(1);
const PER       = 15;

const kindOptions   = [{ label: 'All', value: 'all' }, { label: 'Press', value: 'press' }, { label: 'Managed', value: 'managed' }];
const statusOptions = [{ label: 'All', value: 'all' }, { label: 'Healthy', value: 'healthy' }, { label: 'Issues', value: 'issues' }];
const typeOptions   = [{ label: 'All', value: 'all' }, { label: 'Docker', value: 'docker' }, { label: 'Plain', value: 'plain' }];

// Counts on the filter buttons (they replaced the four summary tiles)
const inKind = (n, k) => k === 'all' || (k === 'managed' ? isManaged(n) : !isManaged(n));
const kindCount = (k) => props.nodes.filter((n) => inKind(n, k)).length;
// Health counts sit inside Source and Runtime, exactly as `filtered` applies them, so a count matches the table
const inRuntime = (n) => kindSeg.value === 'press' || typeSeg.value === 'all' || n.server_type === typeSeg.value;
const healthCount = (h) => props.nodes.filter((n) => inKind(n, kindSeg.value) && inRuntime(n)
  && (h === 'healthy' ? nodeDot(n) === 'up' : nodeDot(n) !== 'up')).length;
const runtimeCount = (t) => props.nodes.filter((n) => isManaged(n) && n.server_type === t).length;

const filtered = computed(() => {
  let rows = props.nodes;
  if (kindSeg.value === 'press')   rows = rows.filter((n) => !isManaged(n));
  else if (kindSeg.value === 'managed') rows = rows.filter(isManaged);

  if (statusSeg.value === 'healthy') rows = rows.filter((n) => nodeDot(n) === 'up');
  else if (statusSeg.value === 'issues') rows = rows.filter((n) => nodeDot(n) !== 'up');

  if (kindSeg.value !== 'press' && typeSeg.value !== 'all') {
    rows = rows.filter((n) => n.server_type === typeSeg.value);
  }

  if (q.value.trim()) {
    const lq = q.value.trim().toLowerCase();
    rows = rows.filter((n) => n.name.toLowerCase().includes(lq));
  }

  return [...rows].sort((a, b) => {
    let av, bv;
    switch (sortKey.value) {
      case 'cpu':  av = cpuPct(a)  ?? -1; bv = cpuPct(b)  ?? -1; break;
      case 'mem':  av = memPct(a)  ?? -1; bv = memPct(b)  ?? -1; break;
      case 'disk': av = diskPct(a) ?? -1; bv = diskPct(b) ?? -1; break;
      default:     av = a.name;           bv = b.name;           break;
    }
    const cmp = av < bv ? -1 : av > bv ? 1 : 0;
    return sortDir.value === 'asc' ? cmp : -cmp;
  });
});

const paged     = computed(() => filtered.value.slice(0, page.value * PER));
const more      = computed(() => paged.value.length < filtered.value.length);
const remaining = computed(() => Math.min(PER, filtered.value.length - paged.value.length));

// Servers open in place (the containers / benches rows), not in a dialog.
const expanded = reactive(new Set());
function toggle(name) {
  if (expanded.has(name)) expanded.delete(name);
  else expanded.add(name);
}
// Open one server from outside (Needs attention "View", a click in Cards view): clear the
// filters so its row is on screen, then scroll to it.
async function expand(name) {
  if (!props.nodes.some((n) => n.name === name)) return;
  q.value = ''; kindSeg.value = 'all'; statusSeg.value = 'all'; typeSeg.value = 'all';
  const idx = filtered.value.findIndex((n) => n.name === name);
  if (idx < 0) return;
  page.value = Math.max(page.value, Math.ceil((idx + 1) / PER));
  expanded.add(name);
  await nextTick();
  document.getElementById(`server-row-${name}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
defineExpose({ expand });

function toggleSort(col) {
  if (sortKey.value === col) sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
  else { sortKey.value = col; sortDir.value = 'asc'; }
}
function sortCaret(col) {
  if (sortKey.value !== col) return '';
  return sortDir.value === 'asc' ? '^' : 'v';
}

const DOT_CLASS  = { up: 'bg-green-500', warn: 'bg-amber-500', down: 'bg-red-500', unk: 'bg-gray-400' };
const TEXT_CLASS = { up: 'text-green-700', warn: 'text-amber-700', down: 'text-red-700', unk: 'text-gray-500' };
function dotClass(dot)  { return DOT_CLASS[dot]  || 'bg-gray-400'; }
function textClass(dot) { return TEXT_CLASS[dot] || 'text-gray-500'; }

function statusInfo(node) {
  if (node.health === 'unknown') return { text: 'unreachable', dot: 'unk' };
  const l = loadState(node);
  if (l?.lvl === 'crit') return { text: `overloaded ${l.which} ${l.val}%`, dot: 'down' };
  if (node.health === 'down') {
    const downCount = isManaged(node)
      ? issues([node]).length
      : (node.benches || []).filter((b) => b.health !== 'up').length;
    return { text: `${downCount} down`, dot: 'down' };
  }
  if (l?.lvl === 'high') return { text: `high load ${l.which} ${l.val}%`, dot: 'warn' };
  return { text: 'healthy', dot: 'up' };
}
</script>
