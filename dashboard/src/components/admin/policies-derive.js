// Pure view logic for the Sanad AI Policies tab and the policy fields on the Seats tab
// (tested in policies-derive.test.js).

export const PERMISSION_MODES = ['Ask before acting', 'Bypass, no prompts'];
export const ROUTES = ['Through our gateway', 'Own Claude Max, direct'];
export const OWN_MAX = 'Own Claude Max, direct';
export const PREVIEW_MODES = ['Full', 'Sealed'];
// frappe-ui Select drops options with an empty value, so "no policy" travels as this value.
export const NONE = '__none__';
export const MODEL_SLOTS = [
	{ key: 'model_light', label: 'Light model', hint: "Claude Code's small, fast model slot" },
	{ key: 'model_normal', label: 'Normal model', hint: "Claude Code's default model slot" },
	{ key: 'model_hard', label: 'Hard model', hint: "Claude Code's strongest model slot" },
];

export const emptyPolicy = () => ({
	policy_name: '',
	permission_mode: PERMISSION_MODES[0],
	route: ROUTES[0],
	preview_mode: PREVIEW_MODES[0],
	model_light: '',
	model_normal: '',
	model_hard: '',
	allowed_actions: '',
	blocked_actions: '',
	rules_release: '',
});

export const fromServer = (p = {}) => {
	const f = emptyPolicy();
	Object.keys(f).forEach((k) => {
		if (p[k] != null) f[k] = p[k];
	});
	return f;
};

export const isOwnMax = (form) => form.route === OWN_MAX;

export const tagLabel = (tag) => String(tag || '').replace(/^skills-/, 'skills ');

export const modelOptions = (models = [], current = '') => {
	const opts = models.map((m) => ({ label: m.name, value: m.name }));
	if (current && !models.some((m) => m.name === current)) {
		opts.push({ label: `${current} (not served now)`, value: current });
	}
	return opts;
};

export const releaseOptions = (releases = [], current = '') => {
	const opts = releases.map((r) => ({ label: tagLabel(r.tag) + (r.latest ? ' (latest)' : ''), value: r.tag }));
	if (current && !releases.some((r) => r.tag === current)) {
		opts.push({ label: tagLabel(current), value: current });
	}
	return opts;
};

export const defaultRelease = (releases = []) => (releases.find((r) => r.latest) || releases[0] || {}).tag || '';

export const policyErrors = (form, isNew) => {
	const e = {};
	const name = (form.policy_name || '').trim();
	if (isNew && !name) e.name = 'Give the policy a name.';
	else if (isNew && name.length > 140) e.name = 'The policy name is too long.';
	if (!form.rules_release) e.release = 'Pick a rules and skills release.';
	if (!isOwnMax(form) && !(form.model_light && form.model_normal && form.model_hard)) {
		e.models = 'Pick a Light, Normal and Hard model.';
	}
	return e;
};

export const validatePolicy = (form, isNew) => {
	const e = policyErrors(form, isNew);
	return e.name || e.release || e.models || '';
};

const cleanLines = (text) =>
	String(text || '')
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean)
		.join('\n');

export const savePayload = (form, isNew) => {
	const own = isOwnMax(form);
	return {
		policy_name: (form.policy_name || '').trim(),
		permission_mode: form.permission_mode,
		route: form.route,
		preview_mode: form.preview_mode,
		model_light: own ? null : form.model_light,
		model_normal: own ? null : form.model_normal,
		model_hard: own ? null : form.model_hard,
		allowed_actions: cleanLines(form.allowed_actions),
		blocked_actions: cleanLines(form.blocked_actions),
		rules_release: form.rules_release,
		is_new: isNew ? 1 : 0,
	};
};

export const hardModelLabel = (p) => (p.route === OWN_MAX ? "from the person's Max" : p.model_hard || '');

export const savedMessage = (result) => {
	const n = Number((result && result.seats_queued) || 0);
	if (!n) return 'Policy saved.';
	return `Policy saved. ${n} ${n === 1 ? 'seat updates' : 'seats update'} within a minute.`;
};

export const siteDefaultFor = (seat, sites = []) =>
	(sites.find((s) => s.site === seat.subscription) || {}).default_policy || '';

export const seatPolicyLabel = (seat, sites = []) => {
	if (seat.policy) return seat.policy;
	const d = siteDefaultFor(seat, sites);
	return d ? `${d} (site default)` : 'none';
};

export const choiceOptions = (policies = [], noneLabel = 'None') => [
	{ label: noneLabel, value: NONE },
	...policies.map((p) => ({ label: p.name, value: p.name })),
];

export const toChoice = (name) => name || NONE;
export const fromChoice = (value) => (value === NONE ? '' : value);

export const manageSeatArgs = (m, action) => {
	const args = { seat: m.name, action, tier_access: m.tier_access, monthly_budget_usd: m.monthly_budget_usd };
	if (action === 'update' && m.policy !== m.policy_initial) args.policy = fromChoice(m.policy);
	return args;
};

// A Claude subscription token (`claude setup-token`) is for one person: the Providers form then asks "Only for (person)".
// The prefix is the one the control center and the gateway use.
/** A guide step as text and `code` parts, so a command shows as code without v-html. */
export function stepParts(text) {
	return String(text || '').split('`').map((t, i) => ({ code: i % 2 === 1, text: t })).filter((p) => p.text);
}

export const isSubscriptionToken = (key) => String(key || '').trim().startsWith('sk-ant-oat');

export const seatChoices = (seats = []) =>
	(seats || [])
		.filter((s) => s.status !== 'revoked')
		.map((s) => ({ label: `${s.user} (${s.subscription})`, value: s.name }));

// get_accounts_overview sends a token's people as "user (site), user (site)".
export const onlyForPeople = (text) =>
	String(text || '')
		.split(', ')
		.map((s) => s.trim())
		.filter(Boolean)
		.map((s) => {
			const m = s.match(/^(.*) \((.*)\)$/);
			return m ? { user: m[1], site: m[2] } : { user: s, site: '' };
		});

// "marco.maher@x.com" -> "Marco Maher": a readable name where only the email is stored.
export const personName = (user) => {
	const words = String(user || '').split('@')[0].split(/[._-]+/).filter(Boolean);
	return words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') || String(user || '');
};

export const onlyForShort = (people, shown = 2) => {
	const names = (people || []).map((p) => personName(p.user));
	return names.length > shown ? `${names.slice(0, shown).join(', ')} +${names.length - shown}` : names.join(', ');
};

export const onlyForTitle = (people) => {
	const list = people || [];
	const sites = [...new Set(list.map((p) => p.site).filter(Boolean))];
	if (sites.length > 1) return list.map((p) => (p.site ? `${p.user} (${p.site})` : p.user)).join('\n');
	return [...list.map((p) => p.user), ...(sites.length ? [`Site: ${sites[0]}`] : [])].join('\n');
};

// confirmDialog renders its message as HTML: escape anything an admin typed.
const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);

// {model: account label} for each model another account serves for other people: the save check refuses these.
// Same rule as the server (subscription_token.name_conflict): other seats, and the account is enabled or has people.
// `skip` lists the accounts that take these people in the same save (the pool partners): they are not "other people".
const seatKey = (seats) => [...new Set(seats || [])].sort().join('|');
export const heldModels = (rows, self, people, skip = []) => {
	const mine = seatKey(people);
	const out = {};
	(rows || []).forEach((r) => {
		const theirs = seatKey(r.seats);
		if (!r.name || r.name === self || skip.includes(r.name) || theirs === mine || !(r.enabled || theirs)) return;
		(r.serves || []).forEach((m) => { if (!out[m]) out[m] = r.provider; });
	});
	return out;
};

export const sameSeats = (a, b) => seatKey(a) === seatKey(b);

// The accounts that take an edited account's new people with it: they serve at least one ticked name and had exactly its
// people before the edit (disabled ones too). Same rule as the server (subscription_token.pool_partners), which decides.
export const poolPartners = (rows, self, oldPeople, names) => {
	const before = seatKey(oldPeople);
	const ticked = new Set(names || []);
	if (!before) return [];
	return (rows || []).filter((r) => r.name && r.name !== self && seatKey(r.seats) === before && (r.serves || []).some((m) => ticked.has(m)));
};

// "A", "A and B", "A, B and C"
export const listLabels = (labels) => {
	const list = labels || [];
	return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list.join('');
};

// The ticked names in the catalog order (a name no longer in the catalog stays, last), so the first name never depends on tick order.
export const catalogOrder = (ticked, order) => {
	const names = ticked || [];
	const known = order || [];
	return [...known.filter((n) => names.includes(n)), ...names.filter((n) => !known.includes(n))];
};
