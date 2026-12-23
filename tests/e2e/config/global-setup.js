import { request } from '@playwright/test';

import { RequestUtils } from '@wordpress/e2e-test-utils-playwright';

import { getPluginSlug } from '../utils/plugin-slug';

async function prepareSite({ storageState, baseURL }) {
	const storageStatePath =
		typeof storageState === 'string' ? storageState : undefined;

	const requestContext = await request.newContext({
		baseURL,
	});

	const requestUtils = new RequestUtils(requestContext, {
		storageStatePath,
		baseURL,
	});

	// Authenticate and save the storageState to disk.
	await requestUtils.setupRest();

	// Switch the theme before any other request. `switch_theme()` writes
	// `template` and `stylesheet` one after the other, and a request that
	// reads them in between takes the old theme for a child of the new one:
	// the default theme then requires its own files from empty-theme and
	// WordPress answers 500.
	await requestUtils.activateTheme('empty-theme');
	await requestUtils.activatePlugin('vpf-test-media');

	// Reset the test environment before running the tests.
	await Promise.all([
		// The plugin is mounted through `mappings` in `.wp-env.json`, which does
		// not activate it, so make sure it is on before the specs run.
		requestUtils.activatePlugin(getPluginSlug()),
		// Disable this test plugin as it's conflicting with some of the tests.
		// We already have reduced motion enabled and Playwright will wait for most of the animations anyway.
		requestUtils.deactivatePlugin(
			'gutenberg-test-plugin-disables-the-css-animations'
		),
		requestUtils.deleteAllPosts(),
		requestUtils.deleteAllBlocks(),
		requestUtils.resetPreferences(),
	]);

	// Activating the plugin makes the next admin page its welcome screen
	// (`Visual_Portfolio_Welcome_Screen::redirect_to_welcome_screen()`). Open
	// one here, so the first spec that opens the editor gets the editor.
	const adminPage = await requestContext.get('wp-admin/');
	await adminPage.dispose();

	await requestContext.dispose();
}

async function globalSetup(config) {
	const { sites } = config.metadata;
	await Promise.all(
		sites
			? sites.map((site) =>
					prepareSite({
						storageState: site.STORAGE_STATE_PATH,
						baseURL: site.WP_BASE_URL,
					})
				)
			: [prepareSite(config.projects[0].use)]
	);
}

export default globalSetup;
