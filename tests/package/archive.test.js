const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { test } = require('node:test');
const { globSync } = require('glob');

const getRuntimeFiles = require('../../build-tools/runtime-files');

const plugin = 'visual-portfolio';
const stage = `dist-zip/${plugin}`;
const zip = `dist-zip/${plugin}.zip`;
const zipFiles = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' })
	.trimEnd()
	.split(/\r?\n/)
	.filter((file) => !file.endsWith('/'))
	.sort();

test('the ZIP contains the same files staged for WordPress.org', () => {
	execFileSync('unzip', ['-tq', zip]);
	const staged = globSync('**/*', { cwd: stage, nodir: true, posix: true })
		.map((file) => `${plugin}/${file}`)
		.sort();
	assert.deepEqual(zipFiles, staged);
});

test('the package contains the plugin entry points and generated runtime files', () => {
	const files = new Set(zipFiles);
	for (const file of [
		'class-visual-portfolio.php',
		'index.php',
		'uninstall.php',
		'readme.txt',
		'assets/vendor/conditionize/conditionize.min.js',
		'assets/vendor/select2/select2.min.js',
		'assets/vendor/swiper-5-3-6/swiper.min.css',
		'languages/visual-portfolio.pot',
		'languages/visual-portfolio.json',
		...getRuntimeFiles(),
	]) {
		assert(files.has(`${plugin}/${file}`), `Missing ${file}`);
	}
});
