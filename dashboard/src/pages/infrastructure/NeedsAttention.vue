<template>
  <div class="rounded-lg border border-gray-200 p-4">
    <!-- Header -->
    <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span
        class="inline-block h-[7px] w-[7px] shrink-0 rounded-full"
        :class="state === 'issues' ? 'bg-red-500' : state === 'unsure' ? 'bg-amber-500' : 'bg-green-500'"
      />
      <h2 class="text-sm font-semibold text-gray-900">
        {{ heading }}
      </h2>
      <span class="text-xs text-gray-500">{{ summary }}</span>
    </div>
    <!-- No check in the last 3 hours (or it skipped something): say so, never imply clean -->
    <div v-if="!server && (!checkedAt || skipped.length)" class="mt-2 text-xs text-gray-500">
      {{ !checkedAt
        ? 'The security check has not run in the last 3 hours, so open ports and logins are not known.'
        : `Not checked this hour: ${skipped.join(', ')}.` }}
    </div>

    <!-- Server security not fully known (hub not read, Wazuh not read lately): say so, never imply clean -->
    <div v-if="serverNote" class="mt-2 text-xs text-gray-500">{{ serverNote }}</div>

    <!-- Security (prototype PRS-SP-11): first, never cut by the 4-row cap below -->
    <div v-if="security.length" class="mt-3 flex flex-col gap-2">
      <div class="text-xs font-semibold text-gray-700">
        Security <span class="font-normal text-gray-400">checked from outside {{ checkedTime }}, hourly</span>
      </div>
      <template v-for="f in shownSecurity" :key="rowKey(f)">
        <div class="flex items-center gap-2">
          <span class="inline-block h-[7px] w-[7px] shrink-0 rounded-full" :class="sev(f).dot" />
          <span class="w-[62px] shrink-0 rounded-md py-px text-center text-xs font-semibold" :class="sev(f).chip">
            {{ f.severity }}
          </span>
          <span class="w-[190px] shrink-0 truncate font-mono text-sm text-gray-900" :title="f.where">{{ f.where }}</span>
          <span class="text-sm text-gray-700">{{ f.what }}</span>
          <div class="flex-1" />
          <Button variant="subtle" :aria-expanded="openFix === rowKey(f)" @click="toggleFix(f)">
            {{ openFix === rowKey(f) ? 'Hide' : 'Fix' }}
          </Button>
        </div>
        <div
          v-if="openFix === rowKey(f)"
          class="ml-[15px] rounded-md border border-gray-200 bg-gray-50 px-2.5 py-2 text-sm text-gray-700"
        >
          {{ f.fix }}
          <span class="mt-1 block text-xs text-gray-400">
            It leaves this list on the first hourly check that no longer finds it.
          </span>
        </div>
      </template>
      <button v-if="security.length > 3" class="self-start text-xs text-blue-600 hover:underline" @click="showAllSecurity = !showAllSecurity">
        {{ showAllSecurity ? 'Show fewer' : `Show ${security.length - 3} more` }}
      </button>
      <div v-if="serverItems.length || setup.length || down.length || over.length || servers.length" class="my-1 h-px bg-gray-200" />
    </div>

    <!-- Servers (decision D17, prototype press-server-security): Wazuh and deploy findings, one row for the sites behind a security fix, and the servers' own numbers, from the Watch Tower Hub -->
    <div v-if="serverItems.length" class="mt-3 flex flex-col gap-2">
      <div class="text-xs font-semibold text-gray-700">
        {{ server ? __('Security and updates') : __('Servers') }}
        <span class="font-normal text-gray-400">{{ server ? __('read {0}', [serverReadTime]) : __('from the security monitoring and the update watch, read {0}', [serverReadTime]) }}</span>
      </div>
      <div v-for="r in shownServerItems" :key="r.key" class="flex items-center gap-2">
        <span class="inline-block h-[7px] w-[7px] shrink-0 rounded-full" :class="sev(r).dot" />
        <span class="w-[62px] shrink-0 rounded-md py-px text-center text-xs font-semibold" :class="sev(r).chip">{{ r.label }}</span>
        <span v-if="!server" class="w-[190px] shrink-0 truncate font-mono text-sm text-gray-900" :title="r.where">{{ r.where }}</span>
        <span class="text-sm text-gray-700">{{ r.what }}</span>
        <div class="flex-1" />
        <Button v-if="!server && r.node && knownNodes.has(r.node)" variant="subtle" @click="$emit('view', r.node)">{{ __('View') }}</Button>
        <Button v-else-if="r.site" variant="subtle" @click="$emit('client', r.site)">{{ __('Open') }}</Button>
        <Button v-else-if="r.link && $router.hasRoute(r.link.name)" variant="subtle" :route="r.link">{{ __('Open updates') }}</Button>
      </div>
      <button v-if="serverItems.length > 3" class="self-start text-xs text-blue-600 hover:underline" @click="showAllServers = !showAllServers">
        {{ showAllServers ? __('Show fewer') : __('Show {0} more', [serverItems.length - 3]) }}
      </button>
      <div v-if="serverMore" class="text-xs text-gray-400">
        {{ serverMore === 1 ? __('1 more open finding is not shown.') : __('{0} more open findings are not shown.', [serverMore]) }}
        <a :href="FINDINGS_LIST" target="_blank" rel="noopener" class="text-blue-600 hover:underline">{{ __('Open the findings list') }}</a>
      </div>
      <div v-if="setup.length || down.length || over.length || servers.length" class="my-1 h-px bg-gray-200" />
    </div>

    <!-- Triage list (down first, capped at 4) -->
    <div v-if="setup.length || down.length || over.length || servers.length" class="mt-3 flex flex-col gap-2">
      <!-- Setup (was the Gate-0 banner above this box): managed hosts cannot connect yet -->
      <template v-if="setup.length">
        <div class="flex items-center gap-2">
          <span class="inline-block h-[7px] w-[7px] shrink-0 rounded-full bg-amber-500" />
          <span class="w-[62px] shrink-0 rounded-md py-px text-center text-xs font-semibold bg-amber-50 text-amber-700">Setup</span>
          <span class="w-[190px] shrink-0 truncate font-mono text-sm text-gray-900">managed hosts</span>
          <span class="text-sm text-gray-700">cannot connect yet</span>
          <div class="flex-1" />
          <Button variant="subtle" :aria-expanded="setupOpen" @click="setupOpen = !setupOpen">
            {{ setupOpen ? 'Hide' : 'Fix' }}
          </Button>
        </div>
        <div v-if="setupOpen" class="ml-[15px] rounded-md border border-gray-200 bg-gray-50 px-2.5 py-2 text-sm text-gray-700">
          <p v-for="c in setup" :key="c.name"><span class="font-medium">{{ c.name }}:</span> {{ c.hint }}</p>
        </div>
      </template>

      <!-- Down-unit rows -->
      <div
        v-for="d in shownDown"
        :key="`down-${d.server}-${d.unit}`"
        class="flex items-center gap-2"
      >
        <span class="inline-block h-[7px] w-[7px] shrink-0 rounded-full bg-red-500" />
        <span class="w-[62px] shrink-0 rounded-md py-px text-center text-xs font-semibold bg-red-50 text-red-700">Down</span>
        <template v-if="!server">
          <span class="w-[190px] shrink-0 truncate font-mono text-sm text-gray-900" :title="d.unit">{{ d.unit }}</span>
          <span class="text-sm text-gray-700">on {{ d.server }}, {{ stateLabel(d.state) }}</span>
          <div class="flex-1" />
        </template>
        <!-- beside the map the column is narrow: the container's name, its state under it -->
        <div v-else class="min-w-0 flex-1">
          <div class="truncate font-mono text-sm text-gray-900" :title="d.unit">{{ d.unit }}</div>
          <div class="text-xs text-gray-500">{{ stateLabel(d.state) }}</div>
        </div>
        <!-- beside the map, a stopped container is shown in its stack -->
        <Button variant="subtle" @click="$emit('view', d.server, d.unit)">{{ server ? __('Show') : 'View' }}</Button>
      </div>

      <!-- Overloaded-host rows -->
      <div
        v-for="o in shownOver"
        :key="`over-${o.name}`"
        class="flex items-center gap-2"
      >
        <span class="inline-block h-[7px] w-[7px] shrink-0 rounded-full bg-amber-500" />
        <span class="w-[62px] shrink-0 rounded-md py-px text-center text-xs font-semibold bg-amber-50 text-amber-700">Load</span>
        <span v-if="!server" class="w-[190px] shrink-0 truncate font-mono text-sm text-gray-900" :title="o.name">{{ o.name }}</span>
        <span class="text-sm text-gray-700">{{ loadState(o)?.which }} {{ loadState(o)?.val }}% used</span>
        <div class="flex-1" />
        <Button v-if="!server" variant="subtle" @click="$emit('view', o.name)">View</Button>
      </div>

      <!-- Unreachable Press-server rows -->
      <div
        v-for="s in shownServers"
        :key="`srv-${s.name}`"
        class="flex items-center gap-2"
      >
        <span class="inline-block h-[7px] w-[7px] shrink-0 rounded-full bg-red-500" />
        <span class="w-[62px] shrink-0 rounded-md py-px text-center text-xs font-semibold bg-red-50 text-red-700">Offline</span>
        <span class="w-[190px] shrink-0 truncate font-mono text-sm text-gray-900" :title="s.name">{{ s.name }}</span>
        <span class="text-sm text-gray-700">server unreachable</span>
        <div class="flex-1" />
        <Button variant="subtle" @click="$emit('view', s.name)">View</Button>
      </div>

      <!-- Overflow footer -->
      <div v-if="triage > 4" class="text-xs text-gray-400">
        +{{ triage - 4 }} more
      </div>
    </div>

  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { Button } from 'frappe-ui';
import { issues, overloaded, unreachableServers, loadState, stateLabel, serverAttention, findingRows, upstreamRow, securityNote, headingState } from './infra-derive';
import { __ } from './i18n';

const props = defineProps({
  nodes: { type: Array, default: () => [] },
  // Exposure Watch rows: { severity: High|Medium|Low, where, what, fix }, worst first
  security: { type: Array, default: () => [] },
  checkedAt: { type: String, default: null },
  skipped: { type: Array, default: () => [] },
  // Gate-0 checks that failed: { name, hint }; empty when managed hosts can connect
  setup: { type: Array, default: () => [] },
  // The hub's get_server_security answer (null while loading or when it failed) and whether the read failed
  serverSecurity: { type: Object, default: null },
  serverSecurityFailed: { type: Boolean, default: false },
  serverSecurityLoading: { type: Boolean, default: false },
  // Set beside the map (prototype infra-map): the column is about this one server, so no server column or page-wide notes
  server: { type: String, default: '' },
});
defineEmits(['view', 'client']);

const down    = computed(() => issues(props.nodes));
const over    = computed(() => overloaded(props.nodes));
const servers = computed(() => unreachableServers(props.nodes));
const triage  = computed(() => down.value.length + over.value.length + servers.value.length);
// Servers group (decision D17): hub findings first, then ONE row for the sites behind a security fix, then Silent, Update, Reboot rows from the servers' own numbers
const serverItems = computed(() => [...findingRows(props.serverSecurity), ...upstreamRow(props.serverSecurity), ...serverAttention(props.serverSecurity)]);
const showAllServers = ref(false);
const shownServerItems = computed(() => (showAllServers.value ? serverItems.value : serverItems.value.slice(0, 3)));
const serverNote = computed(() => securityNote(props.serverSecurity, props.serverSecurityFailed, props.serverSecurityLoading));
const serverReadTime = computed(() => (props.serverSecurity?.as_of || '').slice(11, 16));
const serverMore = computed(() => Math.max(0, (props.serverSecurity?.findings_total || 0) - (props.serverSecurity?.findings?.length || 0)));
// Watch Tower's own lists hold site findings only, so the findings the page was not sent are reached in the hub desk (same site)
const FINDINGS_LIST = '/app/client-finding?status=Open&source=%5B%22in%22%2C%5B%22Wazuh%22%2C%22Pipeline%22%5D%5D&severity=%5B%22in%22%2C%5B%22Critical%22%2C%22High%22%5D%5D';
// A View button only for a server that is in the list below
const knownNodes = computed(() => new Set(props.nodes.map((n) => n.name)));
const hasIssues = computed(() => triage.value + props.security.length + props.setup.length + serverItems.value.length > 0);
// 'unsure' = nothing known is wrong but server security is not fully known: amber, never the green All clear
const state = computed(() => headingState(hasIssues.value, serverNote.value));
const heading = computed(() => {
  const base = state.value === 'issues' ? __('Needs attention') : state.value === 'unsure' ? __('Not fully checked') : __('All clear');
  return props.server ? __('{0} on {1}', [base, props.server]) : base;
});
const showAllSecurity = ref(false);
const shownSecurity = computed(() => (showAllSecurity.value ? props.security : props.security.slice(0, 3)));
const setupOpen = ref(false);

// Severity is written as text (the chip); the dot repeats it for a quick scan.
const SEV = {
  Critical: { dot: 'bg-red-600',   chip: 'bg-red-100 text-red-800' },
  Silent:   { dot: 'bg-red-500',   chip: 'bg-red-50 text-red-700' },
  Update:   { dot: 'bg-amber-500', chip: 'bg-amber-50 text-amber-700' },
  Reboot:   { dot: 'bg-amber-500', chip: 'bg-amber-50 text-amber-700' },
  High:   { dot: 'bg-red-500',   chip: 'bg-red-50 text-red-700' },
  Medium: { dot: 'bg-amber-500', chip: 'bg-amber-50 text-amber-700' },
  Low:    { dot: 'bg-gray-400',  chip: 'bg-gray-100 text-gray-700' },
};
// The open Fix panel follows its row (not its position) when the list reloads.
const sev = (f) => SEV[f.severity] ?? SEV.Low;
const openFix = ref(null);
const rowKey = (f) => `${f.where}|${f.what}`;
const toggleFix = (f) => { openFix.value = openFix.value === rowKey(f) ? null : rowKey(f); };
// "2026-11-26 09:12" -> "09:12" today, the date and time otherwise (local date, not UTC)
const checkedTime = computed(() => {
  if (!props.checkedAt) return '';
  const [day, time] = props.checkedAt.split(' ');
  return day === new Date().toLocaleDateString('sv') ? time : props.checkedAt;
});
// Only the counts that are not zero: "7 security risks, 1 overloaded"
const summary = computed(() => {
  if (state.value === 'unsure') return __('Nothing else is wrong, but server security is not known.');
  if (!hasIssues.value) {
    return props.checkedAt
      ? `${__('Nothing needs attention.')} ${__('Security checked from outside {0}.', [checkedTime.value])}`
      : __('Nothing needs attention.');
  }
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  return [
    [props.security.length, __('security risk'), __('security risks')], [props.setup.length, __('setup step'), __('setup steps')],
    [serverItems.value.length, __('server issue'), __('server issues')],
    [down.value.length, __('down'), __('down')],
    [servers.value.length, __('unreachable'), __('unreachable')], [over.value.length, __('overloaded'), __('overloaded')],
  ].filter(([n]) => n).map(([n, one, many]) => plural(n, one, many)).join(', ');
});

// Down units first, then overloaded hosts, then unreachable servers; max 4 combined.
const shownDown    = computed(() => down.value.slice(0, 4));
const shownOver    = computed(() => over.value.slice(0, Math.max(0, 4 - shownDown.value.length)));
const shownServers = computed(() => servers.value.slice(0, Math.max(0, 4 - shownDown.value.length - shownOver.value.length)));
</script>
