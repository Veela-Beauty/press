<!-- Watch Tower, Harvest (prototype PRS-SP-36, plan ~/docs/plans/2026-12-05-harvest-part1-plan.md): what waits for
the owner's approval. Data from sanad_ai_control_center.harvest.api.get_overview (Platform Admin, GET). Shows the cards
that have data today; repeat mistakes, PCs on the latest skills, tokens and the team come with parts 2 and 3. -->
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
				<div class="grid grid-cols-2 gap-3 md:grid-cols-5">
					<div class="h-24 animate-pulse rounded-lg bg-gray-100" />
					<div class="h-24 animate-pulse rounded-lg bg-gray-100" />
				</div>
				<div class="grid gap-4 lg:grid-cols-5">
					<div class="h-72 animate-pulse rounded-lg bg-gray-100 lg:col-span-3" />
					<div class="h-72 animate-pulse rounded-lg bg-gray-100 lg:col-span-2" />
				</div>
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
					<WtTile v-if="data.days" label="New lessons, last 24 h" :value="data.new_24h" :compare="versusText(data.previous_24h)" />
				</div>

				<div class="grid gap-4 lg:grid-cols-5">
					<section v-if="data.days" class="wt-card lg:col-span-3">
						<div class="wt-card-h">
							<h3>New lessons per day</h3>
							<span class="sub">last 30 days, by where they came from</span>
						</div>
						<WtStackedBars :days="data.days" :layers="layers" label="New lessons per day by source" />
						<div class="wt-legend">
							<span v-for="l in layers" :key="l.name"><i :style="{ background: l.color }" />{{ l.name }}</span>
						</div>
					</section>

					<section class="wt-card flex flex-col lg:col-span-2" :class="{ 'lg:col-start-4': !data.days }">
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
				</div>

				<div v-if="data.days" class="grid gap-4 lg:grid-cols-5">
					<section class="wt-card lg:col-span-2 lg:col-start-4">
						<div class="wt-card-h">
							<h3>Where approved lessons went</h3>
							<span class="sub">last 30 days</span>
						</div>
						<div v-if="!anyWent(data.went)" class="p-8 text-center text-base text-gray-600">
							Nothing approved in the last 30 days.
						</div>
						<div v-for="r in anyWent(data.went) ? wentRows(data.went) : []" :key="r.title" class="hv-went">
							<b>{{ r.title }}</b><span>{{ r.what }}</span><span>{{ r.where }}</span>
						</div>
					</section>
				</div>
			</template>
		</div>
	</div>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { createResource } from 'frappe-ui';
import WtStackedBars from './WtStackedBars.vue';
import WtTile from './WtTile.vue';
import { ageText, anyWent, errorOf, oldestText, sourceLayers, versusText, wentRows } from './harvest';

const route = useRoute();
const router = useRouter();
// GET: the method answers GET only; frappe-ui posts by default, which Frappe refuses
const resource = createResource({ url: 'sanad_ai_control_center.harvest.api.get_overview', method: 'GET', auto: true });
const data = computed(() => resource.data);
const layers = computed(() => sourceLayers(data.value?.per_day));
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
.hv-went { display: grid; grid-template-columns: 1fr auto auto; gap: 16px; align-items: baseline;
	padding: 12px 16px; border-bottom: 1px solid #e9eaec; }
.hv-went:last-child { border-bottom: 0; }
.hv-went span { color: #6b737b; font-size: 13px; }
</style>
