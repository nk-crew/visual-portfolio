const { createHash } = require('node:crypto');
const {
	existsSync,
	statSync,
	readFileSync,
	writeFileSync,
} = require('node:fs');
const { globSync } = require('glob');

const vendorFiles = require('./vendor-files');

function getRuntimeFiles() {
	const styleEntries = [
		'build/assets/css/main',
		'build/assets/admin/pages/saved-layouts',
		'build/gutenberg/index',
		'build/gutenberg/blocks/loop/style',
		...globSync('templates/**/style.scss', { posix: true }).map((file) =>
			file.replace(/\.scss$/, '')
		),
	];

	return [
		'build/assets/js/main.js',
		'build/assets/js/main.asset.php',
		'build/assets/admin/pages/saved-layouts.js',
		'build/assets/admin/pages/saved-layouts.asset.php',
		'build/gutenberg/index.js',
		'build/gutenberg/index.asset.php',
		'build/gutenberg/blocks/loop/view.js',
		'build/gutenberg/blocks/loop/view.asset.php',
		...vendorFiles.map(({ destination }) => destination),
		...styleEntries.flatMap((entry) => [
			`${entry}.css`,
			`${entry}-rtl.css`,
		]),
	];
}

if (require.main === module) {
	const recording = process.argv[2] === '--record';
	if (!recording && existsSync('build/runtime.js')) {
		// WordPress uses this file to detect the hot reload server.
		process.exit(0);
	}
	const missing = getRuntimeFiles().find(
		(file) => !statSync(file, { throwIfNoEntry: false })?.size
	);
	const stamp = 'node_modules/.build-inputs';
	const hash = createHash('sha256');
	for (const file of globSync(
		[
			'package.json',
			'package-lock.json',
			'webpack.config.js',
			'{assets,gutenberg,templates,build-tools}/**/*.{js,jsx,ts,tsx,json,scss,svg}',
		],
		{
			nodir: true,
			ignore: ['**/node_modules/**', '**/vendor/**', '**/build/**'],
		}
	).sort()) {
		hash.update(file).update(readFileSync(file));
	}
	const inputs = hash.digest('hex');
	if (recording) {
		if (missing) {
			throw new Error(`Missing build output: ${missing}`);
		}
		writeFileSync(stamp, inputs);
	} else if (
		missing ||
		!existsSync(stamp) ||
		readFileSync(stamp, 'utf8') !== inputs
	) {
		process.exitCode = 1;
	}
}

module.exports = getRuntimeFiles;
