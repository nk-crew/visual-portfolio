/**
 * Disposable WordPress sites for the checks that run in parallel: every
 * Playwright worker and every PHPUnit process gets its own.
 *
 * They match the site `@nk-crew/plugin-toolkit` makes with wp-env: the same
 * images, `.wp-env.json`, constants and plugins. wp-env starts one site, and
 * first builds images with a compiler, Git and Composer, which no test uses.
 *
 * Only Node's own modules here: CI starts the sites before it installs packages.
 */
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const { createServer } = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');

const root = path.resolve(__dirname, '../..');
const uid = process.getuid?.() ?? 1000;
const gid = process.getgid?.() ?? 1000;
const pluginDirectory = '/var/www/html/wp-content/plugins/visual-portfolio';

// Ends the commands still running when the sites stop.
const stopping = new AbortController();
const execute = promisify(execFile);
const exec = (command, args, options) =>
	execute(command, args, {
		maxBuffer: 64 * 1024 * 1024,
		signal: stopping.signal,
		...options,
	});
const docker = (...args) => exec('docker', args);

/** Runs a Docker command to its end, also after Ctrl+C. */
function dockerToTheEnd(...args) {
	return new Promise((resolve, reject) => {
		const output = { stdout: '', stderr: '' };
		// Detached, because the terminal sends Ctrl+C to the whole group.
		const child = spawn('docker', args, {
			detached: true,
			stdio: ['ignore', 'pipe', 'pipe'],
		});
		for (const stream of ['stdout', 'stderr']) {
			child[stream].on('data', (chunk) => {
				output[stream] += chunk;
			});
		}
		child.once('error', reject).once('close', (code) => {
			if (code === 0) return resolve(output.stdout);
			reject(
				Object.assign(new Error(`docker ${args[0]} failed.`), output)
			);
		});
	});
}

/**
 * Creates containers. Docker finishes one whose command was killed, and nobody
 * would remove it.
 */
function create(...args) {
	stopping.signal.throwIfAborted();
	return dockerToTheEnd(...args);
}

// The process that writes there may take a moment to end.
const removeFolder = (folder) =>
	fs.promises.rm(folder, { recursive: true, force: true, maxRetries: 20 });

const curlOptions = [
	'-fsSL',
	'--connect-timeout',
	'10',
	'--retry',
	'3',
	'--retry-all-errors',
];

function readJson(file) {
	return JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
}

function images() {
	const php = process.env.WP_ENV_PHP_VERSION;
	return {
		mysql: 'mariadb:lts',
		wordpress: php ? `wordpress:php${php}` : 'wordpress:latest',
		cli: php ? `wordpress:cli-php${php}` : 'wordpress:cli',
	};
}

async function pullMissing(image) {
	try {
		await docker('image', 'inspect', image);
	} catch {
		await docker('pull', '--quiet', image);
	}
}

/**
 * The release to test, or nothing for trunk. `WP_ENV_CORE` takes
 * `WordPress/WordPress`, `WordPress/WordPress#<tag>` and the ZIP of a release.
 */
async function resolveRelease() {
	const core = process.env.WP_ENV_CORE || readJson('.wp-env.json').core;
	if (core) {
		const source =
			/^WordPress\/WordPress(?:#([\d.]+))?$/.exec(core) ||
			/^https:\/\/wordpress\.org\/wordpress-([\d.]+)\.zip$/.exec(core);
		if (!source) throw new Error(`Unsupported WordPress source: ${core}`);
		return source[1];
	}
	const { stdout } = await exec('curl', [
		...curlOptions,
		'https://api.wordpress.org/core/stable-check/1.0/',
	]);
	const versions = Object.entries(JSON.parse(stdout));
	return versions.find(([, status]) => status === 'latest')[0];
}

/**
 * Downloads a source tree. A release stays in the checkout's cache for the next
 * run; trunk moves, and CI starts empty, so those go into the run's folder.
 */
async function download(name, release, folder, fetchInto) {
	const target =
		release && !process.env.CI
			? path.join(
					root,
					'node_modules/.cache/test-sites',
					`${name}-${release}`
				)
			: path.join(folder, name);
	if (fs.existsSync(target)) return target;
	const partial = `${target}.${process.pid}`;
	fs.mkdirSync(partial, { recursive: true });
	try {
		await fetchInto(partial);
		fs.renameSync(partial, target);
	} finally {
		await removeFolder(partial);
	}
	return target;
}

function downloadCore(release, folder) {
	const ref = release ? `refs/tags/${release}` : 'HEAD';
	return download('wordpress', release, folder, async (target) => {
		const archive = path.join(folder, 'wordpress.tar.gz');
		await exec('curl', [
			...curlOptions,
			'--output',
			archive,
			`https://codeload.github.com/WordPress/WordPress/tar.gz/${ref}`,
		]);
		await exec('tar', [
			'-xzf',
			archive,
			'--strip-components=1',
			'-C',
			target,
		]);
	});
}

function downloadTestsLibrary(release, folder) {
	// WordPress calls a release X.Y, and wordpress-develop tags it X.Y.0.
	const tag = /^\d+\.\d+$/.test(release) ? `${release}.0` : release;
	return download('wordpress-tests', release, folder, async (target) => {
		await exec('git', [
			'clone',
			'--quiet',
			'--depth=1',
			'--filter=blob:none',
			'--sparse',
			`--branch=${tag || 'trunk'}`,
			'https://github.com/WordPress/wordpress-develop.git',
			target,
		]);
		await exec('git', [
			'-C',
			target,
			'sparse-checkout',
			'set',
			'tests/phpunit/includes',
			'tests/phpunit/data/themedir1',
		]);
	});
}

function defineConstants(constants) {
	return Object.entries(constants)
		.map(
			([name, value]) => `define( '${name}', ${JSON.stringify(value)} );`
		)
		.join('\n');
}

function constantsFor(url) {
	return {
		FS_METHOD: 'direct',
		SCRIPT_DEBUG: false,
		WP_ENVIRONMENT_TYPE: 'local',
		WP_PHP_BINARY: 'php',
		WP_TESTS_EMAIL: 'admin@example.org',
		WP_TESTS_TITLE: 'Test Blog',
		...readJson('.wp-env.json').config,
		WP_TESTS_DOMAIN: new URL(url).host,
		WP_SITEURL: url,
		WP_HOME: url,
	};
}

/**
 * The volumes of one copy of WordPress. Each site has its own, because uploads
 * and must-use plugins that a test writes would reach the others.
 */
async function createVolumes(run, name) {
	const directory = path.join(run.folder, name);
	await exec('cp', ['-R', await run.core, directory]);
	const { mappings, themes, env } = readJson('.wp-env.json');
	const mounts = { ...mappings, ...env.tests.mappings };
	for (const theme of themes) {
		mounts[`wp-content/themes/${path.basename(theme)}`] = theme;
	}
	return {
		directory,
		volumes: [
			`${directory}:/var/www/html`,
			`${path.join(run.folder, 'php.ini')}:/usr/local/etc/php/php.ini`,
			...Object.entries(mounts).map(
				([target, source]) =>
					`${path.resolve(root, source)}:/var/www/html/${target}`
			),
		],
	};
}

function databaseEnvironment(name) {
	return {
		WORDPRESS_DB_NAME: name,
		WORDPRESS_DB_USER: 'root',
		WORDPRESS_DB_PASSWORD: 'password',
	};
}

async function startDatabase(project, databases) {
	await create('network', 'create', project);
	await create(
		'run',
		'--detach',
		`--name=${project}-mysql`,
		`--network=${project}`,
		'--network-alias=mysql',
		'--env=MARIADB_ROOT_PASSWORD=password',
		// The data goes away with the container, so nothing waits for a disk.
		'--tmpfs=/var/lib/mysql',
		images().mysql,
		'--innodb-flush-log-at-trx-commit=0'
	);
	const sql = databases.map((name) => `CREATE DATABASE ${name};`).join('');
	const deadline = Date.now() + 120_000;
	for (;;) {
		try {
			// Over TCP: the server that prepares a new volume listens only on
			// the socket, and stops when it is done.
			return await docker(
				'exec',
				`${project}-mysql`,
				'mariadb',
				'--host=127.0.0.1',
				'--user=root',
				'--password=password',
				`--execute=${sql}`
			);
		} catch (error) {
			if (stopping.signal.aborted || Date.now() > deadline) throw error;
			await new Promise((resolve) => setTimeout(resolve, 250));
		}
	}
}

async function freePort() {
	const server = createServer();
	await new Promise((resolve) => server.listen(0, resolve));
	const { port } = server.address();
	await new Promise((resolve) => server.close(resolve));
	return port;
}

/**
 * Starts one site for the browser tests.
 *
 * @return {Promise<Object>} environment of the Playwright worker that uses it.
 */
async function startSite(run, name) {
	const port = await freePort();
	const url = `http://localhost:${port}`;
	const project = `${run.project}-${name}`;
	const compose = path.join(run.folder, `${name}.json`);
	const { directory, volumes } = await createVolumes(run, name);
	const environment = {
		...databaseEnvironment(name),
		WORDPRESS_CONFIG_EXTRA: defineConstants(constantsFor(url)),
	};
	fs.writeFileSync(
		path.join(directory, 'wp-cli.yml'),
		'apache_modules:\n  - mod_rewrite\n'
	);
	fs.writeFileSync(
		compose,
		JSON.stringify({
			services: {
				wordpress: {
					image: images().wordpress,
					// Apache needs the user to exist, or it stays root. It also
					// listens on the site's own port, for the requests WordPress
					// makes to itself.
					command: [
						'bash',
						'-ec',
						`groupadd -o -g ${gid} host
						useradd -lo -u ${uid} -g host host
						echo 'Listen ${port}' >> /etc/apache2/ports.conf
						sed -i 's|<VirtualHost \\*:80>|<VirtualHost *:80 *:${port}>|' /etc/apache2/sites-enabled/000-default.conf
						exec docker-entrypoint.sh apache2-foreground`,
					],
					ports: [`${port}:80`],
					environment: {
						...environment,
						APACHE_RUN_USER: `#${uid}`,
						APACHE_RUN_GROUP: `#${gid}`,
					},
					volumes,
				},
				cli: {
					image: images().cli,
					command: ['sleep', 'infinity'],
					init: true,
					user: `${uid}:${gid}`,
					environment: { ...environment, HOME: '/tmp' },
					volumes,
				},
			},
			networks: { default: { name: run.project, external: true } },
		})
	);
	const composeArgs = [
		'compose',
		`--project-name=${project}`,
		`--file=${compose}`,
	];
	await run.database;
	await create(...composeArgs, 'up', '--detach');
	await docker(
		...composeArgs,
		'exec',
		'-T',
		'cli',
		'bash',
		'-ec',
		// The entrypoint of the other container writes wp-config.php, in
		// more than one part. This is its last line.
		`timeout 120 bash -c 'until grep -qs ^require_once.*wp-settings.php wp-config.php; do sleep 0.1; done'
		wp core install --url=${url} --title=visual-portfolio --admin_user=admin --admin_password=password --admin_email=wordpress@example.com --skip-email
		wp rewrite structure '/%year%/%monthnum%/%day%/%postname%/' --hard
		wp plugin activate ${readJson('package.json').nkPluginToolkit.plugins.join(' ')}`
	);
	return {
		WP_BASE_URL: url,
		PLAYWRIGHT_TEST_BASE_URL: url,
		STORAGE_STATE_PATH: path.join(run.folder, `${name}-admin.json`),
		// The toolkit's wp-env command runs WP-CLI in this Compose project.
		NK_CHECK_ROOT: root,
		NK_CHECK_WP_CONFIG: compose,
		NK_CHECK_COMPOSE: compose,
		COMPOSE_PROJECT_NAME: project,
	};
}

/**
 * Prepares WordPress and its test library for one PHPUnit process.
 *
 * @return {Promise<{args: string[]}>} `docker run` arguments, up to the command.
 */
async function preparePHPUnit(run, name) {
	const [{ directory, volumes }, library] = await Promise.all([
		createVolumes(run, name),
		run.testsLibrary,
	]);
	const tests = path.join(library, 'tests/phpunit');
	const config = path.join(directory, 'wp-tests-config.php');
	fs.writeFileSync(
		config,
		`<?php
define( 'DB_NAME', getenv( 'WORDPRESS_DB_NAME' ) );
define( 'DB_USER', getenv( 'WORDPRESS_DB_USER' ) );
define( 'DB_PASSWORD', getenv( 'WORDPRESS_DB_PASSWORD' ) );
define( 'DB_HOST', 'mysql' );
define( 'DB_CHARSET', 'utf8mb4' );
define( 'DB_COLLATE', '' );
define( 'WP_DEBUG', false );
${defineConstants(constantsFor('http://localhost:8889'))}
define( 'ABSPATH', '/var/www/html/' );
define( 'WP_DEFAULT_THEME', 'default' );
$table_prefix = 'wp_';
`
	);
	// The library finds its configuration beside itself.
	fs.copyFileSync(config, path.join(tests, 'wp-tests-config.php'));
	await run.database;
	return {
		args: [
			'run',
			'--rm',
			`--name=${run.project}-${name}`,
			`--network=${run.project}`,
			`--user=${uid}:${gid}`,
			`--workdir=${pluginDirectory}`,
			'--env=WP_TESTS_DIR=/wordpress-phpunit',
			...Object.entries(databaseEnvironment(name)).map(
				([key, value]) => `--env=${key}=${value}`
			),
			...[...volumes, `${tests}:/wordpress-phpunit`].map(
				(volume) => `--volume=${volume}`
			),
			images().wordpress,
		],
	};
}

/**
 * Starts the sites and PHPUnit environments of one run.
 *
 * @param {Object} counts           - how many of each.
 * @param {number} [counts.browser] - sites for Playwright workers.
 * @param {number} [counts.phpunit] - environments for PHPUnit processes.
 * @return {Object} the run, with a `browser` and a `phpunit` promise of its sites.
 */
function startSites({ browser = 0, phpunit = 0 }) {
	const folder = fs.mkdtempSync(
		path.join(fs.realpathSync(os.tmpdir()), 'vp-sites-')
	);
	const names = (prefix, count) =>
		Array.from({ length: count }, (_, index) => `${prefix}_${index}`);
	const sites = names('site', browser);
	const processes = names('phpunit', phpunit);
	const run = { folder, project: path.basename(folder).toLowerCase() };
	fs.writeFileSync(
		path.join(folder, 'php.ini'),
		'upload_max_filesize = 1G\npost_max_size = 1G\n'
	);

	const { mysql, wordpress, cli } = images();
	const pulled = Promise.all([
		pullMissing(wordpress),
		...(browser ? [pullMissing(cli)] : []),
	]);
	run.database = pullMissing(mysql).then(() =>
		startDatabase(run.project, [...sites, ...processes])
	);
	const release = resolveRelease();
	run.core = release.then((tag) => downloadCore(tag, folder));
	run.testsLibrary = phpunit
		? release.then((tag) => downloadTestsLibrary(tag, folder))
		: null;

	const steps = [pulled, run.database, run.core, run.testsLibrary];
	const ready = (list, start) => {
		const started = list.map(async (name) => {
			await pulled;
			return start(run, name);
		});
		steps.push(...started);
		return Promise.all(started);
	};
	run.browser = ready(sites, startSite);
	run.phpunit = ready(processes, preparePHPUnit);
	// Whoever waits for a site sees the failure; until then it is not unhandled.
	for (const promise of [run.browser, run.phpunit]) promise.catch(() => {});
	run.settled = Promise.allSettled(steps);
	return run;
}

async function stopSites({ folder, project, settled }) {
	// A container that is still being created would outlive the others.
	stopping.abort();
	await settled;
	const list = async (...args) =>
		(await dockerToTheEnd(...args, '--quiet', `--filter=name=${project}`))
			.split('\n')
			.filter(Boolean);
	const containers = await list('ps', '--all');
	if (containers.length) {
		await dockerToTheEnd('rm', '--force', '--volumes', ...containers);
	}
	const networks = await list('network', 'ls');
	if (networks.length) await dockerToTheEnd('network', 'rm', ...networks);
	await removeFolder(folder);
}

module.exports = { exec, root, startSites, stopping, stopSites };
