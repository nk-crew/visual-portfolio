const {
	createLintStagedConfig,
} = require('@nk-crew/plugin-toolkit/lint-staged');

const config = createLintStagedConfig({ ignore: ['!**/templates/**/*'] });

// Biome also formats Markdown and YAML, which the toolkit's config leaves out.
config['**/*.{md,yml,yaml}'] =
	'biome check --write --no-errors-on-unmatched --files-ignore-unknown=true';

module.exports = config;
