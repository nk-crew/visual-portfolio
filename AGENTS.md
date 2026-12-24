# AGENTS

Short context for coding agents. **Avoid duplicating full docs here.**

## Product

WordPress plugin: portfolio / gallery layouts and Gutenberg integration. PHP backend + React editor assets.

## Stack

- PHP (project minimum in `composer.json` / readme), WPCS
- JS/React (Gutenberg), SCSS, `@wordpress/scripts`
- Sources: `assets/`, `gutenberg/`, `classes/`; compiled assets in `build/`, `templates/` and `assets/vendor/`

## Rules

- Minimal diffs; follow existing file layout and prefixes (`Visual_Portfolio_*`).
- Reuse before writing. If the plugin already ships something for the job, use it
  rather than hand-rolling a second one: `@reuse-sh/carousel` for pointer
  dragging, `Visual_Portfolio_Images` for attachments, `Visual_Portfolio_Query` for
  queries, the helpers in `gutenberg/utils/` and `gutenberg/components/`. A new
  script is worth writing only when nothing in the plugin, WordPress or the
  browser already does it — say so in the code when that is the case.
- A gallery goes through four classes, and each calls only the ones before it:
  `Visual_Portfolio_Request` (what the visitor asked for), `Visual_Portfolio_Query`,
  `Visual_Portfolio_Items`, `Visual_Portfolio_Get` (Classic output). The rest of the public
  methods on `Visual_Portfolio_Get` only pass a call on, for Pro and custom code.
- The settings, layouts and items styles of a Classic gallery are registered in
  `classes/class-classic-controls.php`.
- WordPress: sanitize/escape; AJAX with nonces; capability checks.
- Edit the sources. Build outputs and generated translation catalogs are ignored by Git.
- AI agents reach the Gallery Loop through the abilities in `classes/class-abilities.php`.
  A change to what a loop can be made of (a block attribute, a layout type, a content
  source, a default the editor applies) changes them in the same diff;
  `tests/phpunit/unit/test-class-abilities-coverage.php` fails until it does.
- Do not run packaging/release commands (`build:prod`, `zip`, `bump:*`) unless the user asks.

## Free and Pro

Visual Portfolio Pro extends this plugin. A Pro feature's code lives in Pro, even when writing
it here would be easier. This plugin gets only code free users run too, the extension points
Pro hooks into, and the editor teaser or setting slot. Anything more, a new filter or event
included, is the user's call: ask before building it.

## Tests

- Visual Portfolio Pro's CI runs these E2E specs with Pro active (`CORE=true`, this repo as its `core-plugin` submodule). A test that asserts what free shows without Pro must skip itself, inside the test, when `process.env.CORE` is set or `VPGutenbergVariables.pro` is true. `pnpm run lint` fails on a test that checks a Pro note (`Go Pro`, `utm_campaign`, a `vpf-*pro-*` class) without that skip; the rule is `tests/e2e/pro-skip.grit`.
- A locator must still find the same element when Pro adds settings, panels or options.

- Verify Classic gallery CSS on a published page with a block theme and a classic theme.
  For migrations, press Save without unrelated edits and check both the stored block markup
  and the published page in each theme.

## Commands

| Task                       | Command                                                            | Time in an orb                               |
| -------------------------- | ------------------------------------------------------------------ | -------------------------------------------- |
| Before focused tests       | `pnpm run build:if-needed`                                         | under 1 s when built, 5–10 s when it builds  |
| Lint JS + CSS              | `pnpm run lint`                                                    | 2 s                                          |
| PHP coding standards       | `pnpm run check:phpcs`                                             | 1–2 s                                        |
| PHP static analysis        | `pnpm run check:phpstan`                                           | 2 s when cached, 15 s when not               |
| JavaScript unit tests      | `pnpm run test:js`                                                 | 1 s                                          |
| Focused PHPUnit            | `pnpm run check:phpunit --filter ClassBlockBindings`               | 5–15 s, 1 min when Docker builds its images  |
| Focused Playwright         | `pnpm run check:playwright --project=chromium admin-pages.spec.js` | 5–15 s plus the spec's own time              |
| Full Playwright            | `pnpm run check:playwright:shards`                                 | 5–10 min                                     |
| Visual QA in Playground    | `pnpm run play`                                                    | 1 min until ready, with a build              |
| Start local WordPress      | `pnpm run env:start`                                               | 5 s for a restart, 40 s the first time       |
| Gate before a pull request | `pnpm run ci:local`                                                | 5–11 min                                     |

Anything else lives in `package.json` — use those exact names, do not invent scripts.

## Local environment

`wp-env` (Docker) is the environment tests run against. `pnpm run env:start` brings up a
development site and a tests site; `pnpm run env:ports` prints their URLs.

The plugin is mounted via `mappings` in `.wp-env.json`, so it always lands in
`wp-content/plugins/visual-portfolio` regardless of the directory the repository is
checked out into. Keep it that way — scripts and E2E specs depend on that path.

For visual QA, `pnpm run play` builds the assets and starts WordPress Playground with the
checkout mounted and the plugin active. Playground uses SQLite. Use the Docker checks
for MariaDB behavior.

Use Node 26. Amp setup installs dependencies. Run focused checks directly: they start their own sites, so skip `env:start`. Pass test filters right after the script name: pnpm hands a `--` on to the command.
`pnpm run check:playwright --list` lists tests without starting WordPress.

In Linux orbs, standalone PHPUnit and Playwright checks reuse one Docker site per
checkout, resetting the database, uploads and caches before each repeat. Set
`NK_CHECK_FRESH=1` for a disposable site. CI, groups and shards still use disposable sites.
The toolkit honors Oner's memory gate and allows two heavy checks across cooperating
checkouts.
Use `pnpm run env:start` for a persistent development site.

The full suites run through `tests/run`: `ci:local`, `check:playwright:shards` and the
GitHub workflows. It starts one disposable WordPress per Playwright worker from the stock
Docker images. `VP_TEST_WORKERS` sets the number of workers; when tests time out on a busy
machine, lower it rather than raising a timeout. Reports are in `artifacts/`.

`pnpm run check:phpcs` uses compatible host PHP with dependencies installed from
`composer.lock` and falls back to Docker otherwise. The default PHP minor is 8.3.
`WP_ENV_PHP_VERSION` selects another minor.

`pnpm run check:phpstan` needs host PHP. `phpstan-baseline.neon` holds the errors that were
there when it was introduced: fix a new one instead of adding it, and delete an entry with the
code it was about.

To pin WordPress for a disposable check, set `WP_ENV_CORE` on the check command.
For a manual wp-env stack, check `wp core version` in the relevant container before
and after the suite. Use a fresh `WP_ENV_HOME` per core version for all commands on
that stack and stop it before reusing its ports. A core switch in the same home can
leave Docker mounting the old WordPress or PHPUnit directory.

Set `SCRIPT_DEBUG` through wp-env configuration. Check the effective constant with
`pnpm run wp-env run tests-cli wp eval 'var_export( SCRIPT_DEBUG );'` before a debug-sensitive
test, and check again after restoring it. A restart can leave a manual `wp-config.php` edit in place.

## Worktrees

In a fresh `git worktree`, run `pnpm install --frozen-lockfile` to install Node and
Composer dependencies. You can also run `nk-worktree-setup --no-env` from inside the new
worktree using the executable in an installed checkout's `node_modules/.bin`. The helper
chooses pnpm from `pnpm-lock.yaml`. Omit `--no-env` to start WordPress too.
`pnpm run env:start` and `pnpm run play` build missing runtime assets before starting WordPress.

`wp-env` already gives every checkout its own containers and database. Ports are the
only thing that would collide, so linked worktrees automatically get their own pair
(the main checkout keeps 8888/8889). Never hardcode a port — read it from
`pnpm run env:ports`.

## CI

`pnpm run ci:local` is the gate before a pull request. It builds and verifies the release ZIP,
runs the linters and the PHP coding standards beside the build, and then PHPUnit beside the
E2E suite.
The `test:unit:php`, `test:e2e` and `lint:php` scripts serve the existing wp-env paths.
GitHub runs the focused Changelog check on pull requests that change the readme or its check.

A `v*` tag runs the same checks on GitHub, with the previous WordPress version and
WordPress trunk added, and deploys to WordPress.org only when they pass. A trunk
failure does not block the deploy. After any other failure the release is not
out: rerun a flaky failure with `gh run rerun <run-id> --failed`, and release a
real fix as a new version.

Readme and directory asset updates use the published stable tag. They copy only
`readme.txt` and `.wordpress-org/`; the tagged release workflow publishes the plugin files.

## WordPress.org changelog

Keep full release notes in `CHANGELOG.md`. Run `pnpm run changelog:trim` after adding
release notes to `readme.txt`. It keeps whole recent releases under the 4,950-word
target and preserves the archive link. The newest release can use the full
5,000-word WordPress.org limit, including the link. `pnpm run lint:readme` checks
the public section before publication. Keep patch release notes in the archive
linked from the readme before trimming them.

Users read release notes in the help center's Updates section. After the WordPress.org deploy,
Visual Portfolio Pro's `release-notes` skill publishes each version there from this `CHANGELOG.md`.
