<template>
	<div>
		<div class="mb-5 flex">
			<button
				v-for="t in tabs"
				:key="t.id"
				type="button"
				:class="tabClass(tab === t.id)"
				:aria-pressed="tab === t.id"
				@click="tab = t.id"
			>{{ t.label }}</button>
		</div>
		<AiInsights v-if="tab === 'insights'" />
		<AiUsageCost v-else-if="tab === 'cost'" />
		<AiGovernance v-else-if="tab === 'gov'" @edit-rules="$emit('edit-rules')" />
		<AiGatewayOps v-else-if="tab === 'ops'" />
	</div>
</template>

<script>
import AiInsights from './AiInsights.vue';
import AiUsageCost from './AiUsageCost.vue';
import AiGovernance from './AiGovernance.vue';
import AiGatewayOps from './AiGatewayOps.vue';
import { tabClass } from '../_shared/tabClasses.js';

export default {
	name: 'AnalyticsGovernance',
	components: { AiInsights, AiUsageCost, AiGovernance, AiGatewayOps },
	emits: ['edit-rules'],
	data() {
		return {
			tab: 'insights',
			tabs: [
				{ id: 'insights', label: 'Insights' },
				{ id: 'cost', label: 'Usage & Cost' },
				{ id: 'gov', label: 'Governance' },
				{ id: 'ops', label: 'Gateway Ops' },
			],
		};
	},
	methods: { tabClass },
};
</script>
