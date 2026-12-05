import { createRouter, createWebHistory } from 'vue-router';
import { getTeam } from './data/team';
import generateRoutes from './objects/generateRoutes';
import partnerRoutes from './router/partner-routes';
import accountRoutes from './router/account-routes';
import messagingRoutes from './router/messaging-routes';
import session from './data/session';

let router = createRouter({
	history: createWebHistory('/dashboard/'),
	routes: [
		{
			path: '/',
			name: 'Home',
			component: () => import('./pages/Home.vue'),
			beforeEnter: (to, from, next) => {
				next({
					name: 'Welcome',
					query: {
						is_redirect: true,
					},
				});
			},
		},
		{
			path: '/welcome',
			name: 'Welcome',
			component: () => import('./pages/Welcome.vue'),
			meta: { hideSidebar: true },
		},
		{
			path: '/confirm-pin/:token',
			name: 'ConfirmPin',
			component: () => import('./pages/ConfirmPin.vue'),
			meta: { hideSidebar: true, isLoginPage: true },
		},
		{
			path: '/login',
			name: 'Login',
			component: () => import('./pages/LoginSignup.vue'),
			meta: { isLoginPage: true },
		},
		{
			path: '/signup',
			name: 'Signup',
			component: () => import('./pages/LoginSignup.vue'),
			meta: { isLoginPage: true },
		},
		{
			path: '/site-login',
			name: 'Site Login',
			component: () => import('./pages/SiteLogin.vue'),
			meta: { hideSidebar: true },
		},
		{
			path: '/setup-account/:requestKey/:joinRequest?',
			name: 'Setup Account',
			component: () => import('./pages/SetupAccount.vue'),
			props: true,
			meta: { isLoginPage: true },
		},
		{
			path: '/accept-invite/:requestKey/:joinRequest?',
			name: 'Team Invite',
			component: () => import('./pages/SetupAccount.vue'),
			props: true,
		},
		{
			path: '/reset-password/:requestKey',
			name: 'Reset Password',
			component: () => import('./pages/ResetPassword.vue'),
			props: true,
			meta: { isLoginPage: true },
		},
		{
			path: '/checkout/:secretKey',
			name: 'Checkout',
			component: () => import('./pages/Checkout.vue'),
			props: true,
			meta: {
				isLoginPage: true,
			},
		},
		{
			path: '/subscription/:site?',
			name: 'Subscription',
			component: () => import('./pages/Subscription.vue'),
			props: true,
			meta: {
				hideSidebar: true,
			},
		},
		{
			name: 'Enable2FA',
			path: '/enable-2fa',
			component: () => import('./pages/Enable2FA.vue'),
			props: true,
			meta: {
				hideSidebar: true,
			},
		},
		{
			name: 'New Site',
			path: '/sites/new',
			component: () => import('./pages/NewSite.vue'),
		},
		{
			name: 'Release Group New Site',
			path: '/groups/:bench/sites/new',
			component: () => import('./pages/NewSite.vue'),
			props: true,
		},
		{
			name: 'Server New Site',
			path: '/servers/:server/sites/new',
			component: () => import('./pages/NewSite.vue'),
			props: true,
		},
		{
			name: 'New Release Group',
			path: '/groups/new',
			component: () => import('./pages/NewReleaseGroup.vue'),
		},
		{
			name: 'Server New Release Group',
			path: '/servers/:server/groups/new',
			component: () => import('./pages/NewReleaseGroup.vue'),
			props: true,
		},
		{
			name: 'New Server',
			path: '/servers/new',
			component: () => import('./pages/NewServer.vue'),
		},
		{
			name: 'PartnerNewPayout',
			path: '/payment-payout/New',
			component: () => import('./pages/PartnerNewPayout.vue'),
		},
		...partnerRoutes,
		...accountRoutes,
		{
			name: 'Signup Create Site',
			path: '/create-site',
			redirect: { name: 'Home' },
			children: [
				{
					name: 'SignupAppSelector',
					path: 'app-selector',
					component: () => import('./pages/signup/AppSelector.vue'),
					meta: { hideSidebar: true },
				},
				{
					name: 'SignupSetup',
					path: ':productId/setup',
					component: () => import('./pages/signup/SetupSite.vue'),
					props: true,
					meta: { hideSidebar: true },
				},
				{
					name: 'SignupLoginToSite',
					path: ':productId/login-to-site',
					component: () => import('./pages/signup/LoginToSite.vue'),
					props: true,
					meta: { hideSidebar: true },
				},
			],
		},
		{
			name: 'Impersonate',
			path: '/impersonate/:teamId',
			component: () => import('./pages/Impersonate.vue'),
			props: true,
		},
		{
			name: 'InstallApp',
			path: '/install-app/:app',
			component: () => import('./pages/InstallApp.vue'),
			props: true,
		},
		{
			name: 'CreateSiteForMarketplaceApp',
			path: '/create-site/:app',
			component: () => import('./pages/CreateSiteForMarketplaceApp.vue'),
			props: true,
		},
		{
			name: 'NewSiteProgress',
			path: '/sites/new/progress/:siteGroupDeployName',
			component: () => import('./pages/NewSiteProgress.vue'),
			props: true,
		},
		{
			path: '/developer-reply/:marketplaceApp/:reviewId',
			name: 'ReplyMarketplaceApp',
			component: () =>
				import('./components/marketplace/ReplyMarketplaceApp.vue'),
			props: true,
		},
		{
			path: '/sql-playground',
			name: 'SQL Playground',
			component: () =>
				import('./pages/devtools/database/DatabaseSQLPlayground.vue'),
		},
		{
			path: '/enable-bench-groups',
			name: 'Enable Benches',
			component: () => import('./pages/EnableBenchGroups.vue'),
		},
		{
			path: '/enable-servers',
			name: 'Enable Servers',
			component: () => import('./pages/EnableServers.vue'),
		},
		{
			path: '/database-analyzer',
			name: 'DB Analyzer',
			component: () => import('./pages/devtools/database/DatabaseAnalyzer.vue'),
		},
		{
			path: '/binlog-browser',
			name: 'Binlog Browser',
			component: () => import('./pages/devtools/database/BinlogBrowser.vue'),
		},
		{
			path: '/log-browser/:mode?/:docName?/:logId?',
			name: 'Log Browser',
			component: () => import('./pages/devtools/log-browser/LogBrowser.vue'),
			props: true,
		},
		{
			path: '/dev-tools/mcp',
			name: 'MCP Panel',
			component: () => import('./pages/devtools/mcp/MCPPanel.vue'),
		},
		{
			path: '/backups/sites',
			name: 'Site Backups',
			component: () => import('./pages/backups/SiteBackups.vue'),
			props: true,
		},
		{
			path: '/backups/snapshots',
			name: 'Snapshots',
			component: () => import('./pages/backups/ServerSnapshots.vue'),
			props: true,
		},
		{
			path: '/deploy-times',
			name: 'Deploy Times',
			component: () => import('./pages/DeployTimes.vue'),
		},
		{
			path: '/watch-tower',
			redirect: '/watch-tower/overview',
		},
		{
			path: '/watch-tower/overview',
			name: 'Watch Tower Overview',
			component: () => import('./pages/watch-tower/Overview.vue'),
		},
		{
			path: '/watch-tower/clients/:site',
			name: 'Watch Tower Client',
			component: () => import('./pages/watch-tower/Client.vue'),
			props: true,
		},
		{
			path: '/watch-tower/apps',
			name: 'Watch Tower Apps',
			component: () => import('./pages/watch-tower/Apps.vue'),
		},
		{
			path: '/watch-tower/apps/:app',
			name: 'Watch Tower App',
			component: () => import('./pages/watch-tower/AppDetail.vue'),
			props: true,
		},
		{
			path: '/watch-tower/integrations',
			name: 'Watch Tower Integrations',
			component: () => import('./pages/watch-tower/Integrations.vue'),
		},
		{
			path: '/watch-tower/integrations/:site',
			name: 'Watch Tower Integration Tasks',
			component: () => import('./pages/watch-tower/IntegrationTasks.vue'),
			props: true,
		},
		{
			path: '/watch-tower/harvest',
			name: 'Watch Tower Harvest',
			component: () => import('./pages/watch-tower/Harvest.vue'),
		},
		{
			path: '/watch-tower/harvest/skills',
			name: 'Watch Tower Harvest Skills',
			component: () => import('./pages/watch-tower/HarvestSkills.vue'),
		},
		{
			path: '/watch-tower/harvest/:name',
			name: 'Watch Tower Harvest Item',
			component: () => import('./pages/watch-tower/HarvestItem.vue'),
			props: true,
		},
		{
			path: '/watch-tower/harvest/skills/:skill',
			name: 'Watch Tower Harvest Skill',
			component: () => import('./pages/watch-tower/HarvestSkill.vue'),
			props: true,
		},
		{
			path: '/backups/overview',
			name: 'Daman Overview',
			component: () => import('./pages/backups/BackupOverview.vue'),
			props: true,
		},
		{
			path: '/backups/servers',
			name: 'Daman Backup Jobs',
			component: () => import('./pages/backups/ServerBackups.vue'),
			props: true,
		},
		{
			path: '/backups/jobs',
			name: 'Daman Job Queue',
			component: () => import('./pages/backups/BackupJobs.vue'),
			props: true,
		},
		{
			path: '/backups/backup-servers',
			name: 'Daman Backup Servers',
			component: () => import('./pages/backups/BackupServers.vue'),
			props: true,
		},
		{
			path: '/backups/clients',
			name: 'Daman Clients',
			component: () => import('./pages/backups/BackupClients.vue'),
			props: true,
		},
		{
			path: '/backups/clients/:clientName',
			name: 'Daman Client Detail',
			component: () => import('./pages/backups/BackupClientDetail.vue'),
			props: true,
		},
		{
			path: '/backups/run-log',
			name: 'Daman Run Log',
			component: () => import('./pages/backups/BackupRunLog.vue'),
			props: true,
		},
		{
			path: '/backups/dr-restore',
			name: 'Daman DR Restore',
			component: () => import('./pages/backups/DRRestore.vue'),
			props: true,
		},
		{
			path: '/backups/restore-tests',
			name: 'Daman Restore Tests',
			component: () => import('./pages/backups/RestoreTests.vue'),
			props: true,
		},
		{
			path: '/backups/alerts',
			name: 'Daman Backup Alerts',
			component: () => import('./pages/backups/BackupAlerts.vue'),
			props: true,
		},
		{
			path: '/dev-overview',
			name: 'Dev Overview',
			component: () => import('./pages/DevOverview.vue'),
			props: true,
		},
		{
			path: '/code-health',
			name: 'Code Health',
			component: () => import('./pages/CodeHealth.vue'),
		},
		{
			// :tab? deep-links each Admin Panel tab from the sidebar group.
			// Vue Router 4 ranks the static /admin/mcp above this dynamic route.
			path: '/admin/:tab?',
			name: 'Admin Panel',
			component: () => import('./pages/AdminPanel.vue'),
		},
		{
			path: '/admin/mcp',
			name: 'Admin Panel MCP',
			component: () => import('./pages/admin/AdminPanelMcp.vue'),
		},
		{
			path: '/tessera/:tab?',
			name: 'TesseraAdmin',
			component: () => import('./pages/TesseraAdmin.vue'),
		},
		{
			path: '/customers/:tab?',
			name: 'CustomersAdmin',
			component: () => import('./pages/CustomersAdmin.vue'),
		},
		{
			path: '/infrastructure',
			name: 'Infrastructure',
			component: () => import('./pages/infrastructure/InfraDashboard.vue'),
		},
		{
			path: '/telephony',
			name: 'Telephony',
			component: () => import('./pages/telephony/TelephonyDashboard.vue'),
		},
		...messagingRoutes,
		{
			path: '/notifications',
			name: 'NotificationsFeed',
			component: () => import('./pages/notifications/Notifications.vue'),
		},
		...generateRoutes(),
		// TODO: makeshift redirect fixes for /insights paths
		{
			path: '/sites/:site/insights/overview',
			redirect: (to) => ({
				path: `/sites/${to.params.site}/overview`,
			}),
		},
		{
			path: '/sites/:site/insights/apps',
			redirect: (to) => ({
				path: `/sites/${to.params.site}/apps`,
			}),
		},
		{
			path: '/sites/:site/insights/domains',
			redirect: (to) => ({
				path: `/sites/${to.params.site}/domains`,
			}),
		},
		{
			path: '/sites/:site/insights/backups',
			redirect: (to) => ({
				path: `/sites/${to.params.site}/backups`,
			}),
		},
		{
			path: '/sites/:site/insights/site-config',
			redirect: (to) => ({
				path: `/sites/${to.params.site}/site-config`,
			}),
		},
		{
			path: '/sites/:site/insights/actions',
			redirect: (to) => ({
				path: `/sites/${to.params.site}/actions`,
			}),
		},
		{
			path: '/sites/:site/insights/updates',
			redirect: (to) => ({
				path: `/sites/${to.params.site}/updates`,
			}),
		},
		{
			path: '/sites/:site/insights/activity',
			redirect: (to) => ({
				path: `/sites/${to.params.site}/activity`,
			}),
		},
		{
			path: '/:pathMatch(.*)*',
			name: '404',
			component: () => import('./pages/404.vue'),
		},
	],
});

router.beforeEach(async (to, from, next) => {
	let isLoggedIn =
		document.cookie.includes('user_id') &&
		!document.cookie.includes('user_id=Guest');

	let hasTeamPrivileges = !!window.default_team;
	let goingToLoginPage = to.matched.some((record) => record.meta.isLoginPage);

	if (isLoggedIn && hasTeamPrivileges) {
		await waitUntilTeamLoaded();
		let $team = getTeam();
		let onboardingComplete = $team.doc.onboarding.complete;
		let defaultRoute = 'Site List';

		// identify user in posthog
		if (window.posthog?.__loaded) {
			try {
				window.posthog.identify($team.doc.user, {
					app: 'frappe_cloud',
				});
			} catch (e) {
				console.error(e);
			}
		}

		// if team owner/admin enforce 2fa and user has not enabled 2fa, redirect to enable 2fa
		const Enable2FARoute = 'Enable2FA';
		if (
			to.name !== Enable2FARoute &&
			!$team.doc.is_desk_user &&
			$team.doc.enforce_2fa &&
			!$team.doc.user_info.is_2fa_enabled
		) {
			next({ name: Enable2FARoute });
			return;
		}

		// if team owner/admin doesn't enforce 2fa don't allow user to visit Enable2FA route
		if (to.name === Enable2FARoute && !$team.doc.enforce_2fa) {
			next({ name: defaultRoute });
			return;
		}

		if (to.name.startsWith('Release Group')) {
			if (!$team.doc.benches_enabled)
				try {
					await $team.setValue.submit({ benches_enabled: 1 });
				} catch (e) {
					console.warn('Auto-enable benches failed:', e);
				}
			if (!onboardingComplete) {
				next({ name: 'Enable Benches' });
				return;
			}
		} else if (to.name === 'Enable Benches' && onboardingComplete) {
			next({ name: 'Release Group List' });
		}

		if (to.name.startsWith('Server')) {
			if (!$team.doc.servers_enabled)
				try {
					await $team.setValue.submit({ servers_enabled: 1 });
				} catch (e) {
					console.warn('Auto-enable servers failed:', e);
				}
			if (!onboardingComplete) {
				next({ name: 'Enable Servers' });
				return;
			}
		} else if (to.name === 'Enable Server' && onboardingComplete) {
			next({ name: 'Server List' });
		}

		if (goingToLoginPage) {
			if (to.name == 'Signup' && to.query?.product) {
				next({
					name: 'SignupSetup',
					params: { productId: to.query.product },
				});
			}
			if (to.name == 'Setup Account') {
				next({ name: 'Team Invite', params: to.params });
			}
			next({ name: defaultRoute });
		} else {
			next();
		}
	} else {
		if (goingToLoginPage) {
			next();
		} else {
			if (to.name == 'Site Login') {
				next();
			} else if (!hasTeamPrivileges) {
				logoutWithTeamError();
			} else {
				next({ name: 'Login', query: { redirect: to.href } });
			}
		}
	}
});

function waitUntilTeamLoaded() {
	// One-shot recovery for stale localStorage.current_team: if the team
	// resource errors (PermissionError or ValidationError), reset to
	// window.default_team and reload before logging the user out. Most
	// failures here are users hitting a team they were previously a member
	// of — switching back to the default team works without a re-login.
	return new Promise((resolve) => {
		let attempts = 0;
		let triedDefaultFallback = false;
		let interval = setInterval(() => {
			let team = getTeam();
			if (team?.doc) {
				clearInterval(interval);
				resolve();
			} else if (team?.get?.error) {
				const exc = team?.get?.error?.exc_type;
				const isPermOrValidation =
					exc === 'ValidationError' || exc === 'PermissionError';
				const currentTeam = localStorage.getItem('current_team');
				const canFallback =
					!triedDefaultFallback &&
					window.default_team &&
					currentTeam !== window.default_team;
				if (isPermOrValidation && canFallback) {
					// Stale localStorage — reset to default and let the page reload
					// re-create the resource with the right name.
					triedDefaultFallback = true;
					clearInterval(interval);
					localStorage.setItem('current_team', window.default_team);
					window.location.reload();
					return;
				}
				if (isPermOrValidation) {
					// Team error does NOT mean session is invalid — clear stale team and
					// redirect to Desk rather than destroying the session.
					clearInterval(interval);
					localStorage.removeItem("current_team");
					window.location.href = "/app";
					return;
				}
			}
			// Safety cap: 5s of polling without resolution -> give up.
			if (++attempts > 50) {
				clearInterval(interval);
				logoutWithTeamError();
			}
		}, 100);
	});
}

function logoutWithTeamError() {
	session.logout.submit();
	router.push({ name: 'Login', query: { reason: 'INVALID_TEAM' } });
}

export default router;
