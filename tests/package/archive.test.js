const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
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

test('restart after a stopped watcher requires a fresh build', (t) => {
	const cwd = mkdtempSync(join(tmpdir(), 'webpack-restart-'));
	t.after(() => rmSync(cwd, { recursive: true, force: true }));
	mkdirSync(join(cwd, 'build'));
	mkdirSync(join(cwd, 'node_modules'));
	writeFileSync(join(cwd, 'build/runtime.js'), 'runtime');
	const stamp = join(cwd, 'node_modules/.build-inputs');
	const script = require.resolve('../../build-tools/runtime-files.js');
	writeFileSync(stamp, `watch:${process.pid}`);
	const live = spawnSync(process.execPath, [script], { cwd });
	assert.equal(live.status, 0);
	writeFileSync(stamp, `watch:${live.pid}`);
	const stopped = spawnSync(process.execPath, [script], { cwd });
	assert.equal(stopped.stderr.toString(), '');
	assert.equal(stopped.status, 1);
});
