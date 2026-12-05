<!-- Watch Tower, Harvest, one skill (prototype PRS-SP-36, view "A skill"): the Sanad EOI audit radar now and with the
waiting change, and the skill's versions from the source skills repo. Use on the PCs and tokens come with part 3. -->
<template>
	<div class="flex h-full flex-col">
		<div class="sticky top-0 z-10 shrink-0">
			<Header>
				<Breadcrumbs
					:items="[
						{ label: 'Watch Tower', route: '/watch-tower/overview' },
						{ label: 'Harvest', route: harvestRoute },
						{ label: skill, route: `/watch-tower/harvest/skills/${skill}` },
					]"
				/>
			</Header>
		</div>

		<div class="space-y-4 p-5">
			<div v-if="resource.loading && !data" class="grid gap-4 lg:grid-cols-5">
				<div class="h-72 animate-pulse rounded-lg bg-gray-100 lg:col-span-3" />
			</div>
			<div v-else-if="resource.error" class="rounded-lg border p-8 text-center text-base text-gray-700">
				<p class="font-medium text-gray-900">Could not load this skill</p>
				<p class="mt-1">{{ errorOf(resource.error) }}</p>
				<button class="wt-btn mt-3" type="button" @click="resource.reload()">Try again</button>
			</div>

			<template v-else-if="data">
				<div class="grid gap-4 lg:grid-cols-5">
					<section class="wt-card lg:col-span-3">
						<div class="wt-card-h">
							<h3>Skill audit</h3>
							<span class="sub">five parts, 100 in all{{ data.audit_with ? ' · the waiting change dashed' : '' }}</span>
						</div>
						<div class="flex flex-wrap items-center gap-6 px-4 py-2">
							<WtRadar :parts="data.audit.parts" :with-parts="data.audit_with?.parts || null" :label="radarLabel" />
							<div>
								<p class="hv-lbl">Now</p>
								<p class="hv-score">{{ data.audit.score }}<span> / 100</span></p>
								<template v-if="data.audit_with">
									<p class="hv-lbl mt-4">With the waiting change (estimate)</p>
									<p class="hv-score hv-blue">{{ data.audit_with.score }}<span> / 100</span></p>
								</template>
								<p class="hv-lbl mt-4">Approved for this skill</p>
								<p>{{ data.approved }}</p>
								<p v-if="data.waiting.length" class="hv-lbl mt-4">Waiting for you</p>
								<p v-for="w in data.waiting" :key="w.name" class="mt-2">
									<router-link :to="{ name: 'Watch Tower Harvest Item', params: { name: w.name } }" class="underline">{{ w.title }}</router-link>
								</p>
							</div>
						</div>
					</section>
				</div>

				<section class="wt-card">
					<div class="wt-card-h">
						<h3>Versions</h3>
						<span class="sub">newest first, from the skills repo</span>
					</div>
					<div v-if="!data.versions.length" class="p-8 text-center text-base text-gray-600">No commits found for this skill.</div>
					<table v-else class="hv-table">
						<thead>
							<tr><th>Version</th><th>Date</th><th>What changed</th><th>Who</th><th><span class="sr-only">Diff</span></th></tr>
						</thead>
						<tbody>
							<tr v-for="v in data.versions" :key="v.sha">
								<td class="mono">{{ v.sha }}</td>
								<td>{{ v.date }}</td>
								<td>{{ v.message }}</td>
								<td>{{ v.author }}</td>
								<td class="text-right"><a class="wt-btn" :href="v.url" target="_blank" rel="noopener" :aria-label="`Diff of ${v.sha} on GitHub, opens in a new tab`">Diff</a></td>
							</tr>
						</tbody>
					</table>
				</section>
			</template>
		</div>
	</div>
</template>

<script setup>
import { computed, watch } from 'vue';
import { useRoute } from 'vue-router';
import { createResource } from 'frappe-ui';
import WtRadar from './WtRadar.vue';
import { errorOf } from './harvest';

const props = defineProps({ skill: { type: String, required: true } });
// opened from the All skills list: Harvest in the trail goes back to that list
const route = useRoute();
const harvestRoute = computed(() => (route.query.from === 'skills' ? '/watch-tower/harvest/skills' : '/watch-tower/harvest'));
const resource = createResource({
	url: 'sanad_ai_control_center.harvest.api.get_skill',
	method: 'GET',
	makeParams: () => ({ name: props.skill }),
	auto: true,
});
watch(() => props.skill, () => resource.reload());
const data = computed(() => (resource.data?.name === props.skill ? resource.data : null));
const radarLabel = computed(() => {
	const parts = (data.value?.audit?.parts || []).map((p) => `${p.name} ${p.value} of ${p.max}`);
	return `Skill audit of ${props.skill}: ${parts.join(', ')}`;
});
</script>

<style scoped src="./watch-tower.css"></style>
<style scoped>
.hv-lbl { color: #7c838b; font-size: 12.5px; margin: 0 0 4px; }
.hv-score { font-size: 25px; font-weight: 700; line-height: 1.1; }
.hv-score span { font-size: 14px; font-weight: 400; color: #7c838b; }
.hv-blue { color: #2a78d6; }
.hv-table { width: 100%; border-collapse: collapse; }
.hv-table th { text-align: start; color: #7c838b; font-weight: 500; font-size: 13px; padding: 8px 16px; border-bottom: 1px solid #e9eaec; }
.hv-table td { padding: 8px 16px; border-bottom: 1px solid #e9eaec; vertical-align: top; }
</style>
