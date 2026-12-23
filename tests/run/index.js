/**
 * Runs the full test suites in parallel, each worker on a WordPress site of its
 * own (see `sites.js`). The toolkit's `check:*` commands stay for focused runs.
 *
 *     node tests/run phpunit                every PHPUnit test
 *     node tests/run e2e [Playwright args]  the browser tests
 *     node tests/run all                    the gate before a pull request
 *     node tests/run start phpunit|e2e      start the sites ahead of the suite
 *
 * CI calls `start` in the background as its first step, so the sites come up
 * while the packages install. The suite then waits for them.
 */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const {
	exec,
	pluginDirectory,
	root,
	startSites,
	stopSites,
} = require('./sites');

const cpus = os.availableParallelism();
const counts = {
	browser: Number(process.env.VP_TEST_WORKERS) || (process.env.CI ? 3 : 6),
	phpunit: Math.min(cpus, 4),
};
const artifacts = path.join(root, 'artifacts');
const handover = path.join(root, 'artifacts/test-sites.json');

const seconds = (since) => ((performance.now() - since) / 1000).toFixed(1);

function runCommand(command, args, env) {
	return new Promise((resolve, reject) => {
		spawn(command, args, {
			cwd: root,
			stdio: 'inherit',
			env: { ...process.env, ...env },
		})
			.once('error', reject)
			.once('close', (code) => resolve(code === 0));
	});
}

/** Runs a check beside others and prints its output once it is done. */
async function runQuietly(name, command, args) {
	const start = performance.now();
	const result = await exec(command, args, { cwd: root }).then(
		(output) => ({ ...output, ok: true }),
		(error) => ({
			stdout: error.stdout,
			stderr: error.stderr || error.message,
			ok: false,
		})
	);
	console.log(
		`\n${result.ok ? '✓' : '✗'} ${name} (${seconds(start)}s)\n${result.stdout ?? ''}${result.ok ? '' : result.stderr}`
	);
	return result.ok;
}

async function runPHPUnit(environments) {
	const config = fs.readFileSync(path.join(root, 'phpunit.xml.dist'), 'utf8');
	const [, folder, excluded] =
		/<directory[^>]*>\.\/(.+?)\/<\/directory>\s*<exclude>\.\/(.+?)<\/exclude>/.exec(
			config
		);
	const size = (file) => fs.statSync(path.join(root, file)).size;
	const files = fs
		.readdirSync(path.join(root, folder))
		.filter((file) => /^test-.*\.php$/.test(file))
		.map((file) => `${folder}/${file}`)
		.filter((file) => file !== excluded)
		// Large files first, dealt out in turn, so the shares take about as long.
		.sort((a, b) => size(b) - size(a));
	fs.mkdirSync(artifacts, { recursive: true });

	const results = await Promise.all(
		environments.map(async ({ directory, args }, index) => {
			const share = files.filter(
				(_, position) => position % environments.length === index
			);
			fs.writeFileSync(
				path.join(directory, 'phpunit.xml'),
				config
					.replace(
						/bootstrap="(.+?)"/,
						`bootstrap="${pluginDirectory}/$1"`
					)
					.replace(
						/<testsuite name[\s\S]*<\/testsuite>/,
						`<testsuite name="phpunit">${share
							.map(
								(file) =>
									`<file>${pluginDirectory}/${file}</file>`
							)
							.join('')}</testsuite>`
					)
			);
			const report = path.join(artifacts, `phpunit-${index}.xml`);
			fs.rmSync(report, { force: true });
			const ok = await runQuietly(
				`PHPUnit ${index + 1}/${environments.length}`,
				'docker',
				[
					...args,
					'vendor/bin/phpunit',
					'--configuration=/var/www/html/phpunit.xml',
					'--verbose',
					'--log-junit=/var/www/html/phpunit-report.xml',
				]
			);
			const written = path.join(directory, 'phpunit-report.xml');
			if (!fs.existsSync(written)) return { ok: false, tests: 0 };
			const xml = fs.readFileSync(written, 'utf8');
			fs.writeFileSync(report, xml);
			// PHPUnit passes when a file holds no test it recognizes.
			const missing = share.filter(
				(file) => !xml.includes(`file="${pluginDirectory}/${file}"`)
			);
			if (missing.length) {
				console.error(`No tests ran from ${missing.join(', ')}.`);
			}
			const tests = Number(/<testsuite [^>]*tests="(\d+)"/.exec(xml)[1]);
			return { ok: ok && !missing.length, tests };
		})
	);
	const total = results.reduce((sum, { tests }) => sum + tests, 0);
	console.log(`PHPUnit ran ${total} tests from ${files.length} files.`);
	return results.every(({ ok }) => ok);
}

function runPlaywright(sites, args) {
	fs.mkdirSync(artifacts, { recursive: true });
	const list = path.join(artifacts, 'playwright-sites.json');
	fs.writeFileSync(list, JSON.stringify(sites));
	return runCommand(
		path.join(root, 'node_modules/.bin/playwright'),
		['test', '--config=tests/e2e/playwright.config.js', ...args],
		{ VP_TEST_SITES: list }
	);
}

/** The sites `start` brings up in another process, once they are ready. */
async function takeOver(kind) {
	const start = performance.now();
	while (!fs.existsSync(handover)) {
		if (performance.now() - start > 300_000) {
			throw new Error('The test sites did not start in 5 minutes.');
		}
		await delay(250);
	}
	const { error, ...run } = JSON.parse(fs.readFileSync(handover, 'utf8'));
	if (error) throw new Error(`The test sites did not start: ${error}`);
	console.log(`Waited ${seconds(start)}s for the test sites.`);
	return { ...run, [kind]: Promise.resolve(run[kind]) };
}

async function handOver(kind) {
	const start = performance.now();
	fs.mkdirSync(artifacts, { recursive: true });
	let result;
	try {
		const run = startSites({ [kind]: counts[kind] });
		result = {
			folder: run.folder,
			project: run.project,
			[kind]: await run[kind],
		};
		console.log(`The test sites were ready in ${seconds(start)}s.`);
	} catch (error) {
		result = { error: `${error.message}\n${error.stderr ?? ''}` };
		process.exitCode = 1;
	}
	fs.writeFileSync(`${handover}.partial`, JSON.stringify(result));
	fs.renameSync(`${handover}.partial`, handover);
}

/** Waits until no other checkout runs a check, and keeps new ones out. */
async function admit() {
	const { localSlot } = require(
		path.join(
			root,
			'node_modules/@nk-crew/plugin-toolkit/scripts/check-process.js'
		)
	);
	// Two environments ask for both of the machine's slots.
	return localSlot(new AbortController().signal, root, {}, {});
}

async function withSites(kinds, work) {
	if (process.env.CI) return work(await takeOver(kinds[0]));
	const release = await admit();
	const run = startSites(
		Object.fromEntries(kinds.map((kind) => [kind, counts[kind]]))
	);
	const interrupted = () => {
		spawnSync(process.execPath, [__filename, 'stop', JSON.stringify(run)], {
			stdio: 'inherit',
		});
		process.exit(130);
	};
	process.once('SIGINT', interrupted).once('SIGTERM', interrupted);
	try {
		return await work(run);
	} finally {
		await stopSites(run);
		release();
	}
}

async function runAll() {
	const start = performance.now();
	return withSites(['browser', 'phpunit'], async (run) => {
		const [built, ...checks] = await Promise.all([
			runQuietly('Release build', 'pnpm', ['run', 'build:prod']),
			runQuietly('Lint', 'pnpm', ['run', 'lint']),
			runQuietly('PHP coding standards', 'pnpm', ['run', 'check:phpcs']),
			run.phpunit.then(runPHPUnit),
		]);
		const passed = built && (await runPlaywright(await run.browser, []));
		console.log(`Finished in ${seconds(start)}s.`);
		return passed && checks.every(Boolean);
	});
}

const [command, ...args] = process.argv.slice(2);
const commands = {
	all: runAll,
	phpunit: () =>
		withSites(['phpunit'], async (run) => runPHPUnit(await run.phpunit)),
	e2e: () =>
		withSites(['browser'], async (run) =>
			runPlaywright(await run.browser, args)
		),
	start: () => handOver(args[0] === 'e2e' ? 'browser' : args[0]),
	stop: () => stopSites(JSON.parse(args[0])),
};
if (!commands[command]) {
	throw new Error(`Choose one of: ${Object.keys(commands).join(', ')}.`);
}
commands[command]().then(
	(passed) => {
		if (passed === false) process.exitCode = 1;
	},
	(error) => {
		console.error(error);
		process.exitCode = 1;
	}
);
