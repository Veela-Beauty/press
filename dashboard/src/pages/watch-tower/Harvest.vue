<!-- Watch Tower, Harvest (prototype PRS-SP-36, plan ~/docs/plans/2026-12-05-harvest-part1-plan.md): what waits for
the owner's approval. Data from sanad_ai_control_center.harvest.api.get_overview (Platform Admin, GET). Shows the cards
that have data today; repeat mistakes, the team and releases come from part 2a (each behind its key, so an older
server still renders), PCs on the latest skills and tokens come with part 3. -->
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
					<div v-for="n in 5" :key="n" class="h-24 animate-pulse rounded-lg bg-gray-100" />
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
				<div class="hv-numbers grid grid-cols-2 gap-3 md:grid-cols-5">
					<WtTile
						label="Waiting for you"
						:value="waiting"
						:compare="tileOldest(data)"
						:flag="waiting ? { kind: 'amber', text: 'Needs review' } : null"
						:link="waiting > 0 && data.waiting.length > 0"
						@open="open(data.waiting[0].name)"
					/>
					<WtTile v-if="data.days" label="New lessons, last 24 h" :value="data.new_24h" :compare="versusText(data.previous_24h)" />
					<WtTile
						v-if="data.repeats"
						label="Repeat mistakes this week, so far"
						:value="data.repeats.this_week"
						:compare="repeatVs.text"
						:tone="repeatVs.tone"
					/>
					<template v-if="skillsState === 'ready'">
						<WtTile
							label="Skills below 80"
							:value="cards.below80"
							:compare="`of ${cards.of} · lowest first`"
							:flag="cards.belowSixty ? { kind: 'amber', text: `${cards.belowSixty} below 60` } : null"
							link
							@open="openSkills('below_80')"
						/>
						<WtTile
							label="Not in the skills repo"
							:value="cards.outside"
							:compare="`${cards.pcOnly} on this PC only`"
							link
							@open="openSkills('outside')"
						/>
					</template>
					<template v-else-if="skillsState === 'error'">
						<WtTile label="Skills below 80" compare="Could not be read just now" />
						<WtTile label="Not in the skills repo" compare="Could not be read just now" />
					</template>
					<template v-else>
						<div class="h-24 animate-pulse rounded-lg bg-gray-100" />
						<div class="h-24 animate-pulse rounded-lg bg-gray-100" />
					</template>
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

					<HarvestWaiting
						class="lg:col-span-2"
						:class="{ 'lg:col-start-4': !data.days }"
						:rows="data.waiting"
						:total="data.waiting_total ?? null"
						:reload="reloadOverview"
						@open="open"
					/>
				</div>

				<div v-if="data.days || data.repeats" class="grid gap-4 lg:grid-cols-5">
					<section v-if="data.repeats" class="wt-card lg:col-span-3">
						<div class="wt-card-h">
							<h3>Repeat mistakes per week</h3>
							<span class="sub">the whole team, last 8 full weeks · lower is better</span>
						</div>
						<WtStackedBars
							v-if="anyRepeats(data.repeats)"
							:days="data.repeats.weeks"
							:layers="repeatLayers(data.repeats)"
							:height="190"
							:label-step="1"
							label="Repeat mistakes per week, last 8 full weeks"
						/>
						<div v-else class="p-8 text-center text-base text-gray-600">No repeat mistakes in the last 8 full weeks.</div>
					</section>

					<section v-if="data.days" class="wt-card lg:col-span-2" :class="{ 'lg:col-start-4': !data.repeats }">
						<div class="wt-card-h">
							<h3>Where approved lessons went</h3>
							<span class="sub">last 30 days</span>
							<router-link class="wt-btn hv-all" :to="{ name: 'Watch Tower Harvest Skills' }">All skills</router-link>
						</div>
						<div v-if="!anyWent(data.went)" class="p-8 text-center text-base text-gray-600">
							Nothing approved in the last 30 days.
						</div>
						<div v-for="r in anyWent(data.went) ? wentRows(data.went) : []" :key="r.title" class="hv-went">
							<b>{{ r.title }}</b><span>{{ r.what }}</span><span>{{ r.where }}</span><span v-if="r.releases">{{ r.releases }}</span>
						</div>
					</section>
				</div>

				<section v-if="data.team" class="wt-card">
					<div class="wt-card-h">
						<h3>The team</h3>
						<span class="sub">what each person gave the team, last 30 days · their own repeated mistakes stay private to them</span>
					</div>
					<div v-if="!data.team.length" class="p-8 text-center text-base text-gray-600">
						No lessons with a person in the last 30 days.
					</div>
					<table v-else class="hv-team">
						<thead>
							<tr><th scope="col">Person</th><th scope="col" class="r">Lessons shared</th><th scope="col" class="r">Approved</th><th v-if="hasTokens(data.team)" scope="col" class="r">Tokens</th></tr>
						</thead>
						<tbody>
							<tr v-for="t in teamPage(data.team, teamAt)" :key="t.person">
								<td><b>{{ t.person }}</b></td><td class="r">{{ t.shared }}</td><td class="r">{{ t.approved }}</td><td v-if="hasTokens(data.team)" class="r">{{ tokensText(t.tokens) }}</td>
							</tr>
						</tbody>
					</table>
					<WtPager v-if="data.team.length > TEAM_ROWS" :page="teamAt" :total="data.team.length" :size="TEAM_ROWS" @go="teamAt = $event" />
				</section>
			</template>
		</div>
	</div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { createResource } from 'frappe-ui';
import WtStackedBars from './WtStackedBars.vue';
import WtPager from './WtPager.vue';
import WtTile from './WtTile.vue';
import HarvestWaiting from './HarvestWaiting.vue';
import { versus } from './shared';
import { skillCards } from './harvest-skills';
import { anyRepeats, anyWent, errorOf, hasTokens, repeatLayers, sourceLayers, TEAM_ROWS, teamPage, tileOldest, tokensText, versusText, waitingTotal, wentRows } from './harvest';

const route = useRoute();
const router = useRouter();
// GET: the method answers GET only; frappe-ui posts by default, which Frappe refuses
const resource = createResource({ url: 'sanad_ai_control_center.harvest.api.get_overview', method: 'GET', auto: true });
const data = computed(() => resource.data);
// The Skills cards read All skills' own call, apart from the overview: its first GitHub read can take about 15 s and
// must not hold this page. A failed read shows as the cards' error line; the overview's own error box covers a refusal.
const skills = createResource({ url: 'sanad_ai_control_center.harvest.api.get_skills', method: 'GET', auto: true });
const skillsState = computed(() => (skills.error ? 'error' : skills.data ? 'ready' : 'loading'));
const cards = computed(() => skillCards(skills.data));
const openSkills = (filter) => router.push({ name: 'Watch Tower Harvest Skills', query: { filter } });
const waiting = computed(() => (data.value ? waitingTotal(data.value) : 0));
const reloadOverview = () => resource.reload();
const layers = computed(() => sourceLayers(data.value?.per_day));
const repeatVs = computed(() => {
	const r = data.value?.repeats;
	return r ? versus(r.this_week, r.last_week, 'last week') : { text: '', tone: '' };
});
const teamAt = ref(0);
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
.hv-all { margin-inline-start: auto; }
.hv-went { display: grid; grid-template-columns: 1fr auto auto auto; gap: 16px; align-items: baseline;
	padding: 12px 16px; border-bottom: 1px solid #e9eaec; }
.hv-went:last-child { border-bottom: 0; }
.hv-went span { color: #6b737b; font-size: 13px; }
.hv-team { width: 100%; border-collapse: collapse; }
.hv-team th { text-align: start; color: #7c838b; font-weight: 500; font-size: 13px; padding: 8px 16px; border-bottom: 1px solid #e9eaec; }
.hv-team td { padding: 8px 16px; border-bottom: 1px solid #e9eaec; }
.hv-team td b { font-weight: 600; }
.hv-team .r { text-align: end; }
</style>
