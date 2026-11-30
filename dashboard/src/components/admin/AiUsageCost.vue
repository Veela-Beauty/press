<template>
	<div class="space-y-4">
		<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
			<div class="rounded-lg border border-gray-200 bg-white p-4">
				<p class="text-xs font-medium text-gray-500">Revenue (SAR)</p>
				<p class="mt-1 text-2xl font-bold">{{ fmtSar(revenueSar) }}</p>
				<p class="text-xs text-gray-400">{{ activeSeats }} active seats × SAR {{ fmtSar(sellPrice) }}</p>
			</div>
			<div class="rounded-lg border border-gray-200 bg-white p-4">
				<p class="text-xs font-medium text-gray-500">Margin (SAR)</p>
				<p class="mt-1 text-2xl font-bold" :class="marginSar >= 0 ? 'text-green-600' : 'text-red-600'">{{ fmtSar(marginSar) }}</p>
				<p class="text-xs text-gray-400">{{ marginPct }}% margin on spend</p>
			</div>
			<div class="rounded-lg border border-gray-200 bg-white p-4">
				<p class="text-xs font-medium text-gray-500">Tokens counted</p>
				<p class="mt-1 text-2xl font-bold">{{ fmtTokens(tokensCounted) }}</p>
				<p class="text-xs text-gray-400">cache reads left out</p>
			</div>
			<div class="rounded-lg border border-gray-200 bg-white p-4">
				<p class="text-xs font-medium text-gray-500">Notional cost</p>
				<p class="mt-1 text-2xl font-bold">{{ fmtUsd(notionalCost) }}</p>
				<p class="text-xs text-gray-400">subscription seats, API list price, not billed · spend {{ fmtUsd(spendPeriod) }}</p>
			</div>
		</div>

		<div class="rounded-lg border border-gray-200 bg-white p-4">
			<div class="mb-3 flex items-center justify-between">
				<h3 class="text-sm font-semibold">Usage by user</h3>
				<select v-model="period" class="rounded border border-gray-200 px-2 py-1 text-xs">
					<option value="today">Today</option>
					<option value="week">Last 7 days</option>
					<option value="month">This month</option>
				</select>
			</div>
			<div class="overflow-x-auto">
				<table class="w-full text-xs">
					<thead>
						<tr class="border-b border-gray-100 text-left text-gray-500">
							<th class="py-2 pr-3 font-medium">User</th>
							<th class="px-2 font-medium">Type</th>
							<th class="px-2 font-medium">Share of limit</th>
							<th class="px-2 text-right font-medium">Tokens</th>
							<th class="px-2 text-right font-medium">Spend</th>
							<th class="px-2 text-right font-medium">Notional</th>
						</tr>
					</thead>
					<tbody>
						<template v-if="loading">
							<tr v-for="n in 4" :key="'sk' + n" class="border-b border-gray-50">
								<td colspan="6" class="py-3"><div class="h-4 animate-pulse rounded bg-gray-100"></div></td>
							</tr>
						</template>
						<template v-else>
							<tr v-for="u in shownUsage" :key="u.provider + ':' + u.user" class="border-b border-gray-50">
								<td class="py-2.5 pr-3">
									<p class="whitespace-nowrap font-semibold text-gray-800">{{ u.user.split('@')[0] }}</p>
									<p class="whitespace-nowrap text-[11px] text-gray-400">{{ u.provider }}</p>
								</td>
								<td class="px-2">
									<span class="whitespace-nowrap rounded border border-gray-200 bg-gray-50 px-2 py-0.5 text-[11px] text-gray-600">{{ u.kind }}</span>
								</td>
								<td class="px-2">
									<div class="flex items-center gap-2">
										<div class="h-1.5 min-w-[120px] flex-1 rounded-full bg-gray-100">
											<div class="h-full rounded-full bg-gray-700" :style="{ width: shareWidth(u.pct) }"></div>
										</div>
										<span class="w-10 text-right text-gray-500">{{ shareText(u.pct) }}</span>
									</div>
								</td>
								<td class="px-2 text-right" :class="u.tokens ? '' : 'text-gray-400'">{{ fmtTokens(u.tokens) }}</td>
								<td class="px-2 text-right" :class="u.cost ? '' : 'text-gray-400'">{{ fmtUsd(u.cost) }}</td>
								<td class="px-2 text-right" :class="u.notional == null ? 'text-gray-400' : ''">{{ u.notional == null ? '-' : fmtUsd(u.notional) }}</td>
							</tr>
							<tr v-if="!userUsage.length">
								<td colspan="6" class="py-6 text-center text-gray-400">No seats yet.</td>
							</tr>
						</template>
					</tbody>
				</table>
			</div>
			<button
				v-if="userUsage.length > firstRows"
				class="mt-2 rounded border border-gray-200 bg-white px-3 py-1 text-xs text-gray-700 hover:bg-gray-50"
				@click="showAll = !showAll"
			>
				{{ showAll ? 'Show first ' + firstRows : 'Show all ' + userUsage.length }}
			</button>
			<p class="mt-3 text-xs text-gray-500">
				Share of limit: this month's tokens against the seat's monthly token limit (subscription), or its spend against its
				budget (API). Notional is the API list price of the same tokens, not an invoice.
			</p>
		</div>
	</div>
</template>

<script>
import { call } from 'frappe-ui';
import { FIRST_ROWS, fmtTokens, fmtUsd, shareText, shareWidth, visibleRows } from './usage-cost-derive.js';

export default {
	name: 'AiUsageCost',
	data() {
		return {
			period: 'month',
			showAll: false,
			firstRows: FIRST_ROWS,
			loading: true,
			tokensCounted: 0,
			notionalCost: 0,
			spendPeriod: 0,
			userUsage: [],
			activeSeats: 0,
			sellPrice: 0,
			revenueSar: 0,
			marginSar: 0,
			marginPct: 0,
		};
	},
	computed: {
		shownUsage() {
			return visibleRows(this.userUsage, this.showAll, this.firstRows);
		},
	},
	mounted() {
		this.load();
	},
	watch: {
		period() {
			this.showAll = false;
			this.load();
		},
	},
	methods: {
		fmtTokens,
		fmtUsd,
		shareText,
		shareWidth,
		async load() {
			// Per-seat usage from the gateway control plane (same site).
			// Soft-fail: if the control-center app isn't reachable, keep the empty state.
			this.loading = true;
			try {
				const d = await call('sanad_ai_control_center.api.get_usage_cost', { period: this.period });
				this.tokensCounted = d.tokens_counted || 0;
				this.notionalCost = d.notional_cost_usd || 0;
				this.spendPeriod = d.spend_period_usd || 0;
				this.userUsage = d.user_usage || [];
				this.activeSeats = d.active_seats || 0;
				this.sellPrice = d.sell_price_per_seat_sar || 0;
				this.revenueSar = d.revenue_sar || 0;
				this.marginSar = d.margin_sar || 0;
				this.marginPct = d.margin_pct || 0;
			} catch (e) {
				// control-center unreachable: leave the empty state
			} finally {
				this.loading = false;
			}
		},
		fmtSar(n) {
			return Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
		},
	},
};
</script>
