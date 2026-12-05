import { CLIENT_COLORS, OTHER_COLOR } from './shared';

// Harvest page helpers (prototype PRS-SP-36): pure, so vitest checks them without a browser. Ages come from the
// server in hours (site time), so the browser's own clock and time zone never change them.

export function ageText(hours) {
	const h = Math.max(0, Math.floor(hours || 0));
	return h >= 24 ? `${Math.floor(h / 24)} d ago` : `${Math.max(1, h)} h ago`;
}

export function oldestHoursText(hours) {
	const days = Math.floor((hours || 0) / 24);
	if (!days) return 'oldest today';
	return `oldest ${days} day${days === 1 ? '' : 's'}`;
}

export function oldestText(rows) {
	return rows.length ? oldestHoursText(rows[0].age_hours) : 'nothing waiting';
}

// The tile: cc 0.13.1 sends the whole count and the oldest age; an older server sent every waiting row.
export const waitingTotal = (data) => data.waiting_total ?? data.waiting.length;
export function tileOldest(data) {
	if (waitingTotal(data) === 0) return 'nothing waiting';
	return data.oldest_hours != null ? oldestHoursText(data.oldest_hours) : oldestText(data.waiting);
}

// "Waiting for you" card (prototype PRS-SP-39): filters, the sub line, the bulk buttons and their confirm.
export const KINDS = ['Lesson', 'Trap', 'Mistake', 'Decision'];
export const TARGETS = ['Skill', 'App', 'Project'];
export const SEARCH_MAX = 100;
export const SEARCH_WAIT_MS = 300;

const lessons = (n) => `${n} lesson${n === 1 ? '' : 's'}`;

// What the server's filters take: only the ones set, the search trimmed to its 100 characters.
export function filterParams(f) {
	const out = {};
	const q = (f.q || '').trim().slice(0, SEARCH_MAX);
	if (q) out.q = q;
	for (const key of ['kind', 'target_type', 'source_type']) if (f[key]) out[key] = f[key];
	return out;
}
export const hasFilters = (f) => Object.keys(filterParams(f)).length > 0;

export const waitingSub = (shown, all, filtered) => `oldest first · ${filtered ? `${shown} of ${all}` : all} waiting`;
export const shownLabel = (action, n) => `${action === 'approve' ? 'Approve' : 'Reject'} ${n} shown`;

export function bulkAsk(action, n) {
	const approve = action === 'approve';
	return {
		title: `${approve ? 'Approve' : 'Reject'} ${lessons(n)}?`,
		text: approve
			? 'Every lesson shown, on every page of this filter, goes where it says.'
			: 'Every lesson shown, on every page of this filter, is rejected with this reason.',
		confirm: `${approve ? 'Approve' : 'Reject'} ${n}`,
	};
}
export const bulkDone = (status, n) => `${status} ${lessons(n)}.`;

// All skills: "Read 4 min ago" from the time the list was read from GitHub. `asOf` is the server's own clock when it
// sends one (as the hub pages compute their ages); without it the browser's clock stands in.
const clock = (value) => Date.parse(String(value).slice(0, 19).replace(' ', 'T'));
export function readAgoText(readAt, asOf) {
	if (!readAt) return '';
	return minutesAgoText(Math.max(0, Math.round(((asOf ? clock(asOf) : Date.now()) - clock(readAt)) / 60000)));
}

// cc 0.13.1 sends `read_minutes_ago`, counted on the server's own clock: preferred over any browser arithmetic.
export function minutesAgoText(minutes) {
	if (typeof minutes !== 'number' || Number.isNaN(minutes) || minutes < 0) return '';
	if (minutes < 1) return 'Read just now';
	if (minutes < 60) return `Read ${minutes} min ago`;
	if (minutes < 1440) return `Read ${Math.round(minutes / 60)} h ago`;
	return `Read ${Math.round(minutes / 1440)} d ago`;
}

export function seenText(item) {
	const times = (item.seen_count || 1) === 1 ? 'once' : `${item.seen_count} times`;
	return (item.seen_people || 1) > 1 ? `${times}, ${item.seen_people} people` : times;
}

export function diffLines(change) {
	return (change || '')
		.split(/\r?\n/)
		.filter((text) => text.length)
		.map((text) => ({ kind: text.startsWith('+') ? 'add' : text.startsWith('-') ? 'del' : 'ctx', text }));
}

export function errorOf(error) {
	return error?.messages?.[0] || error?.message || 'Something went wrong';
}

// The lessons-per-day chart: one layer per source, Watch Tower's own colours (prototype PRS-SP-36).
export const SOURCES = [
	{ key: 'PC lesson', name: 'From the PCs', color: CLIENT_COLORS[0] },
	{ key: 'Agent run', name: 'Agent runs', color: CLIENT_COLORS[1] },
	{ key: 'Your correction', name: 'Your corrections', color: OTHER_COLOR },
];

export const sourceLayers = (perDay) =>
	SOURCES.map((s) => ({ name: s.name, color: s.color, values: perDay?.[s.key] || [] }));

const WENT = { Skill: ['Skills', 'change', 'skill'], App: ['Apps', 'lesson', 'app repo'], Project: ['Projects', 'lesson', 'project'] };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function wentRows(went) {
	return (went || [])
		.filter((r) => WENT[r.target_type])
		.map(({ target_type, count, names, releases }) => {
			const [title, unit, place] = WENT[target_type];
			const row = { title, what: plural(count, unit), where: plural(names, place) };
			if (target_type === 'Skill' && typeof releases === 'number') row.releases = plural(releases, 'release');
			return row;
		});
}

// Repeat mistakes per week (prototype PRS-SP-36): one slate series, lower is better.
export const REPEAT_COLOR = '#5b6b7b';
export const repeatLayers = (repeats) => [{ name: 'Repeat mistakes', color: REPEAT_COLOR, values: repeats?.per_week || [] }];
export const anyRepeats = (repeats) => (repeats?.per_week || []).some((n) => n > 0);

export const TEAM_ROWS = 5;
export const teamPage = (team, page) => (team || []).slice(page * TEAM_ROWS, (page + 1) * TEAM_ROWS);

// Tokens per person, last 30 days, from Langfuse (cc 0.11.3): the column shows only when the server read them.
export const hasTokens = (team) => (team || []).some((t) => typeof t.tokens === 'number');
export function tokensText(n) {
	if (typeof n !== 'number') return '';
	return n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : n.toLocaleString('en-US');
}

export const versusText = (previous) => `previous 24 h: ${previous}`;

export const anyWent = (went) => (went || []).some((w) => w.count > 0);

// Radar geometry (prototype PRS-SP-36, the skill page): one point per part, value / max clamped to 0..1, the first
// axis straight up, then clockwise.
export function radarPoints(parts, key, { r = 95, cx = 235, cy = 155 } = {}) {
	return parts.map((part, i) => {
		const angle = -Math.PI / 2 + (i * 2 * Math.PI) / parts.length;
		const share = Math.max(0, Math.min(1, (part[key] ?? 0) / part.max));
		return [cx + r * share * Math.cos(angle), cy + r * share * Math.sin(angle)];
	});
}
