<!-- Watch Tower, Harvest, "Waiting for you" (prototype PRS-SP-39, plan docs/plans/2026-12-05-harvest-waiting-list-plan.md):
the waiting lessons 6 a page with search, three filters and bulk approve or reject. The first page comes with the
overview; any other page, or any filter, from get_waiting (owner only, GET). The bulk buttons act on every lesson the
filters match, on all pages, and send the count shown so the server refuses when the list changed. -->
<template>
	<section class="wt-card flex flex-col">
		<div class="wt-card-h">
			<h3>Waiting for you</h3>
			<span class="sub">{{ sub }}</span>
			<span v-if="!legacy" class="hv-end">
				<button class="wt-btn" type="button" :disabled="!shownTotal || busy || listBusy" @click="ask('reject')">{{ shownLabel('reject', shownTotal) }}</button>
				<button class="wt-btn" type="button" :disabled="!shownTotal || busy || listBusy" @click="ask('approve')">{{ shownLabel('approve', shownTotal) }}</button>
			</span>
		</div>

		<p v-if="done" class="hv-done">{{ done }}</p>

		<div v-if="!legacy" class="hv-tools">
			<input v-model="typed" type="search" :maxlength="SEARCH_MAX" aria-label="Search" placeholder="Search the title or what happened" />
			<select v-model="filters.kind" aria-label="Kind">
				<option value="">Kind: all</option>
				<option v-for="k in KINDS" :key="k" :value="k">{{ k }}</option>
			</select>
			<select v-model="filters.target_type" aria-label="Goes to">
				<option value="">Goes to: all</option>
				<option v-for="t in TARGETS" :key="t" :value="t">{{ t }}</option>
			</select>
			<select v-model="filters.source_type" aria-label="From">
				<option value="">From: all</option>
				<option v-for="s in SOURCES" :key="s.key" :value="s.key">{{ s.name }}</option>
			</select>
		</div>

		<div v-if="failed" class="p-8 text-center text-base text-gray-700">
			<p>{{ failed }}</p>
			<button class="wt-btn mt-3" type="button" @click="load()">Try again</button>
		</div>
		<div v-else-if="!fromOverview && !listData" class="space-y-2 p-4">
			<div v-for="n in PAGE_ROWS" :key="n" class="h-6 animate-pulse rounded bg-gray-100" />
		</div>
		<div v-else-if="!rows.length" class="p-8 text-center text-base text-gray-600">
			<template v-if="filtered">
				No waiting lesson matches.
				<button class="wt-btn ml-2" type="button" @click="clear">Clear the filters</button>
			</template>
			<template v-else>Nothing waiting.</template>
		</div>
		<button
			v-for="row in rows"
			:key="row.name"
			class="wt-li hv-li"
			type="button"
			@click="$emit('open', row.name)"
		>
			<span class="badge b-gray">{{ row.target_type }}</span>
			<span class="what"><b>{{ row.title }}</b></span>
			<span class="end">{{ ageText(row.age_hours) }}</span>
		</button>

		<WtPager v-if="!legacy" :page="page" :total="shownTotal" :size="PAGE_ROWS" :busy="listBusy" @go="go" />

		<Dialog v-model="asking" :options="{ title: confirm.title, size: 'md' }">
			<template #body-content>
				<p class="text-sm text-gray-600">{{ confirm.text }}</p>
				<input
					v-if="action === 'reject'"
					v-model="reason"
					class="hv-reason"
					aria-label="Reason"
					placeholder="Why not (one reason for all)"
					maxlength="500"
					@keydown.enter="reason.trim() && !busy && !refused && asked <= BULK_MAX && run()"
				/>
				<p v-if="asked > BULK_MAX" class="mt-3 text-base text-red-700">{{ asked }} lessons match. Narrow the filters to {{ BULK_MAX }} or fewer.</p>
				<p v-if="refused" class="mt-3 text-base text-red-700">{{ refused }}</p>
			</template>
			<template #actions>
				<Button @click="asking = false">Cancel</Button>
				<Button
					variant="solid"
					:theme="action === 'reject' ? 'red' : 'gray'"
					:loading="busy"
					:disabled="!!refused || asked > BULK_MAX || (action === 'reject' && !reason.trim())"
					@click="run"
				>{{ confirm.confirm }}</Button>
			</template>
		</Dialog>
	</section>
</template>

<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { Button, Dialog, call, createResource } from 'frappe-ui';
import WtPager from './WtPager.vue';
import { PAGE_ROWS } from './paging';
import { ageText, bulkAsk, bulkDone, errorOf, filterParams, hasFilters, KINDS, SEARCH_MAX, SEARCH_WAIT_MS, shownLabel, SOURCES, TARGETS, waitingSub } from './harvest';

const props = defineProps({
	rows: { type: Array, required: true }, // the overview's first page
	total: { type: Number, default: null }, // every waiting lesson; null from a server older than cc 0.13.1
	reload: { type: Function, required: true }, // reloads the overview, returns its promise
});
defineEmits(['open']);

const API = 'sanad_ai_control_center.harvest.api';
const BULK_MAX = 500; // the server refuses a bulk action over 500 lessons
const legacy = computed(() => props.total === null); // an older server sent every row and has no paged read
const typed = ref('');
const filters = reactive({ q: '', kind: '', target_type: '', source_type: '' });
const page = ref(0);
const done = ref('');
let timer = null;

const params = computed(() => filterParams(filters));
const filtered = computed(() => hasFilters(filters));
// GET: the method answers GET only; frappe-ui posts by default, which Frappe refuses
const list = createResource({
	url: `${API}.get_waiting`,
	method: 'GET',
	makeParams: () => ({ ...params.value, start: page.value * PAGE_ROWS }),
});
// Only the latest request's answer is shown: a slow answer to an older search never replaces a newer one, so the
// rows, the count and the bulk buttons always match what the owner sees (review, 5 Dec).
const listData = ref(null);
const listError = ref('');
const listBusy = ref(false);
let latest = 0;
function load() {
	const mine = ++latest;
	listBusy.value = true;
	list.fetch(null, {
		onSuccess: (data) => {
			if (mine !== latest) return;
			listData.value = data;
			listError.value = '';
			listBusy.value = false;
		},
		onError: (error) => {
			if (mine !== latest) return;
			// an answer for another filter must never stay behind the error: no rows, no count, no bulk buttons
			listData.value = null;
			listError.value = errorOf(error);
			listBusy.value = false;
		},
	}).catch(() => {
		// frappe-ui rethrows after onError, and a throw before the request calls neither callback
		if (mine !== latest) return;
		listData.value = null;
		listError.value = listError.value || 'Could not load the list.';
		listBusy.value = false;
	});
}

// page 1 with no filter is the overview's own list; everything else is read from get_waiting
const fromOverview = computed(() => legacy.value || (page.value === 0 && !filtered.value));
const rows = computed(() => (fromOverview.value ? props.rows : listData.value?.rows || []));
const failed = computed(() => (!fromOverview.value && listError.value ? listError.value : ''));
const allWaiting = computed(() => (legacy.value ? props.rows.length : fromOverview.value ? props.total : listData.value?.all ?? props.total));
const shownTotal = computed(() => (fromOverview.value ? allWaiting.value : listData.value?.total ?? 0));
const sub = computed(() => waitingSub(shownTotal.value, allWaiting.value, filtered.value));

watch(typed, (value) => {
	clearTimeout(timer);
	timer = setTimeout(() => (filters.q = value), SEARCH_WAIT_MS);
});
// a filter change goes back to page 1
watch(
	() => JSON.stringify(params.value),
	() => {
		page.value = 0;
		if (filtered.value) load();
	},
);
onBeforeUnmount(() => clearTimeout(timer));

function go(n) {
	page.value = n;
	if (n > 0 || filtered.value) load();
}
function clear() {
	clearTimeout(timer);
	typed.value = '';
	Object.assign(filters, { q: '', kind: '', target_type: '', source_type: '' });
	page.value = 0;
}

const asking = ref(false);
const action = ref('approve');
const asked = ref(0);
const reason = ref('');
const busy = ref(false);
const refused = ref('');
const confirm = computed(() => bulkAsk(action.value, asked.value));

function ask(what) {
	action.value = what;
	asked.value = shownTotal.value;
	reason.value = '';
	refused.value = '';
	asking.value = true;
}

async function run() {
	if (busy.value) return;
	busy.value = true;
	refused.value = '';
	const body = { expected: asked.value, ...params.value };
	if (action.value === 'reject') body.reason = reason.value.trim();
	try {
		const out = await call(`${API}.${action.value}_shown`, body);
		asking.value = false;
		done.value = bulkDone(out.status, out.done);
		clear();
		await props.reload();
	} catch (error) {
		// the server's own words (the list changed, over 500); then the page shows what is waiting now
		refused.value = errorOf(error);
		props.reload();
		if (!fromOverview.value) load();
	} finally {
		busy.value = false;
	}
}
</script>

<style scoped src="./watch-tower.css"></style>
<style scoped>
.hv-end {
	margin-inline-start: auto;
	display: flex;
	gap: 8px;
}
.hv-end .wt-btn:disabled {
	opacity: 0.45;
	cursor: default;
}
.hv-done {
	margin: 12px 16px 0;
	border: 1px solid #cfe9d9;
	background: #e7f4ec;
	color: #18794e;
	border-radius: 6px;
	padding: 8px 12px;
	font-size: 13px;
}
.hv-tools {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 8px;
	padding: 12px 16px;
	border-bottom: 1px solid #e9eaec;
}
.hv-tools input {
	grid-column: 1 / -1;
}
.hv-tools input,
.hv-tools select,
.hv-reason {
	border: 1px solid #dfe1e4;
	border-radius: 6px;
	padding: 4px 8px;
	font-size: 13.5px;
	background: #fff;
	min-width: 0;
}
.hv-reason {
	display: block;
	width: 100%;
	margin-top: 12px;
}
.hv-tools input:focus-visible,
.hv-tools select:focus-visible,
.hv-reason:focus-visible {
	outline: 2px solid #1a73e8;
	outline-offset: 1px;
}
/* the label column is a fixed 64 px so the titles line up */
.hv-li {
	display: grid;
	grid-template-columns: 64px minmax(0, 1fr) auto;
}
.hv-li .badge {
	justify-self: start;
}
</style>
