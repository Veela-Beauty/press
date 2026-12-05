import { reactive } from 'vue';

// Harvest, All skills (prototype PRS-SP-36, view "All skills"): the list's filter, sort and page logic, pure so vitest
// checks it without a browser. The server sends every skill and the count behind each filter (get_skills); the
// filter, the sort and the pages of 20 are done here.

export const SKILLS_PAGE_SIZE = 20;
const REPO = 'Skills repo';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const SKILL_FILTERS = [
	{ key: 'all', label: 'All' },
	{ key: 'waiting', label: 'Lessons waiting' },
	{ key: 'below_80', label: 'Below 80' },
	{ key: 'outside', label: 'Not in the skills repo' },
];

const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

// "how" is the order said beside the active head; "direction" is its aria-sort
export const SKILL_SORTS = {
	name: { how: 'A to Z', direction: 'ascending', compare: byName },
	changed: {
		how: 'newest first',
		direction: 'descending',
		compare: (a, b) => (b.changed || '').localeCompare(a.changed || '') || byName(a, b),
	},
	score: { how: 'lowest first', direction: 'ascending', compare: (a, b) => a.score - b.score || byName(a, b) },
	waiting: {
		how: 'most first',
		direction: 'descending',
		compare: (a, b) => b.waiting - a.waiting || a.score - b.score || byName(a, b),
	},
};

// the table's heads in order; a head with a sort key is a button
export const SKILL_COLUMNS = [
	{ label: 'Skill', sort: 'name' },
	{ label: 'Version', sort: 'changed' },
	{ label: 'Score', sort: 'score', right: true },
	{ label: 'Weakest part', wide: true },
	{ label: 'Lessons', sort: 'waiting', right: true },
	{ label: 'Lives in', wide: true },
];

export const inRepo = (row) => (row.lives_in || []).some((place) => place.where === REPO);

// A skill's page reads the skills repo's main folder, so only a skill with a place there (no branch folder) opens one.
export const hasPage = (row) => (row.lives_in || []).some((place) => place.where === REPO && !place.branch);

// "Not in the skills repo" follows the server's in_repo(row, repo_read): with the repo read, only a place in the repo
// itself counts as in (a branch folder alone does not); with the repo unread, any Skills repo place counts.
const KEEP = {
	all: () => true,
	waiting: (row) => row.waiting > 0,
	below_80: (row) => row.score < 80,
	outside: (row, repoRead) => !(repoRead === false ? inRepo(row) : hasPage(row)),
};

// One page of the list: the rows kept by the filter, in the sort's order. A page past the end shows the last one.
export function skillsPage(rows, { filter = 'all', sort = 'score', page = 0, repoRead } = {}) {
	const keep = KEEP[filter] || KEEP.all;
	const kept = (rows || []).filter((row) => keep(row, repoRead)).sort((SKILL_SORTS[sort] || SKILL_SORTS.score).compare);
	const pages = Math.max(1, Math.ceil(kept.length / SKILLS_PAGE_SIZE));
	const at = Math.min(Math.max(0, page), pages - 1);
	return { rows: kept.slice(at * SKILLS_PAGE_SIZE, (at + 1) * SKILLS_PAGE_SIZE), total: kept.length, pages, page: at };
}

// The list keeps its filter, sort and page while the owner opens a skill and comes back (until the page reloads).
export const skillsView = reactive({ filter: 'all', sort: 'score', page: 0 });
export const setFilter = (key) => {
	skillsView.filter = key;
	skillsView.page = 0;
};
export const setSort = (key) => {
	skillsView.sort = key;
	skillsView.page = 0;
};

// A `filter` in the address (the Harvest number cards open the list with it): one of the filters' keys starts the list
// on it, lowest score first, on page 1. Any other value is ignored. Returns true when it applied one.
export function applyFilterQuery(value) {
	if (typeof value !== 'string' || !SKILL_FILTERS.some((f) => f.key === value)) return false;
	Object.assign(skillsView, { filter: value, sort: 'score', page: 0 });
	return true;
}

// The two Harvest number cards (owner 5 Dec): from get_skills' counts and rows. "On this PC only" counts the skills whose
// only place is a PC.
export function skillCards(data) {
	const rows = data?.skills || [];
	const counts = data?.counts || {};
	return {
		below80: counts.below_80 ?? 0,
		of: counts.all ?? rows.length,
		belowSixty: rows.filter((row) => row.low_score).length,
		outside: counts.outside ?? 0,
		pcOnly: rows.filter((row) => row.lives_in?.length === 1 && row.lives_in[0].where === 'This PC only').length,
	};
}

export function dayLabel(iso) {
	const match = /^\d{4}-(\d{2})-(\d{2})/.exec(iso || '');
	return match && MONTHS[+match[1] - 1] ? `${+match[2]} ${MONTHS[+match[1] - 1]}` : '';
}

export const versionText = (row) => (row.versions ? `v${row.versions}` : 'not in git');

// "Examples 0/20" becomes the part and its fraction, the fraction shown quieter
export function weakestParts(text) {
	const match = /^(.*\S)\s+(\d+\/\d+)$/.exec(text || '');
	return match ? { part: match[1], fraction: match[2] } : { part: text || '', fraction: '' };
}

// One "lives in" place: its words, and a quiet note (a branch folder, else who holds it; the skills repo itself needs none)
export function placeParts(place) {
	const note = place.branch || (place.where === REPO ? '' : (place.people || []).join(', '));
	return { text: place.where, note, branch: Boolean(place.branch) };
}

// all of a skill's places in one line, for the narrow layout where the column moves under the name
export const placesText = (row) =>
	(row.lives_in || [])
		.map((place) => {
			const { text, note } = placeParts(place);
			return note ? `${text} ${note}` : text;
		})
		.join(', ');

export const barWidth = (score) => Math.min(100, Math.max(0, Number(score) || 0));
