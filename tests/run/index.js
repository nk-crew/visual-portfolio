/**
 * Runs the full test suites in parallel, each worker on a WordPress site of its
 * own (see `sites.js`). The toolkit's `check:*` commands stay for focused runs.
 *
 *     node tests/run phpunit                the PHPUnit tests
 *     node tests/run e2e [Playwright args]  the browser tests
 *     node tests/run all                    the gate before a pull request
 *     node tests/run start phpunit|e2e      start the sites ahead of the suite
 *
 * CI calls `start` in the background as its first step, so the sites come up
 * while the packages install. With `--started` the suite then waits for them.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { exec, root, startSites, stopping, stopSites } = require('./sites');

// Each site and its browser keep one CPU busy or more, and tests time out when
// they wait for one. The 4 CPUs of a GitHub runner carry 3, and fail with 5.
const counts = {
	browser:
		Number(process.env.VP_TEST_WORKERS) ||
		Math.min(6, Math.ceil(os.availableParallelism() * 0.75)),
	phpunit: 1,
};
const artifacts = path.join(root, 'artifacts');
const handover = path.join(root, 'artifacts/test-sites.json');

const seconds = (since) => ((performance.now() - since) / 1000).toFixed(1);

function runCommand(command, args, env) {
	return new Promise((resolve, reject) => {
		spawn(command, args, {
			cwd: root,
			stdio: 'inherit',
			signal: stopping.signal,
			env: { ...process.env, ...env },
		})
			.once('error', reject)
			.once('close', (code) => resolve(code === 0));
	});
}

/** Runs a check beside others and prints its output once it is done. */
async function runQuietly(name, command, args) {
	const start = performance.now();
	const result = await exec(command, args, {
		cwd: root,
		// `admit()` holds the machine's slots; the toolkit asks for none then.
		env: {
			...process.env,
			NK_CHECK_ROOT: root,
			NK_CHECK_OWNER: String(process.pid),
		},
	}).then(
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

function runPHPUnit({ args }, runner = runCommand) {
	fs.mkdirSync(artifacts, { recursive: true });
	return runner('docker', [
		...args,
		'vendor/bin/phpunit',
		'--configuration=phpunit.xml.dist',
		'--verbose',
		'--log-junit=artifacts/phpunit.xml',
	]);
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
	// The memory gate the toolkit asks before its own checks.
	const gate =
		process.env.NK_DEVSERVER_GATE ||
		path.join(os.homedir(), 'work/oner/bin/devservers.mjs');
	const env = fs.existsSync(gate) ? { NK_DEVSERVER_GATE: gate } : {};
	// Two environments ask for both of the machine's slots.
	return localSlot(new AbortController().signal, root, env, {});
}

async function withSites(kinds, work) {
	if (started) return work(await takeOver(kinds[0]));
	const release = await admit();
	const run = startSites(
		Object.fromEntries(kinds.map((kind) => [kind, counts[kind]]))
	);
	let stopped;
	const stop = () => {
		stopped ??= stopSites(run).finally(release);
		return stopped;
	};
	const interrupted = () => stop().finally(() => process.exit(130));
	// `on`, because pnpm passes Ctrl+C on and the signal arrives twice.
	process.on('SIGINT', interrupted).on('SIGTERM', interrupted);
	try {
		return await work(run);
	} finally {
		await stop();
	}
}

async function runAll() {
	const start = performance.now();
	return withSites(['browser', 'phpunit'], async (run) => {
		const checks = await Promise.all([
			runQuietly('Release build', 'pnpm', ['run', 'build:prod']),
			runQuietly('Lint', 'pnpm', ['run', 'lint']),
			runQuietly('JavaScript tests', 'pnpm', ['run', 'test:js']),
			// In a container, because the host may have another PHP or none. One
			// after the other, because they share the name of the container.
			run.phpunit.then(async ([{ args }]) => {
				const standards = await runQuietly(
					'PHP coding standards',
					'docker',
					[...args, 'vendor/bin/phpcs']
				);
				const analysis = await runQuietly('PHPStan', 'docker', [
					...args,
					'vendor/bin/phpstan',
					'analyse',
					'--memory-limit=2G',
					'--no-progress',
				]);
				return standards && analysis;
			}),
		]);
		// The tests load the assets of the build.
		if (checks[0]) {
			checks.push(
				...(await Promise.all([
					run.phpunit.then(([environment]) =>
						runPHPUnit(environment, (...command) =>
							runQuietly('PHPUnit', ...command)
						)
					),
					run.browser.then((sites) => runPlaywright(sites, [])),
				]))
			);
		}
		console.log(`Finished in ${seconds(start)}s.`);
		return checks.every(Boolean);
	});
}

const [command, ...args] = process.argv.slice(2);
const started = args[0] === '--started';
if (started) args.shift();
const commands = {
	all: runAll,
	phpunit: () =>
		withSites(['phpunit'], async (run) =>
			runPHPUnit((await run.phpunit)[0])
		),
	e2e: () =>
		withSites(['browser'], async (run) =>
			runPlaywright(await run.browser, args)
		),
	start: () => handOver(args[0] === 'e2e' ? 'browser' : args[0]),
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
