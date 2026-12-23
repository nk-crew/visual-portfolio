import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createPlaywrightConfig } from '@nk-crew/plugin-toolkit/playwright';
import { defineConfig } from '@playwright/test';

// `build-tools/test-sites.js` starts one site per worker and lists their
// environments in this file. Playwright loads this config again in every
// worker, which is where each one takes its own site.
const sites = process.env.VP_TEST_SITES
	? JSON.parse(readFileSync(process.env.VP_TEST_SITES, 'utf8'))
	: null;
if (sites) {
	Object.assign(
		process.env,
		sites[Number(process.env.TEST_PARALLEL_INDEX || 0)]
	);
}

const config = defineConfig(
	createPlaywrightConfig({
		testDir: fileURLToPath(new URL('./specs', `file:${__filename}`).href),
		globalSetup: fileURLToPath(
			new URL('./config/global-setup.js', `file:${__filename}`).href
		),
		reporters: [
			'./config/flaky-tests-reporter.js',
			...(process.env.PLAYWRIGHT_JSON_OUTPUT_FILE ? ['json'] : []),
		],
		overrides: sites ? { workers: sites.length, metadata: { sites } } : {},
	})
);

export default config;
