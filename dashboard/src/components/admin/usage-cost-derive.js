// Pure display helpers of the Usage & Cost tab (AiUsageCost.vue).

export function fmtTokens(n) {
	const v = Number(n) || 0;
	if (v >= 100000) return (v / 1e6).toFixed(2) + ' M';
	if (v >= 1000) return Math.round(v / 1000) + ' K';
	return String(v);
}

export function fmtUsd(x) {
	return '$' + (Number(x) || 0).toFixed(2);
}

// null means the seat has no limit or budget to measure against.
export function shareText(pct) {
	if (pct == null) return '-';
	if (pct > 0 && pct < 1) return '<1%';
	return Math.round(pct) + '%';
}

export function shareWidth(pct) {
	if (pct == null) return '0%';
	return Math.min(100, Math.max(0, pct)) + '%';
}

export const FIRST_ROWS = 15;

// The seats shown: the first FIRST_ROWS (the list is sorted, most tokens first), or all of them.
export function visibleRows(rows, showAll, limit = FIRST_ROWS) {
	return showAll ? rows : rows.slice(0, limit);
}
