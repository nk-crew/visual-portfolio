const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { test } = require('node:test');
const { globSync } = require('glob');

const vendorFiles = require('../../build-tools/vendor-files');

const plugin = 'visual-portfolio';
const stage = `dist-zip/${plugin}`;
const zip = `dist-zip/${plugin}.zip`;
const zipFiles = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' })
	.trimEnd()
	.split('\n')
	.filter((file) => !file.endsWith('/'))
	.sort();

test('the ZIP contains the same files staged for WordPress.org', () => {
	execFileSync('unzip', ['-tq', zip]);
	const staged = globSync('**/*', { cwd: stage, nodir: true })
		.map((file) => `${plugin}/${file}`)
		.sort();
	assert.deepEqual(zipFiles, staged);
});

test('the package contains the plugin entry points and generated runtime files', () => {
	const files = new Set(zipFiles);
	const templateStyles = globSync('templates/**/style.scss').flatMap(
		(file) => [
			file.replace(/\.scss$/, '.css'),
			file.replace(/\.scss$/, '-rtl.css'),
		]
	);

	for (const file of [
		'class-visual-portfolio.php',
		'index.php',
		'uninstall.php',
		'readme.txt',
		'build/assets/js/main.js',
		'build/assets/js/main.asset.php',
		'build/assets/admin/pages/saved-layouts.js',
		'build/assets/admin/pages/saved-layouts.asset.php',
		'build/gutenberg/index.js',
		'build/gutenberg/index.asset.php',
		'build/gutenberg/blocks/loop/view.js',
		'build/gutenberg/blocks/loop/view.asset.php',
		'assets/vendor/conditionize/conditionize.min.js',
		'assets/vendor/select2/select2.min.js',
		'assets/vendor/swiper-5-3-6/swiper.min.css',
		'languages/visual-portfolio.pot',
		'languages/visual-portfolio.json',
		...vendorFiles.map(({ destination }) => destination),
		...templateStyles,
	]) {
		assert(files.has(`${plugin}/${file}`), `Missing ${file}`);
	}
});
