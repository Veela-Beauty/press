// Pure helpers for GatewayBlockList.vue (data from sanad_ai_control_center.gateway.blocklist_api.get_block_list).
export const POLL_MS = 15000;
export const POLL_MAX_MS = 3 * 60 * 1000;

export function rowsOf(data) {
	const pending = new Set(data?.pending || []);
	return (data?.blocked || []).map((r) => ({ ip: r.ip, why: r.why, when: r.when, pending: pending.has(r.ip) }));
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
export function shouldPoll({ data, waiting, since, now }) {
	if (!data || now - since >= POLL_MAX_MS) return false;
	const blocked = new Set((data.blocked || []).map((r) => r.ip));
	return (data.pending || []).length > 0 || (waiting || []).some((ip) => blocked.has(ip));
}

export function errorOf(error) {
	return error?.messages?.[0] || error?.message || 'Something went wrong';
}
