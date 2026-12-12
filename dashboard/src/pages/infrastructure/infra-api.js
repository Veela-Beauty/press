import { reactive } from 'vue';
import { createResource } from 'frappe-ui';

// In-flight unit actions (unit _id -> 'stopping' ...), shared so collapsing and re-opening
// a server row mid-action keeps its buttons disabled.
export const unitBusy = reactive({});

// Polled read of the whole infra tree (server-side cache, cleared after a unit action).
export function useInfraTree() {
	return createResource({ url: 'press.api.infra_board.get_infra_tree', auto: true });
}

// Exposure Watch's last hourly result: the Security rows of Needs attention (System Manager only).
export function useSecurityFindings() {
	return createResource({ url: 'press.api.infra_board.get_security_findings', auto: true });
}

// Server security from the Watch Tower Hub (decision D17): the Wazuh numbers per server and the open Critical and
// High findings. A GET: the hub method answers GET only. When the hub app is not on this site the call fails and the
// page says so (NeedsAttention's note); it never shows a clean list on missing data.
export function useServerSecurity() {
	return createResource({
		url: 'sanad_ai_control_center.watch_tower_hub.servers.get_server_security',
		method: 'GET',
		auto: true,
	});
}

// Gate-0 preflight: is the managed-host control plane provisioned? Drives the
// banner that tells an operator what is missing instead of a silent "Unreachable".
export function useGate0Status() {
	return createResource({ url: 'press.api.infra_board.gate0_status', auto: true });
}

// Promise wrapper for a one-shot whitelisted call (mirrors utils/backupApi.js). POST unless a method is given.
function call(url, params, method) {
	return new Promise((resolve, reject) => {
		const r = createResource({ url, method, onSuccess: resolve, onError: reject });
		r.submit(params);
	});
}

export const unitAction = (host, unit_id, action) =>
	call('press.api.infra_board.host_unit_action', { host, unit_id, action });
export const unitLog = (host, unit_id, tail = 200) =>
	call('press.api.infra_board.get_host_log', { host, unit_id, tail });
export const testConnection = (host) => call('press.api.infra_board.test_connection', { host });
export const addHost = (p) => call('press.api.infra_board.add_managed_host', p);

// Bench SSH access on the Security tab (System Manager only): one read, two changes
export const getBenchSshState = () => call('press.api.bench_ssh.get_state', undefined, 'GET');
export const addBenchSshAddress = (p) => call('press.api.bench_ssh.add_address', p);
export const removeBenchSshAddress = (address) => call('press.api.bench_ssh.remove_address', { address });
