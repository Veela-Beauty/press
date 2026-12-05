// Pure helpers for GatewayBlockList.vue (data from sanad_ai_control_center.gateway.blocklist_api.get_block_list).
export const POLL_MS = 15000;
export const POLL_MAX_MS = 3 * 60 * 1000;

export const NGINX_FAIL = 'The last change was not applied: nginx refused the list, so the previous list is back. Nothing else changed.';

const capitalise = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : '');

export function rowsOf(data) {
	const pending = new Set(data?.pending || []);
	return (data?.blocked || []).map((r) => ({ ip: r.ip, why: capitalise(r.why), when: r.when, pending: pending.has(r.ip) }));
}

// The server writes the failure as a plain sentence; show it as written.
export function failText(status) {
	return status?.message?.trim() || NGINX_FAIL;
}

export function subText(n) {
	return `${n} blocked at the gateway · nginx deny list`;
}

export function failed(status) {
	return !!status && status.ok === false;
}

// IPs we waited on that have left the list: the gateway applied the change.
export function appliedIps(waiting, data) {
	const blocked = new Set((data?.blocked || []).map((r) => r.ip));
	return (waiting || []).filter((ip) => !blocked.has(ip));
}

// Keep reloading while a change is still waiting, for at most three minutes from `since`.
function unsettled(data, waiting) {
	const blocked = new Set((data.blocked || []).map((r) => r.ip));
	return (data.pending || []).length > 0 || (waiting || []).some((ip) => blocked.has(ip));
}

export function shouldPoll({ data, waiting, since, now }) {
	if (!data || now - since >= POLL_MAX_MS) return false;
	return unsettled(data, waiting);
}

// The three minutes ended and a change is still not applied.
export function gaveUp({ data, waiting, since, now }) {
	return !!data && now - since >= POLL_MAX_MS && unsettled(data, waiting);
}

export function errorOf(error) {
	return error?.messages?.[0] || error?.message || 'Something went wrong';
}
