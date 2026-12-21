const path = require('path');

const gulp = require('gulp');
const zip = require('gulp-zip').default;
const { deleteAsync } = require('del');
const { globSync } = require('glob');
const changeFileContent = require('gulp-change-file-content');
const yargs = require('yargs');
const parseVersionString = require('parse-version-string').default;

const pkg = require('./package.json');
const vendorFiles = require('./build-tools/vendor-files');

const currentVersion = pkg.version;
const currentVersionData = parseVersionString(pkg.version);
const bumpFiles = {
	// Version in the package file.
	'./package.json': /("version": ")[0-9][0-9.a-zA-Z-]*(",$)/gm,
	// Version in the readme file.
	'./readme.txt': /(^\* Stable tag: )[0-9][0-9.a-zA-Z-]*($)/gm,
	'./class-visual-portfolio.php': [
		// Version in the file header.
		/(\* Version:\s\s+)[0-9][0-9.a-zA-Z-]*($)/gm,

		// Version in the constant definition.
		/(define\( 'VISUAL_PORTFOLIO_VERSION', ').*(' \);$)/gm,
	],
};

const zipPluginName = 'visual-portfolio';
const zipDist = 'dist-zip';
const vendorDestinations = vendorFiles.map(({ destination }) => destination);
const zipFiles = [
	'assets/{admin,css,images,js}/**/*',
	'assets/vendor/{conditionize,select2,swiper-5-3-6}/**/*',
	'assets/vendor/readme.md',
	...vendorDestinations,
	'classes/**/*',
	'gutenberg/**/*',
	'templates/**/*',
	'vendors/**/*',
	'build/**/*',
	'languages/visual-portfolio.pot',
	'languages/visual-portfolio.json',
	'index.php',
	'uninstall.php',
	'CHANGELOG.md',
	'class-visual-portfolio.php',
	'LICENSE.txt',
	'README.md',
	'readme.txt',
	'wpml-config.xml',
];

// Bump current version number.
//  gulp bump --type major       : bumps 1.0.0
//  gulp bump --type minor       : bumps 0.1.0
//  gulp bump --type patch       : bumps 0.0.2
//  gulp bump --type prerelease  : bumps 0.0.1-alpha.2
gulp.task('bump', (done) => {
	let newVersion = '';

	const { argv } = yargs(process.argv.slice(2));
	const { major, minor, preReleaseType, preReleaseIncrement } =
		currentVersionData;
	let { patch } = currentVersionData;

	switch (argv.type) {
		case 'major':
			newVersion = `${(major || 0) + 1}.0.0`;
			break;
		case 'minor':
			newVersion = `${major || 0}.${(minor || 0) + 1}.0`;
			break;
		case 'prerelease':
			if (!preReleaseIncrement) {
				patch = (patch || 0) + 1;
			}

			newVersion = `${major || 0}.${minor || 0}.${patch || 0}-${
				preReleaseType || 'alpha'
			}.${(preReleaseIncrement || 0) + 1}`;
			break;

		// patch
		default:
			newVersion = `${major || 0}.${minor || 0}.${(patch || 0) + 1}`;
			break;
	}

	Object.keys(bumpFiles).forEach((src) => {
		gulp.src(src)
			.pipe(
				changeFileContent((content) => {
					if (!Array.isArray(bumpFiles[src])) {
						bumpFiles[src] = [bumpFiles[src]];
					}

					bumpFiles[src].forEach((reg) => {
						content = content.replace(reg, `$1${newVersion}$2`);
					});

					return content;
				})
			)
			.pipe(
				gulp.dest((file) => {
					return path.dirname(file.path);
				})
			);
	});

	// eslint-disable-next-line no-console
	console.log(
		`Bumped version from %cv${currentVersion}%c to %cv${newVersion}`,
		'color: #f08d49',
		'',
		'color: #7ec699'
	);

	done();
});

gulp.task('zip-clean', () => {
	return deleteAsync([
		zipDist,
		'build',
		'templates/**/style{,-rtl}.css',
		...vendorDestinations,
	]);
});

gulp.task('zip-copy-files', () => {
	return gulp
		.src(globSync(zipFiles, { nodir: true, posix: true }), {
			base: './',
			encoding: false,
		})
		.pipe(gulp.dest(`${zipDist}/${zipPluginName}`));
});

gulp.task('zip-pack', () => {
	return gulp
		.src(`${zipDist}/${zipPluginName}/**/*`, {
			nodir: true,
			base: zipDist,
			encoding: false,
		})
		.pipe(zip(`${zipPluginName}.zip`))
		.pipe(gulp.dest(zipDist));
});

gulp.task('zip', gulp.series('zip-copy-files', 'zip-pack'));
