const assert = require('node:assert/strict');
const { readFileSync, statSync } = require('node:fs');
const { test } = require('node:test');
const AdmZip = require('adm-zip');
const { globSync } = require('glob');

const getRuntimeFiles = require('../../build-tools/runtime-files');

const plugin = 'visual-portfolio';
const stage = `dist-zip/${plugin}`;
const zip = `dist-zip/${plugin}.zip`;
const entries = new AdmZip(zip)
	.getEntries()
	.filter((entry) => !entry.isDirectory);
const zipFiles = entries.map((entry) => entry.entryName).sort();

test('the ZIP contains the same files staged for WordPress.org', () => {
	const staged = globSync('**/*', { cwd: stage, nodir: true, posix: true })
		.map((file) => `${plugin}/${file}`)
		.sort();
	assert.deepEqual(zipFiles, staged);
	for (const entry of entries) {
		const contents = readFileSync(`dist-zip/${entry.entryName}`);
		assert(
			entry.getData().equals(contents),
			`Wrong contents in ${entry.entryName}`
		);
	}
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
		assert(statSync(`${stage}/${file}`).size, `Empty ${file}`);
	}
});
