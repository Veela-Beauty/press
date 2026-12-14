<template>
	<div class="space-y-4">
		<div class="flex items-center justify-between gap-4">
			<p class="text-xs text-gray-500">
				Add any AI account here. API-key providers join the billed gateway pool; Claude Code / ChatGPT are
				own-use logins (your subscription, per-team, never pooled or billed).
			</p>
			<Button variant="solid" @click="openAdd()">Add account</Button>
		</div>

		<!-- Gateway pool -->
		<div class="rounded-lg border border-gray-200 bg-white p-4">
			<h3 class="mb-3 text-sm font-semibold">Gateway pool <span class="font-normal text-gray-400">(api-key, billed, load-balanced)</span></h3>
			<table class="w-full text-xs">
				<thead>
					<tr class="border-b border-gray-100 text-left text-gray-500"><th class="py-2">Provider</th><th>Only for</th><th>Serves as</th><th>Region</th><th>Cost MTD</th><th></th></tr>
				</thead>
				<tbody>
					<tr v-for="(p, i) in providers" :key="i" class="border-b border-gray-50 [&>td]:py-2 [&>td]:align-top">
						<td class="text-gray-800">{{ p.provider }}</td>
						<td class="text-gray-700"><span v-if="p.people.length" data-testid="only-for" :title="onlyForTitle(p.people)">{{ onlyForShort(p.people) }}</span></td>
						<td class="font-mono text-gray-500" data-testid="serves-as"><span v-for="m in p.serves" :key="m" class="block">{{ m }}</span></td>
						<td>{{ p.region || '—' }}</td>
						<td><span v-if="p.connected" class="font-mono">${{ fmt(p.cost) }}</span><span v-else class="text-gray-400">not connected</span></td>
						<td class="whitespace-nowrap text-right">
							<Button v-if="!p.connected" size="sm" variant="outline" @click="openAdd(p.tier)">Connect</Button>
							<template v-if="p.name">
								<Button size="sm" variant="subtle" class="ml-1" @click="openEdit(p)">Edit</Button>
								<Button size="sm" variant="subtle" theme="red" class="ml-1" @click="confirmDelete(p)">Delete</Button>
							</template>
						</td>
					</tr>
					<tr v-if="loading"><td colspan="6" class="py-6 text-center text-gray-400">Loading…</td></tr>
					<tr v-if="!loading && providers.length === 0"><td colspan="6" class="py-6 text-center text-gray-400">No gateway providers yet.</td></tr>
				</tbody>
			</table>
		</div>

		<!-- Own-use -->
		<div class="rounded-lg border border-gray-200 bg-white p-4">
			<h3 class="mb-3 text-sm font-semibold">Own-use accounts <span class="font-normal text-gray-400">(Claude / ChatGPT subscriptions, per-team)</span></h3>
			<table class="w-full text-xs">
				<thead>
					<tr class="border-b border-gray-100 text-left text-gray-500"><th class="py-2">Provider</th><th>Label</th><th>Assigned team</th><th>Status</th><th></th></tr>
				</thead>
				<tbody>
					<tr v-for="a in ownUse" :key="a.name" class="border-b border-gray-50">
						<td class="py-2">{{ a.provider }}</td>
						<td class="font-medium text-gray-800">{{ a.label }}</td>
						<td><input v-model="a.team" class="w-32 rounded border border-gray-200 px-2 py-1 text-xs focus:border-blue-400 focus:outline-none" placeholder="unassigned" @change="assignTeam(a)" /></td>
						<td><span class="rounded-full px-2 py-0.5 text-[10px] font-medium" :class="a.status === 'linked' ? 'bg-green-100 text-green-700' : 'bg-orange-100 text-orange-700'">{{ a.status }}</span></td>
						<td class="text-right"><Button size="sm" variant="subtle" theme="red" @click="unlinkOwnUse(a)">Unlink</Button></td>
					</tr>
					<tr v-if="!loading && ownUse.length === 0"><td colspan="5" class="py-6 text-center text-gray-400">No own-use accounts linked.</td></tr>
				</tbody>
			</table>
		</div>

		<!-- Unified Add-account dialog -->
		<Dialog :options="{ title: editing ? 'Edit account' : 'Add account', size: stepsOnly ? '3xl' : '5xl' }" v-model="show">
			<template #body-content>
				<div class="grid gap-3 md:gap-6" :class="stepsOnly ? 'md:grid-cols-1' : 'md:grid-cols-[5fr_7fr]'">
					<div class="space-y-3">
						<FormControl type="select" label="Provider" :modelValue="f.provider" :options="providerOptions" :disabled="!!codex || !!editing" @update:modelValue="setProvider" />
						<details v-if="steps.length" :key="f.provider" :open="stepsOpen" class="rounded-lg border border-gray-200 bg-gray-50 p-3" data-testid="guide-steps">
							<summary class="flex min-h-8 cursor-pointer items-center text-xs font-semibold">How to connect</summary>
							<ol class="mt-2 list-decimal space-y-1 pl-5 text-sm leading-relaxed">
								<li v-for="(s, i) in steps" :key="i">
									<template v-for="(p, j) in stepParts(s)" :key="j"><code v-if="p.code" class="rounded border border-gray-200 bg-white px-1 font-mono text-xs break-all">{{ p.text }}</code><template v-else>{{ p.text }}</template></template>
								</li>
							</ol>
						</details>
					</div>

					<div class="space-y-3">
						<!-- api_key (gateway pool): the API key flow and the subscription token flow -->
						<template v-if="authClass === 'api_key'">
							<FormControl type="password" :label="secretLabel" v-model="f.token" :placeholder="secretPlaceholder" />
							<p class="-mt-2 text-xs" :class="flowError ? 'text-red-600' : 'text-gray-500'" aria-live="polite" data-testid="secret-hint">{{ flowError || secretHint }}</p>
							<div v-if="isTokenFlow" data-testid="people">
								<label id="people-label" class="mb-1 block text-xs text-gray-600">Only for</label>
								<details open>
									<summary style="list-style: none" class="flex h-10 cursor-pointer items-center justify-between rounded border border-gray-300 bg-gray-50 px-3 text-sm" aria-labelledby="people-label people-count" aria-describedby="people-hint">
										<span id="people-count" aria-live="polite" data-testid="people-count">{{ people.length ? people.length + ' selected' : 'Choose people' }}</span>
										<span aria-hidden="true" class="text-[11px] text-gray-400">v</span>
									</summary>
									<div class="mt-2 space-y-2 rounded border border-gray-300 bg-gray-50 p-2">
										<input v-model="peopleQuery" type="search" aria-label="Search people" placeholder="Search people" autocomplete="off" class="h-9 w-full rounded border border-gray-300 bg-white px-3 text-sm" data-testid="people-search" />
										<div role="group" aria-labelledby="people-label" class="max-h-48 overflow-y-auto rounded border border-gray-200 bg-white">
											<label v-for="p in peopleChoices" :key="p.value" class="flex min-h-9 cursor-pointer items-center gap-2 border-t border-gray-200 px-2.5 text-sm first:border-t-0 hover:bg-gray-50">
												<input v-model="people" type="checkbox" :value="p.value" class="h-4 w-4" />
												<span>{{ p.label }}</span>
											</label>
											<p v-if="!peopleChoices.length" class="p-2.5 text-xs text-gray-500">No one matches.</p>
										</div>
									</div>
								</details>
								<p v-if="seatsError" class="mt-1 text-xs text-red-600" role="alert">Could not load the seat list. Close and try again.</p>
								<p id="people-hint" class="mt-1 text-xs text-gray-500">Tick one person or more. Everyone ticked shares the plan’s limits.</p>
								<p v-if="partners.length" class="mt-1 text-xs text-gray-600" role="status" data-testid="pool-partners">Saving also changes {{ partnerLabels }} the same way.</p>
							</div>
							<FormControl label="Account label" v-model="f.label" placeholder="e.g. Z.AI #2" />
							<p class="-mt-2 text-xs text-gray-500">A name for you. Shown in the Providers list.</p>
							<div v-if="isTokenFlow" data-testid="serves">
								<label id="serves-label" class="mb-1 block text-xs text-gray-600">Serves as</label>
								<div role="group" aria-labelledby="serves-label" aria-describedby="serves-hint" class="rounded border border-gray-300 bg-white">
									<div v-for="o in modelOptions" :key="o.value" class="border-t border-gray-200 first:border-t-0">
										<label class="flex min-h-9 cursor-pointer items-center gap-2 px-2.5 font-mono text-sm hover:bg-gray-50">
											<input v-model="f.serves" type="checkbox" :value="o.value" class="h-4 w-4" />
											<span>{{ o.label }}</span>
										</label>
										<p v-if="heldBy[o.value]" class="px-2.5 pb-2 text-xs text-red-600" role="alert">{{ heldBy[o.value] }} serves it for other people. Untick it.</p>
									</div>
								</div>
								<p id="serves-hint" class="mt-1 text-xs text-gray-500">Tick every model this token serves. Policies pick these names.</p>
							</div>
							<template v-else>
								<FormControl label="Serve as model" v-model="f.serve_as_model" placeholder="glm-4.5-air" />
								<p class="-mt-2 text-xs text-gray-500">The model name policies pick. The same name on two accounts shares the load.</p>
							</template>
							<div v-if="!isTokenFlow" class="grid grid-cols-2 gap-3">
								<div class="space-y-1">
									<FormControl type="number" label="Weight" v-model="f.weight" placeholder="1" />
									<p class="text-xs text-gray-500">Share of requests when accounts share a model name. 2 gets twice as many as 1.</p>
								</div>
								<div class="space-y-1">
									<FormControl type="number" label="Monthly budget (USD)" v-model="f.monthly_budget" placeholder="optional" />
									<p class="text-xs text-gray-500">Shown beside the account’s spend. It does not stop requests.</p>
								</div>
							</div>
						</template>

						<!-- Own-use CLI (steps only, nothing to store) -->
						<template v-else-if="stepsOnly">
							<p class="text-xs text-gray-500">Google’s own CLI, outside the gateway. No key is stored here.</p>
						</template>

						<!-- Claude (own-use) -->
						<template v-else-if="authClass === 'personal_only'">
							<FormControl label="Label" v-model="f.label" placeholder="e.g. Claude Max #1" />
							<FormControl label="Assign to team" v-model="f.team" placeholder="team name (optional)" />
							<FormControl type="password" label="Claude OAuth token" v-model="f.token" placeholder="run `claude setup-token`, paste here" />
							<p class="text-xs text-gray-400">Own-use: your Claude Max subscription. Stored encrypted; never pooled or billed.</p>
						</template>

						<!-- ChatGPT (own-use) -->
						<template v-else-if="authClass === 'chatgpt_oauth'">
							<FormControl label="Label" v-model="f.label" placeholder="e.g. ChatGPT #1" :disabled="!!codex" />
							<FormControl label="Assign to team" v-model="f.team" placeholder="team name (optional)" :disabled="!!codex" />
							<div v-if="codex" class="rounded-md border border-blue-200 bg-blue-50 p-3">
								<p class="text-xs text-gray-600">1. Open <a :href="codex.verification_uri" target="_blank" class="font-medium text-blue-600 underline">{{ codex.verification_uri }}</a></p>
								<p class="mt-1 text-xs text-gray-600">2. Enter this code:</p>
								<div class="mt-1 font-mono text-2xl font-bold tracking-widest text-gray-900">{{ codex.user_code }}</div>
								<p class="mt-2 text-xs" :class="codex.error ? 'text-red-600' : 'text-gray-500'">{{ codex.note }}</p>
							</div>
							<details v-if="!codex" class="text-xs text-gray-500">
								<summary class="cursor-pointer">Device login not available? Paste auth.json</summary>
								<div class="mt-2 space-y-2">
									<FormControl type="textarea" v-model="f.codexAuthJson" placeholder="paste ~/.codex/auth.json" />
									<Button size="sm" variant="subtle" :loading="busy.paste" @click="pasteCodex">Save auth.json</Button>
								</div>
							</details>
							<p v-if="!codex" class="text-xs text-gray-400">Own-use: your ChatGPT subscription. Best-effort device login; paste-auth.json always works.</p>
						</template>
					</div>
				</div>
			</template>
			<template #actions>
				<Button v-if="authClass === 'api_key'" @click="show = false">Cancel</Button>
				<Button v-if="authClass === 'api_key'" variant="solid" :loading="busy.connect" :disabled="!!flowError || servesHeld" :title="flowError || undefined" @click="submitGateway">{{ editing ? 'Save' : 'Test & connect' }}</Button>
				<Button v-else-if="authClass === 'personal_only'" variant="solid" :loading="busy.claude" @click="submitClaude">Link Claude</Button>
				<Button v-else-if="authClass === 'chatgpt_oauth' && !codex" variant="solid" :loading="busy.codex" @click="startCodex">Start device login</Button>
				<Button v-else-if="codex" variant="subtle" @click="cancelCodex">Cancel</Button>
				<Button v-else-if="stepsOnly" variant="solid" @click="show = false">Close</Button>
			</template>
		</Dialog>
	</div>
</template>

<script>
import { Button, Dialog, FormControl, call } from 'frappe-ui';
import { toast } from 'vue-sonner';
import { confirmDialog } from '../../utils/components';
import { isSubscriptionToken, seatChoices, stepParts, escapeHtml, onlyForPeople, onlyForShort, onlyForTitle, heldModels, catalogOrder, sameSeats, poolPartners, listLabels } from './policies-derive';

const EMPTY = () => ({ provider: '', label: '', team: '', token: '', serve_as_model: '', serves: [], weight: 1, monthly_budget: null, codexAuthJson: '' });

export default {
	name: 'AiProviders',
	components: { Button, Dialog, FormControl },
	data() {
		return {
			providers: [], ownUse: [], catalog: [], seats: [], loading: false, show: false, stepsOpen: true, seatsError: false, people: [], peopleQuery: '',
			f: EMPTY(), codex: null, _timer: null, editing: null,
			busy: { connect: false, claude: false, codex: false, paste: false },
		};
	},
	computed: {
		providerOptions() {
			// Full catalog — api_key first, then own-use; the form branches by auth_class.
			return (this.catalog || []).map((r) => ({ label: r.label || r.provider_key, value: r.provider_key }));
		},
		catalogRow() { return (this.catalog || []).find((r) => r.provider_key === this.f.provider) || null; },
		authClass() { return this.catalogRow ? this.catalogRow.auth_class : ''; },
		steps() { return (this.catalogRow && this.catalogRow.how_to) || []; },
		stepsOnly() { return this.authClass === 'own_cli'; },
		isTokenFlow() { return this.f.provider === 'claude_token'; },
		peopleChoices() {
			const q = (this.peopleQuery || '').trim().toLowerCase();
			return seatChoices(this.seats).filter((p) => !q || p.label.toLowerCase().includes(q));
		},
		modelOptions() { return ((this.catalogRow && this.catalogRow.model_names) || []).map((n) => ({ label: n, value: n })); },
		// a ticked model another account serves for other people: the server refuses it, so say so under its tick
		// the accounts that share a ticked name and had the same people: the server gives them the new people in the same save
		partners() {
			const e = this.editing;
			if (!this.isTokenFlow || !e || !this.people.length || sameSeats(this.people, e.seats)) return [];
			return poolPartners(this.providers, e.name, e.seats, this.f.serves);
		},
		partnerLabels() { return listLabels(this.partners.map((r) => r.provider)); },
		heldBy() { return this.isTokenFlow && this.people.length ? heldModels(this.providers, this.editing && this.editing.name, this.people, this.partners.map((r) => r.name)) : {}; },
		servesHeld() { return (this.f.serves || []).some((m) => this.heldBy[m]); },
		secretLabel() { return this.isTokenFlow ? 'Subscription token' : 'API key'; },
		secretPlaceholder() {
			if (this.editing) return 'leave empty to keep the current one';
			return this.isTokenFlow ? 'paste the token from claude setup-token' : 'paste the provider API key';
		},
		secretHint() {
			if (this.isTokenFlow) return 'From claude setup-token. Starts with sk-ant-oat01-.';
			return this.f.provider === 'anthropic' ? 'Pay per token. Starts with sk-ant-api03-.' : '';
		},
		flowError() {
			const token = (this.f.token || '').trim();
			if (!token) return '';
			if (this.isTokenFlow && !isSubscriptionToken(token)) return 'This is not a subscription token. It starts with sk-ant-oat01-.';
			if (!this.isTokenFlow && this.f.provider === 'anthropic' && isSubscriptionToken(token)) return 'This is a subscription token. Choose “Claude subscription token” in Provider.';
			return '';
		},
	},
	watch: {
		show(on) { if (!on) { this.f.token = ''; this.f.codexAuthJson = ''; this.people = []; this.peopleQuery = ''; this.editing = null; } },
	},
	mounted() { this.load(); },
	beforeUnmount() { this.stopPoll(); },
	methods: {
		stepParts, onlyForShort, onlyForTitle,
		async load() {
			this.loading = true;
			try { this.providers = this.mapProviders(await call('sanad_ai_control_center.api.get_accounts_overview')); } catch (e) {}
			try { this.ownUse = await call('sanad_ai_control_center.own_use.list_accounts'); } catch (e) {}
			this.loading = false;
		},
		async loadSeats() {
			this.seatsError = false;
			try { this.seats = (await call('sanad_ai_control_center.api.get_governance_overview')).seats || []; } catch (e) { this.seatsError = true; }
		},
		async loadCatalog() {
			if (this.catalog.length) return true;
			try { this.catalog = await call('sanad_ai_control_center.gateway.catalog.get_provider_catalog'); return true; }
			catch (e) { toast.error('Could not load the provider catalog'); return false; }
		},
		async openAdd(prefillModel) {
			this.f = EMPTY();
			this.people = [];
			this.peopleQuery = '';
			this.f.serve_as_model = prefillModel || '';
			this.codex = null;
			this.editing = null;
			if (!(await this.loadCatalog())) return;
			if (!this.f.provider && this.providerOptions.length) this.f.provider = this.providerOptions[0].value;
			if (this.isTokenFlow) { this.f.serves = this.modelOptions.map((o) => o.value); this.loadSeats(); }
			this.stepsOpen = typeof window.matchMedia !== 'function' || window.matchMedia('(min-width: 900px)').matches;
			this.show = true;
		},
		async openEdit(p) {
			if (!(await this.loadCatalog())) return;
			this.codex = null;
			this.peopleQuery = '';
			this.f = { ...EMPTY(), provider: p.provider_key, label: p.label, serve_as_model: p.tier, serves: [...p.serves],
				weight: p.weight || 1, monthly_budget: p.monthly_budget };
			this.people = [p.only_for_seat, ...(p.more_seats || [])].filter(Boolean);
			this.editing = p;
			if (this.isTokenFlow) this.loadSeats();
			this.stepsOpen = false;
			this.show = true;
		},
		confirmDelete(p) {
			confirmDialog({
				title: 'Delete account',
				message: `Delete <b>${escapeHtml(p.provider)}</b>? It leaves the gateway within a minute, and nobody gets <b>${escapeHtml(p.serves.join(', '))}</b> through it any more.`,
				onSuccess: async ({ hide }) => { if (await this.removeAccount(p)) hide(); },
			});
		},
		async removeAccount(p) {
			try {
				await call('sanad_ai_control_center.gateway.account_edit.delete_account', { account: p.name });
				toast.success('Account deleted');
				this.load();
				return true;
			} catch (e) { toast.error(e.messages?.[0] || 'Could not delete the account'); return false; }
		},
		setProvider(value) { this.f.provider = value; this.onProvider(); },
		onProvider() {
			this.cancelCodex();
			this.f.token = '';
			this.f.codexAuthJson = '';
			this.people = [];
			this.peopleQuery = '';
			// a name typed or mapped for the previous provider never carries over; a new token serves every model until unticked
			this.f.serve_as_model = '';
			this.f.serves = this.isTokenFlow ? this.modelOptions.map((o) => o.value) : [];
			if (this.isTokenFlow) this.loadSeats();
		},
		async submitGateway() {
			const f = this.f;
			f.token = (f.token || '').trim();
			const editing = this.editing;
			const token = this.isTokenFlow;
			const serves = token ? catalogOrder(f.serves, this.modelOptions.map((o) => o.value)) : [f.serve_as_model].filter(Boolean);
			if (!f.provider || (!f.token && !editing) || !serves.length) { toast.error('Provider, ' + this.secretLabel + ', and Serves as are required'); return; }
			if (token && !this.people.length) { toast.error('Tick who the subscription token is for (Only for)'); return; }
			const args = {
				token: f.token, account_label: f.label || f.provider,
				serve_as_model: serves[0], weight: f.weight || 1, monthly_budget: f.monthly_budget || null,
				...(token ? { serve_as_models: serves, only_for_seat: this.people[0], more_seats: this.people.slice(1) } : {}),
			};
			this.busy.connect = true;
			try {
				let also = [];
				if (editing) {
					const res = await call('sanad_ai_control_center.gateway.account_edit.update_account', { account: editing.name, modified: editing.modified, ...args });
					also = (res && res.also_changed) || [];
				} else await call('sanad_ai_control_center.api.connect_account', { provider: f.provider, ...args });
				toast.success(editing ? 'Account saved' + (also.length ? `. Also changed ${listLabels(also)}.` : '') : 'Provider connected to the gateway pool');
				this.show = false; this.load();
			} catch (e) { toast.error(e.messages?.[0] || (editing ? 'Could not save the account' : 'Could not connect the provider')); }
			this.busy.connect = false;
		},
		async submitClaude() {
			if (!this.f.token.trim()) { toast.error('Paste your Claude token'); return; }
			this.busy.claude = true;
			try {
				await call('sanad_ai_control_center.own_use.link_claude', { label: this.f.label, team: this.f.team, token: this.f.token });
				toast.success('Claude account linked'); this.show = false; this.load();
			} catch (e) { toast.error(e.messages?.[0] || 'Could not link Claude'); }
			this.busy.claude = false;
		},
		async startCodex() {
			this.busy.codex = true;
			try {
				const r = await call('sanad_ai_control_center.own_use.codex_device_start', { label: this.f.label, team: this.f.team });
				this.codex = { ...r, note: 'Waiting for you to approve in the browser…', error: false };
				this.schedulePoll((r.interval || 5) * 1000);
			} catch (e) { toast.error(e.messages?.[0] || 'Could not start ChatGPT login'); }
			this.busy.codex = false;
		},
		schedulePoll(ms) { this.stopPoll(); this._timer = setTimeout(() => this.poll(), ms); },
		stopPoll() { if (this._timer) { clearTimeout(this._timer); this._timer = null; } },
		async poll() {
			if (!this.codex) return;
			let r;
			try { r = await call('sanad_ai_control_center.own_use.codex_device_poll', { handle: this.codex.handle }); }
			catch (e) { this.schedulePoll(5000); return; }
			if (r.status === 'success') { this.stopPoll(); this.codex = null; this.show = false; toast.success('ChatGPT account linked'); this.load(); }
			else if (r.status === 'pending') { this.schedulePoll((r.interval || this.codex.interval || 5) * 1000); }
			else { this.codex.error = true; this.codex.note = r.error === 'expired' ? 'Code expired — cancel and start again.' : ('Login failed: ' + (r.error || 'unknown')); this.stopPoll(); }
		},
		cancelCodex() { this.stopPoll(); this.codex = null; },
		async pasteCodex() {
			if (!this.f.codexAuthJson.trim()) { toast.error('Paste your auth.json'); return; }
			this.busy.paste = true;
			try {
				await call('sanad_ai_control_center.own_use.paste_codex_authjson', { label: this.f.label, team: this.f.team, auth_json: this.f.codexAuthJson });
				toast.success('ChatGPT account linked'); this.show = false; this.load();
			} catch (e) { toast.error(e.messages?.[0] || 'Could not save auth.json'); }
			this.busy.paste = false;
		},
		async assignTeam(a) {
			try { await call('sanad_ai_control_center.own_use.assign_team', { account: a.name, team: a.team || '' }); toast.success('Team updated'); }
			catch (e) { toast.error(e.messages?.[0] || 'Could not update team'); }
		},
		async unlinkOwnUse(a) {
			try { await call('sanad_ai_control_center.own_use.delete_account', { account: a.name }); toast.success('Unlinked'); this.load(); }
			catch (e) { toast.error(e.messages?.[0] || 'Could not unlink'); }
		},
		mapProviders(data) {
			const groups = (data && data.groups) || [];
			const rows = [];
			groups.forEach((grp) => {
				const accounts = grp.accounts || [];
				if (accounts.length === 0) {
					const tier = grp.tier || grp.model || '—';
					rows.push({ provider: grp.model || '—', tier, serves: [tier], region: grp.region || '—', cost: grp.cost || 0, connected: false, people: [], seats: [] });
					return;
				}
				accounts.forEach((acc) => rows.push({
					provider: acc.account_label || acc.provider || grp.model || '—',
					tier: acc.serve_as_model || acc.tier || grp.tier || grp.model || '—',
					serves: acc.serves && acc.serves.length ? acc.serves : [acc.serve_as_model || acc.tier || grp.tier || grp.model || '—'],
					enabled: acc.enabled, seats: [acc.only_for_seat, ...(acc.more_seats || [])].filter(Boolean),
					region: acc.region || '—',
					cost: acc.spend_to_date != null ? acc.spend_to_date : acc.cost != null ? acc.cost : 0,
					connected: acc.connected != null ? acc.connected : true,
					only_for: acc.only_for || '', people: onlyForPeople(acc.only_for),
					name: acc.name, label: acc.account_label || '', provider_key: acc.provider,
					weight: acc.weight, monthly_budget: acc.monthly_budget,
					only_for_seat: acc.only_for_seat || '', more_seats: acc.more_seats || [], modified: acc.modified,
				}));
			});
			return rows;
		},
		fmt(n) { const v = Number(n); return v ? v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'; },
	},
};
</script>
