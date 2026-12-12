<template>
  <div class="flex h-full flex-col">
    <!-- Sticky topbar -->
    <div class="sticky top-0 z-10 shrink-0">
      <!-- One row: the tabs on the left, the open tab's actions on the right (owner 27 Nov: no empty band, no second
           row). On a phone the page title stays in this row, so the tabs get their own row under it.
           Servers = this page; Inventory = our NetBox (servers, clients, sites, handbooks) inside the page, signed
           in through AutoDeploy; Wazuh = our security monitoring inside the page (its own sign-in, once); Secrets = our
           vault inside the page, behind one press (its own sign-in). Staff only, like the page. -->
      <Header>
        <Breadcrumbs :items="crumbs" />
        <!-- the first tab's text lines up with the page's left edge once the trail has moved to the top bar -->
        <div v-if="!$isMobile" class="mr-auto flex" :class="topbarCrumbsEl ? '-ml-4' : 'ml-2'">
          <button
            v-for="t in TABS"
            :key="t.id"
            type="button"
            :class="tabClass(tab === t.id)"
            :aria-pressed="tab === t.id"
            @click="setTab(t.id)"
          >{{ t.label }}</button>
        </div>
        <template #actions>
          <div v-if="tab === 'servers'" class="flex items-center gap-3">
            <!-- List / Cards / Map toggle -->
            <div class="flex rounded-md bg-gray-100 p-0.5 text-sm">
              <button
                v-for="v in VIEWS"
                :key="v.id"
                type="button"
                class="rounded px-2.5 py-1 transition-colors"
                :class="view === v.id ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500 hover:text-gray-700'"
                :aria-pressed="view === v.id"
                @click="view = v.id"
              >{{ v.label }}</button>
            </div>

            <!-- Freshness indicator -->
            <span class="flex items-center gap-1.5 text-xs text-gray-500">
              <span class="h-1.5 w-1.5 rounded-full bg-green-500" />
              updated {{ fresh }}
            </span>
          </div>
          <a
            v-else-if="fullScreenUrl"
            :href="fullScreenUrl"
            target="_blank"
            rel="noopener"
            class="whitespace-nowrap px-2 text-sm text-gray-500 hover:text-gray-900"
          >Open full screen</a>
        </template>
      </Header>
      <div v-if="$isMobile" :class="[TAB_STRIP_PANEL_TOP, TAB_STRIP_DIVIDER, 'px-1']">
        <button
          v-for="t in TABS"
          :key="t.id"
          type="button"
          :class="tabClass(tab === t.id)"
          :aria-pressed="tab === t.id"
          @click="setTab(t.id)"
        >{{ t.label }}</button>
      </div>
    </div>

    <!-- Inventory: loaded on first open, then kept, so NetBox stays where you left it when you switch back -->
    <iframe
      v-if="inventoryOpened"
      v-show="tab === 'inventory'"
      :src="INVENTORY_URL"
      title="Inventory"
      class="w-full flex-1 border-0"
    />
    <!-- Security: Wazuh, or Bench SSH for the people its API allows (prototype bench-ssh-access) -->
    <div v-if="benchSshAllowed" v-show="tab === 'security'" class="shrink-0 px-5 pb-4 pt-6">
      <div class="inline-flex gap-1 rounded-lg bg-gray-100 p-1" role="group" aria-label="Security views">
        <button
          v-for="v in SECURITY_VIEWS"
          :key="v.id"
          type="button"
          class="h-7 rounded-md px-3 text-sm font-medium"
          :class="securityView === v.id ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'"
          :aria-pressed="securityView === v.id"
          @click="securityView = v.id"
        >{{ v.label }}</button>
      </div>
    </div>
    <!-- Wazuh: loaded on first open, then kept; 117's brand front lets only AutoDeploy frame it -->
    <iframe
      v-if="wazuhOpened"
      v-show="tab === 'security' && securityView === 'wazuh'"
      :src="WAZUH_URL"
      title="Security"
      class="w-full flex-1 border-0"
    />

    <BenchSshAccess
      v-if="wazuhOpened"
      v-show="benchSshShown"
      :shown="benchSshShown"
      @allowed="benchSshAllowed = true"
    />

    <!-- Secrets: locked until the press, then the vault inside; kept, like the others, once its tab was opened -->
    <SecretsTab v-if="secretsOpened" v-show="tab === 'secrets'" :url="SECRETS_URL" @opened="secretsOpen = $event" />

    <!-- Content area -->
    <div v-show="tab === 'servers'" class="flex-1 overflow-auto p-5">
      <!-- Initial load -->
      <div v-if="tree.loading && !tree.data" class="text-base text-gray-600">
        Loading infrastructure...
      </div>

      <!-- Error state -->
      <div
        v-else-if="tree.error && !tree.data"
        class="rounded-lg border border-red-200 bg-red-50 p-4 text-base text-red-700"
      >
        {{ tree.error.messages?.join(', ') || tree.error.message }}
      </div>

      <template v-else>
        <!-- A failed poll keeps the last data on screen (and what is expanded) -->
        <div v-if="tree.error" class="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Refresh failed, showing the last data: {{ tree.error.messages?.join(', ') || tree.error.message }}
        </div>
        <!-- Beside the map (prototype infra-map), Needs attention is a column on the left about the open server -->
        <div :class="view === 'map' ? 'lg:flex lg:items-start lg:gap-4' : ''">
        <NeedsAttention
          :nodes="attn.nodes"
          :security="attn.security"
          :checked-at="security.data?.checked_at"
          :skipped="security.data?.skipped || []"
          :setup="attn.setup"
          :server-security="attn.serverSecurity"
          :server-security-failed="secFailed"
          :server-security-loading="secLoading"
          :server="attn.server"
          :class="view === 'map' ? 'mb-4 overflow-y-auto lg:mb-0 lg:w-[380px] lg:shrink-0' : 'mb-4'"
          :style="view === 'map' ? 'max-height: calc(100vh - 190px)' : ''"
          @view="onOpen"
          @client="onOpenClient"
        />
        <ServerList
          v-if="view !== 'map'"
          ref="serverList"
          :nodes="allNodes"
          :server-security="secData"
          :view="view"
          @open="onOpen"
          @map="onMap"
          @add="onAdd"
          @openUnit="onOpenUnit"
          @reload="tree.reload()"
        />
        <!-- Map (prototype infra-map, approved 28 Nov): the managed Docker hosts' stacks and shared networks -->
        <InfraMap
          v-else
          ref="infraMap"
          class="min-w-0 flex-1"
          :nodes="allNodes"
          :server-security="secData"
          :security-loading="secLoading"
          :initial-server="mapServer"
          :missing="notOnMap"
          @server="onMapServer"
          @add="onAdd"
        />
        </div>
      </template>
    </div>

    <!-- One container's logs and controls (servers themselves open in place in ServerList) -->
    <UnitDrawer
      :host="logHost"
      :unit="logUnit"
      @close="logUnitKey = null"
      @reload="tree.reload()"
    />

    <!-- Add-host wizard (Task 9) -->
    <AddHostWizard
      :open="wizardOpen"
      @close="wizardOpen = false"
      @added="tree.reload()"
    />
  </div>
</template>

<script setup>
import { ref, computed, nextTick, onMounted, onUnmounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Header from '../../components/Header.vue';
import { TAB_STRIP_PANEL_TOP, TAB_STRIP_DIVIDER, tabClass } from '../../components/_shared/tabClasses.js';
import { topbarCrumbsEl } from '../../components/topbar';
import { useInfraTree, useGate0Status, useSecurityFindings, useServerSecurity } from './infra-api';
import { isManaged, serverSecurityFor } from './infra-derive';
import { mapHosts, viewQuery } from './infra-map';
import { __ } from './i18n';
import ServerList from './ServerList.vue';
import InfraMap from './InfraMap.vue';
import NeedsAttention from './NeedsAttention.vue';
import UnitDrawer from './UnitDrawer.vue';
import AddHostWizard from './AddHostWizard.vue';
import SecretsTab from './SecretsTab.vue';
import BenchSshAccess from './BenchSshAccess.vue';

// Accurate Systems Infrastructure (NetBox on press-ctrl): sanadeoi-infra/press-ctrl/netbox. ?sso=autodeploy signs in
// through AutoDeploy with no login screen; NetBox lets only this page frame it (frame-ancestors in its nginx).
const INVENTORY_URL = 'https://netbox.mvpstorm.com/?sso=autodeploy';
// Wazuh, our security monitoring (sanadeoi-infra/wazuh on 117) in the AutoDeploy look; its own sign-in; its brand front
// lets only this page frame it (frame-ancestors, 30 Nov).
const WAZUH_URL = 'https://kestrel-41.mvpstorm.com/';
// Infisical, our secrets vault: reachable only over Tailscale; its brand front (sanadeoi-infra
// sanad-prod/infisical-brand) lets only this page frame it (frame-ancestors, 11 Dec)
const SECRETS_URL = 'https://infisical.sanadeoi.mvpstorm.com';
const TABS = [
  { id: 'servers', label: 'Servers' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'security', label: 'Security' },
  { id: 'secrets', label: 'Secrets' },
];
const FRAME_URL = { inventory: INVENTORY_URL, security: WAZUH_URL };
const SECURITY_VIEWS = [
  { id: 'wazuh', label: 'Wazuh' },
  { id: 'bench-ssh', label: 'Bench SSH' },
];
const VIEWS = [
  { id: 'list', label: 'List' },
  { id: 'cards', label: 'Cards' },
  { id: 'map', label: 'Map' },
];

// --- Tab, kept in the address (?tab=inventory) so a link or a reload opens the same tab ---
const route = useRoute();
const router = useRouter();
const tab = computed(() => (TABS.some((t) => t.id === route.query.tab) ? route.query.tab : 'servers'));
const inventoryOpened = ref(tab.value === 'inventory');
const wazuhOpened = ref(tab.value === 'security');
const secretsOpened = ref(tab.value === 'secrets');
const secretsOpen = ref(false);   // the vault is on screen (past the press and the load)
const securityView = ref('wazuh');
const benchSshAllowed = ref(false);   // Bench SSH answered: this person may see it
const benchSshShown = computed(() => tab.value === 'security' && securityView.value === 'bench-ssh');
// the tool "Open full screen" points at; the vault only once it is on screen, nothing on Bench SSH (no tool there)
const fullScreenUrl = computed(() => !benchSshShown.value && (tab.value === 'secrets' ? secretsOpen.value && SECRETS_URL : FRAME_URL[tab.value]));
watch(tab, (t) => {
  if (t === 'inventory') inventoryOpened.value = true;
  if (t === 'security') wazuhOpened.value = true;
  if (t === 'secrets') secretsOpened.value = true;
});
function setTab(id) {
  router.replace({ query: { ...route.query, tab: id === 'servers' ? undefined : id } });
}

// --- Data ---
const tree = useInfraTree();
const security = useSecurityFindings();
const serverSecurity = useServerSecurity();
const gate0 = useGate0Status();
// A failed read must not leave the last answer on screen as current, and an unsettled first read is not "clear"
const secFailed  = computed(() => !!serverSecurity.error);
const secData    = computed(() => (secFailed.value ? null : serverSecurity.data || null));
const secLoading = computed(() => !secFailed.value && !serverSecurity.data);

// --- UI state ---
// The view and the map's server are kept in the address (?view=map&server=press-f1): a reload or a link opens the same
// server (prototype PRS-SP-33)
const view       = ref(VIEWS.some((v) => v.id === route.query.view) ? route.query.view : 'list');
const fresh      = ref('just now');
const serverList = ref(null);
const infraMap   = ref(null);
const mapServer  = ref(String(route.query.server || ''));   // the server open in the map, from the address at first
const logHost    = ref('');
const logUnitKey = ref(null);      // _id (or name) of the unit whose drawer is open
// Resolved from the live tree so the drawer follows each 15 s poll instead of a snapshot.
const logUnit = computed(() => {
  if (!logUnitKey.value) return null;
  const units = allNodes.value.find((n) => n.name === logHost.value)?.units || [];
  return units.find((u) => (u._id || u.name) === logUnitKey.value) || null;
});

// --- 15-second polling ---
let timer = null;
let securityTimer = null;
onMounted(() => {
  timer = setInterval(() => { tree.reload(); fresh.value = 'just now'; }, 15000);
  // the security check runs hourly, so every 5 minutes is plenty
  securityTimer = setInterval(() => { security.reload(); serverSecurity.reload(); }, 5 * 60 * 1000);
});
onUnmounted(() => { clearInterval(timer); clearInterval(securityTimer); });

// --- Derived nodes ---
const allNodes   = computed(() => tree.data?.servers || []);
const hasManaged = computed(() => allNodes.value.some(isManaged));
// Gate-0 checks that failed, shown as a Setup row in Needs attention while managed hosts exist
const setupChecks = computed(() => (hasManaged.value && gate0.data && !gate0.data.ready
  ? (gate0.data.checks || []).filter((c) => !c.ok) : []));
// What Needs attention shows: the whole page, or beside the map only the open server (its security rows, its stopped
// containers and its load); the outside check and setup rows are not about one server and stay in List and Cards
const attn = computed(() => {
  if (view.value !== 'map' || !mapServer.value) {
    return { server: '', nodes: allNodes.value, security: security.data?.findings || [], setup: setupChecks.value, serverSecurity: secData.value };
  }
  const node = allNodes.value.find((n) => n.name === mapServer.value);
  return { server: mapServer.value, nodes: node ? [node] : [], security: [], setup: [], serverSecurity: serverSecurityFor(secData.value, mapServer.value) };
});

// --- Breadcrumbs ---
const crumbs = computed(() => [{ label: 'Infrastructure', route: { name: 'Infrastructure' } }]);

// --- Open a server: show it expanded in the list (Needs attention "View", a click in Cards view); while the map is
// open, a managed Docker host opens in the map instead ---
async function onOpen(name, unit) {
  if (view.value === 'map' && infraMap.value?.hasHost(name)) {
    infraMap.value.show(name, unit);
    return;
  }
  view.value = 'list';
  await nextTick();
  serverList.value?.expand(name);
}

// A hub finding on a client site: that client's page in Watch Tower
function onOpenClient(site) {
  router.push({ name: 'Watch Tower Client', params: { site } });
}

function onOpenUnit(host, unit) {
  logHost.value = host;
  logUnitKey.value = unit._id || unit.name;
}

// --- The map: its server and view in the address; List and Cards open a server's map ---
const notOnMap = computed(() => allNodes.value.length - mapHosts(allNodes.value).length);
// Both keys in every write: two writes in a row each carry the view, so the second never drops the first's
watch([view, mapServer], ([v, s]) => {
  const want = viewQuery(v, s);
  if ((route.query.view || undefined) !== want.view || (route.query.server || undefined) !== want.server) {
    router.replace({ query: { ...route.query, ...want } });
  }
});
function onMapServer(name) {
  mapServer.value = name;
}
function onMap(name) {
  mapServer.value = name;
  view.value = 'map';
}

// --- Add-host wizard ---
const wizardOpen = ref(false);
function onAdd() { wizardOpen.value = true; }
</script>
