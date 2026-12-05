<!-- Watch Tower, Harvest, one item (prototype PRS-SP-36): read the proposed change, then Approve, or Reject with a
reason. After a decision the next waiting item opens by itself; with none left, the Harvest page. -->
<template>
	<div class="flex h-full flex-col">
		<div class="sticky top-0 z-10 shrink-0">
			<Header>
				<Breadcrumbs
					:items="[
						{ label: 'Watch Tower', route: '/watch-tower/overview' },
						{ label: 'Harvest', route: '/watch-tower/harvest' },
						{ label: item?.title || name, route: `/watch-tower/harvest/${name}` },
					]"
				/>
			</Header>
		</div>

		<div class="space-y-4 p-5">
			<p v-if="done" class="hv-done">{{ done }}</p>
			<div v-if="resource.loading && !item" class="h-72 animate-pulse rounded-lg bg-gray-100" />
			<div v-else-if="resource.error" class="rounded-lg border p-8 text-center text-base text-gray-700">
				<p class="font-medium text-gray-900">Could not load this item</p>
				<p class="mt-1">{{ errorOf(resource.error) }}</p>
				<button class="wt-btn mt-3" type="button" @click="resource.reload()">Try again</button>
			</div>

			<section v-else-if="item" class="wt-card">
				<div class="wt-card-h hv-head">
					<h3>{{ item.title }}</h3>
					<span class="sub">{{ item.position ? `${item.position} of ${item.waiting_total} waiting` : item.status }}</span>
					<span v-if="item.status === 'Proposed' && !rejecting" class="ml-auto flex gap-2">
						<button class="wt-btn" type="button" :disabled="busy || resource.loading" @click="startReject">Reject</button>
						<button class="wt-btn hv-primary" type="button" :disabled="busy || resource.loading" @click="decide('approve')">Approve</button>
					</span>
				</div>

				<div v-if="rejecting" class="flex flex-wrap gap-2 px-4 pt-4">
					<input
						ref="reasonInput"
						v-model="reason"
						class="hv-input"
						aria-label="Reason"
						placeholder="Why not"
						maxlength="500"
						@keydown.enter="reason.trim() && !resource.loading && decide('reject')"
					/>
					<button class="wt-btn hv-red" type="button" :disabled="busy || resource.loading || !reason.trim()" @click="decide('reject')">Reject</button>
					<button class="wt-btn" type="button" :disabled="busy || resource.loading" @click="rejecting = false">Cancel</button>
				</div>
				<p v-if="failed" class="px-4 pt-3 text-base text-red-700">{{ failed }}</p>

				<div class="p-4">
					<dl class="hv-facts">
						<div><dt>Kind</dt><dd>{{ item.kind }}</dd></div>
						<div><dt>Source</dt><dd>{{ item.source_label || item.source_type }}</dd></div>
						<div><dt>Goes to</dt><dd>
							{{ item.target_type }}:
							<router-link
								v-if="item.target_type === 'Skill'"
								:to="{ name: 'Watch Tower Harvest Skill', params: { skill: item.target_name } }"
								class="mono underline"
							>{{ item.target_name }}</router-link>
							<span v-else class="mono">{{ item.target_name }}</span>
						</dd></div>
						<div><dt>Seen</dt><dd>{{ seenText(item) }}</dd></div>
					</dl>
					<p class="hv-lbl">What happened</p>
					<p class="mb-4 text-base">{{ item.story }}</p>
					<p class="hv-lbl">Proposed change</p>
					<div class="hv-diff mono">
						<div v-if="item.change_file" class="file">{{ item.change_file }}</div>
						<div v-for="(line, i) in diffLines(item.change)" :key="i" class="l" :class="line.kind">{{ line.text }}</div>
					</div>
					<p v-if="item.reject_reason" class="mt-4 text-base text-gray-700">Rejected: {{ item.reject_reason }}</p>
				</div>
			</section>
		</div>
	</div>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { call, createResource } from 'frappe-ui';
import { diffLines, errorOf, seenText } from './harvest';

const props = defineProps({ name: { type: String, required: true } });
const route = useRoute();
const router = useRouter();
const resource = createResource({
	url: 'sanad_ai_control_center.harvest.api.get_item',
	method: 'GET',
	makeParams: () => ({ name: props.name }),
	auto: true,
});
const item = computed(() => (resource.data?.name === props.name ? resource.data : null));
const done = computed(() => route.query.done || '');
const rejecting = ref(false);
const reason = ref('');
const busy = ref(false);
const failed = ref('');
const reasonInput = ref(null);

function startReject() {
	rejecting.value = true;
	nextTick(() => reasonInput.value?.focus());
}

watch(
	() => props.name,
	() => {
		rejecting.value = false;
		reason.value = '';
		failed.value = '';
		resource.reload();
	},
);

async function decide(action) {
	if (busy.value || resource.loading || !item.value) return;
	const title = item.value.title;
	busy.value = true;
	failed.value = '';
	try {
		const params = action === 'reject' ? { name: props.name, reason: reason.value } : { name: props.name };
		const out = await call(`sanad_ai_control_center.harvest.api.${action}`, params);
		const query = { done: `${out.status}: ${title}.` };
		if (out.next) router.replace({ name: 'Watch Tower Harvest Item', params: { name: out.next }, query });
		else router.replace({ name: 'Watch Tower Harvest', query });
	} catch (error) {
		failed.value = errorOf(error);
	} finally {
		busy.value = false;
	}
}
</script>

<style scoped src="./watch-tower.css"></style>
<style scoped>
.wt-btn:disabled { opacity: 0.5; cursor: default; }
.hv-done { border: 1px solid #cfe9d9; background: #e7f4ec; color: #18794e; border-radius: 6px; padding: 8px 16px; }
.hv-primary { background: #1a5f7a; border-color: #1a5f7a; color: #fff; }
.hv-red { background: #fbe9e7; border-color: #fbe9e7; color: #c0392b; }
.hv-input { flex: 1; min-width: 200px; border: 1px solid #dfe1e4; border-radius: 6px; padding: 4px 8px; line-height: 20px; }
/* Narrow or zoomed windows: the header wraps the buttons under the title, the facts take as many columns as fit,
   and long names wrap instead of pushing the card past the screen (owner's picture, 5 Dec). */
.hv-head { flex-wrap: wrap; row-gap: 8px; }
.hv-head h3 { min-width: 0; overflow-wrap: anywhere; }
.hv-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px 24px; margin: 0 0 16px; }
.hv-facts > div { min-width: 0; }
.hv-facts dt, .hv-lbl { color: #7c838b; font-size: 12.5px; margin: 0 0 4px; }
.hv-facts dd { margin: 0; overflow-wrap: anywhere; }
.hv-diff { border: 1px solid #e9eaec; border-radius: 6px; overflow: hidden; }
.hv-diff .file { background: #f8f9fa; border-bottom: 1px solid #e9eaec; padding: 4px 16px; color: #525a64; overflow-wrap: anywhere; }
.hv-diff .l { padding: 4px 16px; white-space: pre-wrap; overflow-wrap: anywhere; }
.hv-diff .add { background: #e7f4ec; }
.hv-diff .del { background: #fbe9e7; }
.hv-diff .ctx { color: #7c838b; }
</style>
