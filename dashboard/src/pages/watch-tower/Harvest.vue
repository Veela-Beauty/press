<!-- Watch Tower, Harvest (prototype PRS-SP-36, plan ~/docs/plans/2026-12-05-harvest-part1-plan.md): what waits for
the owner's approval. Data from sanad_ai_control_center.harvest.api.get_overview (Platform Admin, GET). The charts,
tokens and team cards come with parts 2 to 4. -->
<template>
	<div class="flex h-full flex-col">
		<div class="sticky top-0 z-10 shrink-0">
			<Header>
				<Breadcrumbs
					:items="[
						{ label: 'Watch Tower', route: '/watch-tower/overview' },
						{ label: 'Harvest', route: '/watch-tower/harvest' },
					]"
				/>
			</Header>
		</div>

		<div class="space-y-4 p-5">
			<p v-if="done" class="hv-done">{{ done }}</p>

			<div v-if="resource.loading && !data" class="space-y-4">
				<div class="grid grid-cols-2 gap-3 md:grid-cols-5"><div class="h-24 animate-pulse rounded-lg bg-gray-100" /></div>
				<div class="h-72 animate-pulse rounded-lg bg-gray-100" />
			</div>

			<div v-else-if="resource.error" class="rounded-lg border p-8 text-center text-base text-gray-700">
				<p class="font-medium text-gray-900">Could not load Harvest</p>
				<p class="mt-1">{{ errorOf(resource.error) }}</p>
				<button class="wt-btn mt-3" type="button" @click="resource.reload()">Try again</button>
			</div>

			<template v-else-if="data">
				<div class="grid grid-cols-2 gap-3 md:grid-cols-5">
					<WtTile
						label="Waiting for you"
						:value="data.waiting.length"
						:compare="oldestText(data.waiting)"
						:flag="data.waiting.length ? { kind: 'amber', text: 'Needs review' } : null"
						:link="data.waiting.length > 0"
						@open="open(data.waiting[0].name)"
					/>
				</div>

				<section class="wt-card flex flex-col">
					<div class="wt-card-h">
						<h3>Waiting for you</h3>
						<span class="sub">oldest first · {{ data.waiting.length }} waiting</span>
					</div>
					<div v-if="!data.waiting.length" class="p-8 text-center text-base text-gray-600">Nothing waiting.</div>
					<button v-for="row in data.waiting" :key="row.name" class="wt-li" type="button" @click="open(row.name)">
						<span class="badge b-gray">{{ row.target_type }}</span>
						<span class="what"><b>{{ row.title }}</b></span>
						<span class="end">{{ ageText(row.age_hours) }}</span>
					</button>
				</section>
			</template>
		</div>
	</div>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { createResource } from 'frappe-ui';
import WtTile from './WtTile.vue';
import { ageText, errorOf, oldestText } from './harvest';

const route = useRoute();
const router = useRouter();
// GET: the method answers GET only; frappe-ui posts by default, which Frappe refuses
const resource = createResource({ url: 'sanad_ai_control_center.harvest.api.get_overview', method: 'GET', auto: true });
const data = computed(() => resource.data);
const done = computed(() => route.query.done || '');
const open = (name) => router.push({ name: 'Watch Tower Harvest Item', params: { name } });
</script>

<style scoped src="./watch-tower.css"></style>
<style scoped>
.hv-done {
	border: 1px solid #cfe9d9;
	background: #e7f4ec;
	color: #18794e;
	border-radius: 6px;
	padding: 8px 16px;
}
</style>
