<!-- Watch Tower, Harvest, All skills (prototype PRS-SP-36, view "All skills"; plan docs/plans/2026-12-05-harvest-part1d-all-skills-plan.md):
every skill with its version, score, weakest part, lessons waiting and where it lives. Data from
sanad_ai_control_center.harvest.api.get_skills (owner only, GET); the filter, the sort and the pages of 20 are done here. -->
<template>
	<div class="flex h-full flex-col">
		<div class="sticky top-0 z-10 shrink-0">
			<Header>
				<Breadcrumbs
					:items="[
						{ label: 'Watch Tower', route: '/watch-tower/overview' },
						{ label: 'Harvest', route: '/watch-tower/harvest' },
						{ label: 'Skills', route: '/watch-tower/harvest/skills' },
					]"
				/>
			</Header>
		</div>

		<div class="space-y-4 p-5">
			<div v-if="resource.loading && !data" class="h-96 animate-pulse rounded-lg bg-gray-100" />
			<div v-else-if="resource.error" class="rounded-lg border p-8 text-center text-base text-gray-700">
				<p class="font-medium text-gray-900">Could not load the skills</p>
				<p class="mt-1">{{ errorOf(resource.error) }}</p>
				<button class="wt-btn mt-3" type="button" @click="resource.reload()">Try again</button>
			</div>

			<section v-else-if="data" class="wt-card">
				<div class="wt-card-h">
					<h3>Skills</h3>
					<span v-if="readAgo" class="sub">{{ readAgo }}</span>
					<span class="sub">{{ view.total }} skills · the score is the audit on each skill's page, 100 in all</span>
				</div>
				<p v-if="!data.repo_read" class="hs-note">
					The skills repo could not be read just now, so only the skills on the PCs are listed. Try again in a minute.
				</p>
				<div class="hs-filters">
					<button
						v-for="f in SKILL_FILTERS"
						:key="f.key"
						type="button"
						class="wt-btn"
						:class="{ 'hs-on': skillsView.filter === f.key }"
						:aria-pressed="skillsView.filter === f.key"
						@click="setFilter(f.key)"
					>
						{{ f.label }} <span class="hs-m">{{ data.counts[f.key] }}</span>
					</button>
				</div>

				<div v-if="!view.rows.length" class="p-8 text-center text-base text-gray-600">
					{{ data.skills.length ? 'No skills match this filter.' : 'No skills to list yet.' }}
				</div>
				<table v-else class="hs-table">
					<thead>
						<tr>
							<th
								v-for="col in SKILL_COLUMNS"
								:key="col.label"
								scope="col"
								:class="{ r: col.right, 'hs-wide': col.wide }"
								:aria-sort="col.sort ? ariaSort(col.sort) : undefined"
							>
								<button v-if="col.sort" type="button" class="hs-sort" :class="{ on: skillsView.sort === col.sort }" @click="setSort(col.sort)">
									{{ col.label }}<span v-if="skillsView.sort === col.sort" class="hs-m hs-gap">{{ SKILL_SORTS[col.sort].how }}</span>
								</button>
								<template v-else>{{ col.label }}</template>
							</th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="row in view.rows" :key="row.name">
							<td>
								<router-link
									v-if="hasPage(row)"
									class="mono hs-link"
									:to="{ name: 'Watch Tower Harvest Skill', params: { skill: row.name }, query: { from: 'skills' } }"
								>{{ row.name }}</router-link>
								<span v-else class="mono">{{ row.name }}</span>
								<span class="hs-under">{{ row.weakest }}{{ row.weakest ? ' · ' : '' }}{{ placesText(row) }}</span>
							</td>
							<td>{{ versionText(row) }}<span v-if="row.changed" class="hs-m"> · {{ dayLabel(row.changed) }}</span></td>
							<td class="r">
								<span class="hs-bar"><i :style="{ width: barWidth(row.score) + '%' }" /></span><b>{{ row.score }}</b>
								<span class="hs-lowslot"><span v-if="row.low_score" class="badge b-amber">Low</span></span>
							</td>
							<td class="hs-wide">
								{{ weakestParts(row.weakest).part }} <span class="hs-m">{{ weakestParts(row.weakest).fraction }}</span>
							</td>
							<td class="r"><span v-if="row.waiting" class="badge b-amber">{{ row.waiting }} waiting</span></td>
							<td class="hs-wide">
								<span v-for="(place, i) in row.lives_in" :key="place.where + place.branch">{{ i ? ', ' : '' }}{{ placeParts(place).text }}<span v-if="placeParts(place).note" class="hs-m hs-gap" :class="{ mono: placeParts(place).branch }">{{ placeParts(place).note }}</span></span>
							</td>
						</tr>
					</tbody>
				</table>
				<WtPager :page="view.page" :total="view.total" :size="SKILLS_PAGE_SIZE" @go="skillsView.page = $event" />
			</section>
		</div>
	</div>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { createResource } from 'frappe-ui';
import WtPager from './WtPager.vue';
import { errorOf, minutesAgoText, readAgoText } from './harvest';
import {
	SKILL_COLUMNS,
	SKILL_FILTERS,
	SKILL_SORTS,
	SKILLS_PAGE_SIZE,
	applyFilterQuery,
	barWidth,
	dayLabel,
	hasPage,
	placeParts,
	placesText,
	setFilter,
	setSort,
	skillsPage,
	skillsView,
	versionText,
	weakestParts,
} from './harvest-skills';

// The Harvest number cards open this list as ?filter=below_80 or ?filter=outside; once applied the filter leaves the
// address, so Back from a skill does not undo a filter chosen later.
const route = useRoute();
const router = useRouter();
if (applyFilterQuery(route.query.filter)) router.replace({ name: route.name, query: {} });

// GET: the method answers GET only; frappe-ui posts by default, which Frappe refuses
const resource = createResource({ url: 'sanad_ai_control_center.harvest.api.get_skills', method: 'GET', auto: true });
const data = computed(() => resource.data);
const readAgo = computed(() =>
	typeof data.value?.read_minutes_ago === 'number'
		? minutesAgoText(data.value.read_minutes_ago)
		: readAgoText(data.value?.read_at, data.value?.as_of),
);
const view = computed(() => skillsPage(data.value?.skills, { ...skillsView, repoRead: data.value?.repo_read }));
const ariaSort = (key) => (skillsView.sort === key ? SKILL_SORTS[key].direction : 'none');
</script>

<style scoped src="./watch-tower.css"></style>
<style scoped>
.hs-note {
	margin: 0;
	padding: 8px 16px;
	background: #fdf3d6;
	color: #8a5a00;
	border-bottom: 1px solid #e9eaec;
}
.hs-filters {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	padding: 12px 16px;
	border-bottom: 1px solid #e9eaec;
}
.hs-on,
.hs-on:hover {
	background: #1a5f7a;
	border-color: #1a5f7a;
	color: #fff;
}
.hs-m {
	color: #7c838b;
	font-size: 13px;
}
.hs-gap {
	margin-inline-start: 6px;
}
.hs-on .hs-m {
	color: #d6e8ee;
}
.hs-table {
	width: 100%;
	border-collapse: collapse;
}
.hs-table th {
	text-align: start;
	color: #7c838b;
	font-weight: 500;
	font-size: 13px;
	padding: 8px 16px;
	border-bottom: 1px solid #e9eaec;
}
.hs-table td {
	padding: 8px 16px;
	border-bottom: 1px solid #e9eaec;
	vertical-align: baseline;
}
.hs-table .r {
	text-align: end;
}
.hs-sort {
	border: 0;
	background: none;
	padding: 0;
	font: inherit;
	color: inherit;
	cursor: pointer;
}
.hs-sort.on {
	color: #1f2328;
	font-weight: 600;
}
.hs-sort:focus-visible,
.hs-link:focus-visible {
	outline: 2px solid #1a73e8;
	outline-offset: 2px;
}
.hs-link {
	text-decoration: underline;
	color: #1c2024;
}
.hs-bar {
	display: inline-block;
	width: 64px;
	height: 6px;
	background: #eef0f2;
	border-radius: 3px;
	margin-inline-end: 8px;
	vertical-align: middle;
	overflow: hidden;
}
.hs-bar i {
	display: block;
	height: 100%;
	background: #5b6b7b;
}
.hs-lowslot {
	display: inline-block;
	width: 52px;
	text-align: end;
}
.hs-under {
	display: none;
}
@media (max-width: 1023px) {
	.hs-wide {
		display: none;
	}
	.hs-under {
		display: block;
		color: #7c838b;
		font-size: 13px;
	}
}
</style>
