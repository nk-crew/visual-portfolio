const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { createServer } = require('node:http');
const { promisify } = require('node:util');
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

// Apache's mod_substitute breaks a response with a line above 1 MB.
test('no generated script has a line longer than 500,000 characters', () => {
	const scripts = entries.filter((entry) =>
		/^visual-portfolio\/build\/.*\.js$/.test(entry.entryName)
	);
	assert(scripts.length > 0);
	for (const script of scripts) {
		const lines = script.getData().toString().split('\n');
		assert(
			lines.every((line) => line.length <= 500000),
			`Long line in ${script.entryName}`
		);
	}
});

test('the release declares an editor script for every public block', () => {
	const blocks = entries.filter(
		(entry) =>
			entry.entryName.startsWith(`${plugin}/gutenberg/`) &&
			entry.entryName.endsWith('/block.json') &&
			!entry.entryName.startsWith(`${plugin}/gutenberg/layouts-editor/`)
	);
	assert(blocks.length > 0);
	for (const block of blocks) {
		const { editorScript } = JSON.parse(block.getData().toString());
		assert.equal(
			editorScript,
			'visual-portfolio-gutenberg',
			block.entryName
		);
	}
});

test('local startup reuses only the active webpack server', async (t) => {
	const cwd = mkdtempSync(join(tmpdir(), 'webpack-restart-'));
	t.after(() => rmSync(cwd, { recursive: true, force: true }));
	mkdirSync(join(cwd, 'build'));
	mkdirSync(join(cwd, 'node_modules'));
	const stamp = join(cwd, 'node_modules/.webpack-watch');
	const script = require.resolve('../../build-tools/runtime-files.js');
	const probe = () =>
		promisify(execFile)(process.execPath, [script], { cwd });
	const server = createServer((request, response) => {
		assert.equal(request.method, 'HEAD');
		assert.equal(request.url, '/runtime.js');
		response.writeHead(204, { 'X-Webpack-Build': 'abc123' });
		response.end();
	});
	await new Promise((resolve) => server.listen(0, 'localhost', resolve));
	t.after(() => server.close());
	const { port } = server.address();
	writeFileSync(stamp, `watch:${port}:abc123`);
	await probe();
	writeFileSync(join(cwd, 'node_modules/.build-inputs'), 'other build');
	writeFileSync(join(cwd, 'build/runtime.js'), 'runtime');
	await probe();
	writeFileSync(stamp, `watch:${port}:def456`);
	await assert.rejects(probe, { code: 1, stderr: '' });
	writeFileSync(stamp, `watch:${port}:abc123`);
	await new Promise((resolve) => server.close(resolve));
	await assert.rejects(probe, { code: 1, stderr: '' });
});
