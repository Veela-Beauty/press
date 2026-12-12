<!-- Infrastructure > Security > Bench SSH (prototype bench-ssh-access, approved 12 Dec): is the door in front of the
     bench SSH ports on, which extra addresses are let in by hand, and who signed in. System Manager only: an answer to
     the read says who may see it (the `allowed` event). Everything from the server is shown as text, never as HTML: the
     sign-in rows come from files developers can write to. -->
<template>
  <div class="min-h-0 flex-1 overflow-auto px-5 pb-6">
    <div class="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
        <h2 class="text-xl font-semibold text-gray-900">Bench SSH access</h2>
        <span class="group relative inline-flex">
          <button
            type="button"
            class="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-900"
            aria-label="Who can reach the benches"
            aria-describedby="bench-ssh-tip"
          >
            <lucide-info class="h-4 w-4" />
          </button>
          <span
            id="bench-ssh-tip"
            role="tooltip"
            class="invisible absolute -left-8 top-full z-20 mt-2 w-72 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 shadow-lg group-focus-within:visible group-hover:visible"
          >
            Only Egypt, Saudi Arabia, our servers and the extra addresses can reach the SSH ports (22000 to 22099) of the
            benches on press-f1. The two countries and our servers are fixed and are not edited here. One connection try
            is several packets, and the count restarts when press-f1 restarts.
          </span>
        </span>
        <span v-if="first" :class="[SKELETON, 'h-6 w-12']" />
        <span
          v-else-if="door"
          data-test="door"
          class="inline-flex h-6 items-center gap-2 rounded-md border px-2 text-sm font-medium"
          :class="door.on ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'"
        >
          <span class="h-2 w-2 rounded-full" :class="door.on ? 'bg-green-600' : 'bg-red-700'" />
          {{ door.on ? 'On' : 'Off' }}
        </span>
        <p v-if="first" class="w-full"><span :class="[SKELETON, 'h-4 w-[35rem] max-w-full']" /></p>
        <p v-else-if="door?.on" data-test="status" class="flex w-full flex-col gap-x-2 text-base text-gray-600 md:flex-row md:flex-wrap">
          <span>{{ allows }}</span>
          <template v-if="door.blocked_packets != null && door.blocked_since">
            <span class="hidden md:inline" aria-hidden="true">·</span>
            <span>
              <b class="font-semibold tabular-nums text-gray-900">{{ door.blocked_packets.toLocaleString('en-US') }}</b>
              {{ door.blocked_packets === 1 ? 'packet' : 'packets' }} blocked since {{ dayTime(door.blocked_since) }}
            </span>
          </template>
          <template v-if="door.lists_age_days != null">
            <span class="hidden md:inline" aria-hidden="true">·</span>
            <span>Country lists {{ count(door.lists_age_days, 'day') }} old</span>
          </template>
        </p>
      </div>
      <Button v-if="configured" variant="solid" class="!h-11 w-full md:!h-8 md:w-auto" label="Add address" @click="openAdd" />
    </div>

    <p v-if="!configured" class="text-base text-gray-700">{{ state.message }}</p>

    <div v-if="failedAt" role="alert" class="mb-4 flex min-h-12 flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 py-2 pl-3 pr-2 text-base text-red-800">
      <span class="flex items-center gap-2">
        <lucide-triangle-alert class="h-4 w-4 shrink-0" />
        Could not read press-f1 at {{ failedAt }}.<template v-if="state?.now"> Showing {{ clock(state.now) }}.</template>
      </span>
      <Button variant="outline" label="Retry" :loading="loading" @click="load" />
    </div>
    <div v-if="door && !door.on" role="alert" class="mb-4 flex min-h-12 items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-base text-red-800">
      <lucide-triangle-alert class="h-4 w-4 shrink-0" />
      The door is off. The bench SSH ports are open to everyone.
    </div>

    <div v-if="first || door" class="space-y-4" :role="first ? 'status' : undefined" :aria-label="first ? 'Loading' : undefined">
      <section class="overflow-hidden rounded-lg border border-gray-200" data-test="extras">
        <div class="flex min-h-14 items-center px-4 py-3">
          <h3 class="text-base font-semibold text-gray-900">Extra addresses</h3>
        </div>
        <div v-if="!first && !extras.length" class="grid justify-items-center gap-2 border-t border-gray-200 px-4 py-6 text-center">
          <h4 class="text-lg font-semibold text-gray-900">No extra addresses</h4>
          <p class="max-w-md text-base text-gray-600">
            Add one when someone must reach a bench from outside Egypt and Saudi Arabia, such as on a VPN or in a hotel.
          </p>
          <div class="my-2 grid w-80 max-w-full gap-2" aria-hidden="true">
            <div v-for="n in 2" :key="n" class="flex items-center gap-3 rounded-lg border border-gray-200 p-3">
              <span class="h-3 w-16 rounded bg-gray-100" /><span class="h-3 w-24 rounded bg-gray-100" />
              <span class="ml-auto h-3 w-10 rounded bg-gray-100" />
            </div>
          </div>
          <Button variant="outline" label="Add address" @click="openAdd" />
        </div>
        <table v-else class="block w-full text-base md:table">
          <colgroup class="hidden md:table-column-group">
            <col class="w-[20%]" /><col class="w-[36%]" /><col class="w-[14%]" /><col class="w-[16%]" /><col />
          </colgroup>
          <thead class="hidden md:table-header-group">
            <tr :class="HEAD_ROW">
              <th :class="HEAD">Address</th>
              <th :class="HEAD">Who and why</th>
              <th :class="HEAD">Added</th>
              <th :class="HEAD">Time left</th>
              <th :class="HEAD" aria-label="Action" />
            </tr>
          </thead>
          <tbody class="block md:table-row-group">
            <template v-if="first">
              <tr v-for="n in 3" :key="n" :class="ROW">
                <td v-for="(width, i) in [112, 168, 48, 56]" :key="i" :class="CELL">
                  <span :class="[SKELETON, 'h-3']" :style="skeletonWidth(width, n, i)" />
                </td>
                <td :class="ACTION"><span :class="[SKELETON, 'h-7 w-16']" /></td>
              </tr>
            </template>
            <tr v-for="row in extras" v-else :key="row.address" :class="ROW">
              <td :class="[CELL, 'whitespace-nowrap font-semibold tabular-nums md:font-normal']">{{ row.address }}</td>
              <td :class="CELL"><span :class="LABEL">Who and why</span>{{ row.who }}</td>
              <td :class="[CELL, 'whitespace-nowrap']"><span :class="LABEL">Added</span>{{ day(row.added) }}</td>
              <td :class="[CELL, 'whitespace-nowrap']"><span :class="LABEL">Time left</span>{{ timeLeft(row.expires, state.now) }}</td>
              <td :class="ACTION">
                <!-- the address is hidden text: frappe-ui's Button empties an aria-label on a text button -->
                <Button variant="outline" class="!h-11 md:!h-7" @click="openRemove(row.address)">Remove <span class="sr-only">{{ row.address }}</span></Button>
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section class="overflow-hidden rounded-lg border border-gray-200" data-test="signins">
        <div class="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
          <h3 class="text-base font-semibold text-gray-900">Direct sign-ins</h3>
          <span class="flex items-center gap-2 text-base">
            <span class="text-gray-600">Period</span>
            <FormControl v-model="period" type="select" variant="outline" class="w-28" aria-label="Period" :options="PERIODS" />
          </span>
        </div>
        <div v-if="!first && !signins.length" class="grid justify-items-center gap-2 border-t border-gray-200 px-4 py-6 text-center">
          <h4 class="text-lg font-semibold text-gray-900">
            {{ state.signins.length ? `No sign-ins in the last ${period} days` : 'No sign-ins yet' }}
          </h4>
          <p class="max-w-md text-base text-gray-600">
            <template v-if="state.collecting_since">Collecting since {{ day(state.collecting_since) }}. </template>
            Each sign-in shows here with the person, the bench and the address.
          </p>
          <div class="my-2 grid w-80 max-w-full gap-2" aria-hidden="true">
            <div v-for="n in 2" :key="n" class="flex items-center gap-3 rounded-lg border border-gray-200 p-3">
              <span class="h-3 w-16 rounded bg-gray-100" /><span class="h-3 w-24 rounded bg-gray-100" />
              <span class="ml-auto h-3 w-10 rounded bg-gray-100" />
            </div>
          </div>
        </div>
        <template v-else>
          <table class="block w-full text-base md:table">
            <colgroup class="hidden md:table-column-group">
              <col class="w-[20%]" /><col class="w-[22%]" /><col class="w-[30%]" /><col />
            </colgroup>
            <thead class="hidden md:table-header-group">
              <tr :class="HEAD_ROW">
                <th :class="HEAD">Time</th>
                <th :class="HEAD">Person</th>
                <th :class="HEAD">Bench</th>
                <th :class="HEAD">From</th>
              </tr>
            </thead>
            <tbody class="block md:table-row-group">
              <template v-if="first">
                <tr v-for="n in 12" :key="n" :class="ROW">
                  <td v-for="(width, i) in [88, 88, 144, 104]" :key="i" :class="CELL">
                    <span :class="[SKELETON, 'h-3']" :style="skeletonWidth(width, n, i)" />
                  </td>
                </tr>
              </template>
              <tr v-for="(row, i) in shownSignins" v-else :key="i" :class="ROW">
                <td :class="[CELL, 'whitespace-nowrap font-semibold md:font-normal']">{{ dayTime(row.time) }}</td>
                <td :class="CELL"><span :class="LABEL">Person</span>{{ row.person }}</td>
                <td :class="[CELL, 'tabular-nums']"><span :class="LABEL">Bench</span>{{ row.bench }}</td>
                <td :class="[CELL, 'tabular-nums']"><span :class="LABEL">From</span>{{ row.address }}</td>
              </tr>
            </tbody>
          </table>
          <div v-if="!first && (proxied || signins.length > PAGE)" class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-gray-200 px-4 py-3 text-sm text-gray-600">
            <span>
              <template v-if="proxied">
                {{ proxied === 1 ? '1 sign-in through the SSH proxy is' : `${proxied} sign-ins through the SSH proxy are` }}
                not listed because no person or address is recorded for {{ proxied === 1 ? 'it' : 'them' }}.
              </template>
            </span>
            <Button v-if="signins.length > PAGE" variant="outline" :label="all ? 'Show fewer' : `Show all ${signins.length}`" @click="all = !all" />
          </div>
        </template>
      </section>
    </div>

    <Dialog v-model="form.open" :options="{ title: 'Add address', size: 'md' }">
      <template #body-content>
        <form class="space-y-4" novalidate @submit.prevent="add">
          <div>
            <FormControl v-model="form.address" variant="outline" label="Address" placeholder="185.213.154.30 or 185.213.154.0/24" autocomplete="off" spellcheck="false" @input="form.addressError = ''" />
            <button v-if="state?.my_address" type="button" class="mt-1 text-sm font-medium text-teal-700 underline" data-test="mine" @click="useMine">
              Use my current address
            </button>
            <p v-if="form.addressError" role="alert" class="mt-2 text-sm text-red-700" data-test="address-error">{{ form.addressError }}</p>
          </div>
          <div>
            <FormControl v-model="form.who" variant="outline" label="Who and why" placeholder="Marco Maher, VPN" autocomplete="off" maxlength="80" @input="form.whoError = ''" />
            <p v-if="form.whoError" role="alert" class="mt-2 text-sm text-red-700" data-test="who-error">{{ form.whoError }}</p>
          </div>
          <FormControl v-model="form.duration" type="select" variant="outline" label="Expires" :options="DURATIONS" />
          <p v-if="form.error" role="alert" class="text-sm text-red-700" data-test="add-error">{{ form.error }}</p>
          <button type="submit" class="hidden" tabindex="-1" aria-hidden="true" />
        </form>
      </template>
      <template #actions>
        <div class="flex justify-end gap-2">
          <Button variant="outline" label="Cancel" @click="form.open = false" />
          <Button variant="solid" label="Add" data-test="add" :loading="form.saving" @click="add" />
        </div>
      </template>
    </Dialog>

    <Dialog v-model="removal.open" :options="{ title: `Remove ${removal.address}?`, size: 'sm' }">
      <template #body-content>
        <p class="text-base text-gray-600">
          It is blocked at once, unless another entry, Egypt, Saudi Arabia or our servers already include it.
        </p>
        <p v-if="removal.error" role="alert" class="mt-3 text-sm text-red-700" data-test="remove-error">{{ removal.error }}</p>
      </template>
      <template #actions>
        <div class="flex justify-end gap-2">
          <Button variant="outline" label="Cancel" @click="removal.open = false" />
          <Button variant="solid" theme="red" label="Remove" data-test="remove" :loading="removal.saving" @click="remove" />
        </div>
      </template>
    </Dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { Button, Dialog, FormControl } from 'frappe-ui';
import { toast } from 'vue-sonner';
import { addBenchSshAddress, getBenchSshState, removeBenchSshAddress } from './infra-api';

// `shown`: this view is on screen; coming back to it reads again
const props = defineProps({ shown: { type: Boolean, default: false } });
// the API has answered this person, with the state or with why press-f1 gave none: the view switch may show
const emit = defineEmits(['allowed']);

const PAGE = 12;
const PERIODS = [{ label: '7 days', value: '7' }, { label: '30 days', value: '30' }];
const DURATIONS = [
  { label: '1 hour', value: '1h' },
  { label: '1 day', value: '1d' },
  { label: '7 days', value: '7d' },
  { label: '21 days', value: '21d' },
  { label: 'Never', value: 'never' },
];
const SKELETON = 'inline-block max-w-full animate-pulse rounded bg-gray-100 align-middle motion-reduce:animate-none';
const HEAD_ROW = 'bg-gray-50 text-left text-sm text-gray-600';
const HEAD = 'h-9 whitespace-nowrap border-y border-gray-200 px-4 font-medium';
// under md a row is a small block: the values stacked with their names, the button at the side
const ROW = 'grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 border-t border-gray-100 p-3 md:table-row md:p-0';
const CELL = 'col-start-1 flex items-baseline gap-2 text-gray-900 md:table-cell md:h-10 md:border-t md:border-gray-100 md:px-4';
const ACTION = 'col-start-2 row-span-4 row-start-1 self-center text-right md:h-10 md:w-px md:whitespace-nowrap md:border-t md:border-gray-100 md:px-4';
const LABEL = 'w-24 shrink-0 text-sm font-normal text-gray-500 md:hidden';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const day = (iso) => `${new Date(iso).getDate()} ${MONTHS[new Date(iso).getMonth()]}`;
const clock = (when) => new Date(when).toTimeString().slice(0, 5);
const dayTime = (iso) => `${day(iso)}, ${clock(iso)}`;
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const skeletonWidth = (width, row, column) => ({ width: `${width + ((row * 17 + column * 11) % 5) * 8}px` });
// to the nearest day, hour or minute, counted from the server's own clock
function timeLeft(expires, now) {
  if (!expires) return 'No expiry';
  const seconds = (new Date(expires) - new Date(now)) / 1000;
  if (!(seconds > 0)) return 'Expired';
  const [size, unit] = seconds >= 23.5 * 3600 ? [86400, 'day'] : seconds >= 59.5 * 60 ? [3600, 'hour'] : [60, 'minute'];
  return count(Math.max(1, Math.round(seconds / size)), unit);
}

// --- The read ---
const state = ref(null); // the last good answer stays on screen when a later read fails
const loading = ref(false);
const failedAt = ref('');
let reads = 0;
let answered = false;

async function load() {
  const read = ++reads;
  loading.value = true;
  try {
    const answer = await getBenchSshState();
    if (read !== reads) return; // an older read must not overwrite a newer one
    answered = true;
    emit('allowed');
    if (answer.error) failedAt.value = clock(Date.now()); // press-f1 gave no state
    else {
      state.value = answer;
      failedAt.value = '';
    }
  } catch {
    // no answer at all (refused, or a proxy's error page): only someone it has answered before is told
    if (read === reads && answered) failedAt.value = clock(Date.now());
  } finally {
    if (read === reads) loading.value = false;
  }
}
onMounted(load);
watch(() => props.shown, (shown) => { if (shown && !loading.value) load(); });

const first = computed(() => !state.value && !failedAt.value);
const configured = computed(() => state.value?.configured !== false);
const door = computed(() => state.value?.door || null);
const extras = computed(() => [...(state.value?.extras || [])].sort((a, b) => new Date(b.added) - new Date(a.added)));
const allows = computed(() => {
  const n = extras.value.length;
  if (!n) return 'Allows Egypt, Saudi Arabia and our servers';
  return `Allows Egypt, Saudi Arabia, our servers and ${n} extra ${n === 1 ? 'address' : 'addresses'}`;
});

// --- Direct sign-ins ---
const period = ref('7');
const all = ref(false);
watch(period, () => { all.value = false; });
const signins = computed(() => {
  const from = new Date(state.value?.now) - Number(period.value) * 86400000;
  return (state.value?.signins || []).filter((row) => new Date(row.time) >= from);
});
const shownSignins = computed(() => (all.value ? signins.value : signins.value.slice(0, PAGE)));
const proxied = computed(() => state.value?.proxy_signins?.[period.value] || 0);

// --- Add and remove ---
// only what the server said: an HTML error page from the proxy carries no message
const messageOf = (error) => error?.messages?.join(' ') || 'press-f1 did not confirm the change. Check the list before trying again.';

function checkAddress(text) {
  if (!text) return 'Enter an address or a range.';
  const parts = text.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/);
  if (!parts || parts.slice(1, 5).some((x) => +x > 255) || +(parts[5] || 0) > 32) {
    return 'Not a valid address. Use 185.213.154.30 or 185.213.154.0/24.';
  }
  return '';
}

const BLANK = { address: '', who: '', duration: '7d', addressError: '', whoError: '', error: '', saving: false };
const form = reactive({ open: false, ...BLANK });
// a reply belongs to the opening of the dialog that sent it: a later opening is left alone
let addOpening = 0;
function openAdd() {
  addOpening += 1;
  Object.assign(form, BLANK, { open: true });
}
function useMine() {
  form.address = state.value.my_address;
  form.addressError = '';
}

async function add() {
  // a closing dialog is still clickable while it fades: only an open one sends
  if (form.saving || !form.open) return;
  const address = form.address.trim();
  const who = form.who.trim();
  form.addressError = checkAddress(address);
  form.whoError = who ? '' : 'Say who this is and why.';
  form.error = '';
  if (form.addressError || form.whoError) return;
  form.saving = true;
  const opening = addOpening;
  const listed = new Set(extras.value.map((row) => row.address));
  const duration = DURATIONS.find((d) => d.value === form.duration);
  try {
    const done = await addBenchSshAddress({ address, duration: duration.value, who });
    if (opening === addOpening) form.open = false;
    const life = duration.value === 'never' ? 'until you remove it' : `for ${duration.label}`;
    // a listed address that is added again is "already allowed" by its own entry: that is a renewal, nothing to say
    const covered = done.covered && !listed.has(done.address);
    const note = covered ? ' A country or server already allowed it. This entry now keeps it allowed on its own.' : '';
    toast.success(`Added ${done.address} ${life}.${note}`, { duration: covered ? 8000 : 4000 });
    load();
  } catch (error) {
    const message = messageOf(error);
    const aboutAddress = /^(This address|Not a valid)/.test(message);
    if (opening === addOpening) {
      if (aboutAddress) form.addressError = message;
      else form.error = message;
    }
    if (!aboutAddress) load(); // it may have gone through: show the list as it is now
  } finally {
    if (opening === addOpening) form.saving = false;
  }
}

const removal = reactive({ open: false, address: '', error: '', saving: false });
let removeOpening = 0;
function openRemove(address) {
  removeOpening += 1;
  Object.assign(removal, { open: true, address, error: '', saving: false });
}

async function remove() {
  if (removal.saving || !removal.open) return;
  removal.saving = true;
  removal.error = '';
  const opening = removeOpening;
  const { address } = removal;
  try {
    await removeBenchSshAddress(address);
    if (opening === removeOpening) removal.open = false;
    toast.success(`Removed ${address}.`);
  } catch (error) {
    if (opening === removeOpening) removal.error = messageOf(error);
  } finally {
    if (opening === removeOpening) removal.saving = false;
    load();
  }
}
</script>
