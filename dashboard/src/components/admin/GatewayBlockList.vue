<!-- Admin Panel, Security tab: IPs blocked at the team AI gateway, with Unblock (prototype PRS-SP-38).
Data from sanad_ai_control_center.gateway.blocklist_api (Platform Admin). An unblock is applied by a timer on the
gateway host within a minute, so after one we reload every 15 s for at most 3 minutes. -->
<template>
	<section class="rounded-lg border border-gray-200 bg-white" data-testid="gateway-blocklist">
		<div class="flex items-baseline gap-3 border-b border-gray-200 px-4 py-3">
			<h3 class="text-sm font-semibold text-gray-900">Blocked IPs</h3>
			<span v-if="data" class="text-xs text-gray-500">{{ subText(rows.length) }}</span>
		</div>

		<div v-if="resource.loading && !data" class="space-y-2 p-4" data-testid="blocklist-skeleton">
			<div class="h-8 animate-pulse rounded-md bg-gray-100" />
			<div class="h-8 animate-pulse rounded-md bg-gray-100" />
			<div class="h-8 animate-pulse rounded-md bg-gray-100" />
		</div>

		<div v-else-if="resource.error && !data" class="p-8 text-center text-sm text-gray-700" role="alert">
			<p class="font-medium text-gray-900">Could not load the block list</p>
			<p class="mt-1">{{ errorOf(resource.error) }}</p>
			<Button class="mt-3" @click="resource.reload()">Try again</Button>
		</div>

		<template v-else-if="data">
			<p v-if="done" class="mx-4 mt-3 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800" role="status">{{ done }}</p>
			<p v-if="failedChange" class="mx-4 mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
				{{ failText(data.status) }}
			</p>
			<p v-if="resource.error" class="mx-4 mt-3 flex items-center gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
				<span>Could not refresh the list. {{ errorOf(resource.error) }}</span>
				<Button size="sm" @click="resource.reload()">Try again</Button>
			</p>

			<p v-if="!rows.length" class="px-4 py-6 text-sm text-gray-600">No IP is blocked.</p>
			<table v-else class="mt-3 w-full text-sm">
				<thead>
					<tr class="border-b border-gray-200 text-left text-xs font-medium text-gray-500">
						<th scope="col" class="px-4 py-2">IP</th>
						<th scope="col" class="px-4 py-2">Why</th>
						<th scope="col" class="px-4 py-2">Blocked on</th>
						<th scope="col" class="px-4 py-2"><span class="sr-only">Action</span></th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="r in rows" :key="r.ip" class="border-b border-gray-100 last:border-b-0">
						<td class="px-4 py-2 font-mono">{{ r.ip }}</td>
						<td class="px-4 py-2">{{ r.why }}</td>
						<td class="px-4 py-2 text-gray-700">{{ r.when }}</td>
						<td class="px-4 py-2 text-right">
							<span v-if="r.pending" class="inline-block rounded-md bg-gray-100 px-2 py-0.5 text-xs text-gray-600">{{ waitedOut ? 'Still waiting. Reload to check.' : 'Unblocking, within a minute' }}</span>
							<Button v-else size="sm" :disabled="anyPending" @click="ask(r.ip)">Unblock</Button>
						</td>
					</tr>
				</tbody>
			</table>
		</template>

		<Dialog v-model="show" :options="{ title: `Unblock ${target}?`, size: 'md' }">
			<template #body-content>
				<p class="text-sm text-gray-600">It can reach the gateway again within a minute. It still needs a valid key to get an answer.</p>
			</template>
			<template #actions>
				<Button @click="show = false">Cancel</Button>
				<Button variant="solid" :loading="busy" @click="confirm">Unblock</Button>
			</template>
		</Dialog>
	</section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue';
import { Button, Dialog, call, createResource } from 'frappe-ui';
import { toast } from 'vue-sonner';
import { appliedIps, errorOf, failText, failed, gaveUp, POLL_MS, rowsOf, shouldPoll, subText } from './gateway-blocklist';

const API = 'sanad_ai_control_center.gateway.blocklist_api';
const show = ref(false);
const target = ref('');
const busy = ref(false);
const done = ref('');
const waitedOut = ref(false);
let waiting = [];
let since = 0;
let timer = null;
let unmounted = false;

// GET: the method answers GET only; frappe-ui posts by default, which Frappe refuses
const resource = createResource({
	url: `${API}.get_block_list`,
	method: 'GET',
	auto: true,
	onSuccess: afterLoad,
	onError: afterError,
});
const data = computed(() => resource.data);
const rows = computed(() => rowsOf(data.value));
const anyPending = computed(() => rows.value.some((r) => r.pending));
const failedChange = computed(() => failed(data.value?.status));

// Keep polling until the three minutes end, also after a failed read; then mark what is still waiting.
function settle(d) {
	clearTimeout(timer);
	const state = { data: d, waiting, since, now: Date.now() };
	if (shouldPoll(state)) timer = setTimeout(poll, POLL_MS);
	waitedOut.value = gaveUp(state);
}

function poll() {
	if (!unmounted) resource.reload();
}

function afterError() {
	if (!unmounted) settle(resource.data);
}

function afterLoad(d) {
	if (unmounted) return;
	const applied = appliedIps(waiting, d);
	if (applied.length) {
		done.value = applied.map((ip) => `${ip} is unblocked.`).join(' ');
		waiting = waiting.filter((ip) => !applied.includes(ip));
	}
	if (!waiting.length && (d?.pending || []).length && !since) since = Date.now();
	if (!waiting.length && !(d?.pending || []).length) since = 0;
	settle(d);
}

function ask(ip) {
	target.value = ip;
	show.value = true;
}

async function confirm() {
	busy.value = true;
	try {
		await call(`${API}.unblock`, { ip: target.value });
		if (unmounted) return;
		waiting = [...waiting, target.value];
		since = Date.now();
		done.value = '';
		waitedOut.value = false;
		show.value = false;
		resource.reload();
	} catch (e) {
		toast.error(errorOf(e));
	} finally {
		busy.value = false;
	}
}

onBeforeUnmount(() => {
	unmounted = true;
	clearTimeout(timer);
});
</script>
