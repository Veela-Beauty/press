// Harvest page helpers (prototype PRS-SP-36): pure, so vitest checks them without a browser. Ages come from the
// server in hours (site time), so the browser's own clock and time zone never change them.

export function ageText(hours) {
	const h = Math.max(0, Math.floor(hours || 0));
	return h >= 24 ? `${Math.floor(h / 24)} d ago` : `${Math.max(1, h)} h ago`;
}

export function oldestText(rows) {
	if (!rows.length) return 'nothing waiting';
	const days = Math.floor((rows[0].age_hours || 0) / 24);
	if (!days) return 'oldest today';
	return `oldest ${days} day${days === 1 ? '' : 's'}`;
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
