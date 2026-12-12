const { statSync } = require('node:fs');
const { globSync } = require('glob');

const vendorFiles = require('./vendor-files');

function getRuntimeFiles() {
	const templateStyles = globSync('templates/**/style.scss', {
		posix: true,
	}).flatMap((file) => [
		file.replace(/\.scss$/, '.css'),
		file.replace(/\.scss$/, '-rtl.css'),
	]);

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
		...templateStyles,
	];
}

if (require.main === module) {
	process.exitCode = Number(
		getRuntimeFiles().some(
			(file) => !statSync(file, { throwIfNoEntry: false })?.isFile()
		)
	);
}

module.exports = getRuntimeFiles;
