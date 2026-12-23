<h1 align="center">
  <a href="https://www.visualportfolio.com/">
    <img src="https://www.visualportfolio.com/wp-content/uploads/2022/02/logo.svg" height="40" alt="Visual Portfolio - WordPress Gallery Plugin">
  </a>
</h1>

<p align="center">
  <a href="https://wordpress.org/plugins/visual-portfolio/"><img alt="WordPress Plugin Version" src="https://img.shields.io/wordpress/plugin/v/visual-portfolio"></a>
  <a href="https://wordpress.org/plugins/visual-portfolio/"><img alt="WordPress Plugin Rating" src="https://img.shields.io/wordpress/plugin/rating/visual-portfolio"></a>
  <a href="https://wordpress.org/plugins/visual-portfolio/"><img alt="WordPress Plugin Downloads" src="https://img.shields.io/wordpress/plugin/dt/visual-portfolio"></a>
  <a href="https://github.com/nk-crew/visual-portfolio/blob/master/LICENSE.txt"><img alt="License" src="https://img.shields.io/github/license/nk-crew/visual-portfolio"></a>
</p>

<p align="center">Build galleries and portfolio grids in the WordPress block editor.</p>

<p align="center">
  <a href="https://www.visualportfolio.com/">Website</a> &nbsp; <a href="https://www.visualportfolio.com/docs/getting-started/">Documentation</a> &nbsp; <a href="https://wordpress.org/plugins/visual-portfolio/">WordPress Plugin</a> &nbsp; <a href="https://www.visualportfolio.com/pricing/">Pro Version</a>
</p>

## Overview

Create an image gallery with Gallery Loop, or insert Posts Grid or Portfolio Grid to display posts or projects. Pick a grid, masonry, tiles, justified or carousel layout, then edit the blocks inside one item to change every item in the gallery.

## Upgrading to 4.0

Visual Portfolio requires WordPress 6.6 or later and PHP 8.3 or later. **Gallery Loop needs WordPress 7.1 or later** to edit and display galleries. Earlier WordPress versions can still use the Legacy blocks.

Existing galleries keep their settings. The older blocks now appear as **Visual Portfolio (Legacy)** and **Visual Portfolio Saved Layout (Legacy)**. To convert a gallery, select its block and choose **Gallery Loop** in the block switcher. Preview the page before saving.

Converting a Saved Layout copies it into the page. Keep the Legacy block if you want later changes to the shared layout to appear on this page.

See the [release notes](CHANGELOG.md) and the [Gallery Loop developer guide](docs/gallery-loop-blocks.md).

## Development

### Prerequisites

- PHP >= 8.3
- Node.js 26 LTS
- pnpm 12 (see `packageManager` in `package.json` for the pinned version)
- Composer >= 2.0
- Docker (for the local WordPress environment)

### Getting Started

Clone the repository, then run:

```bash
pnpm install
pnpm run env:start
```

The same setup works in a fresh `git worktree`. `pnpm install` installs the Node and
Composer dependencies, and `pnpm run env:start` builds the plugin and starts WordPress.
For development without Docker, run `pnpm run play` instead of `env:start`.

### Development Commands

```bash
# Start development
pnpm run dev

# Build for production
pnpm run build

# Create an installable ZIP (stop the watch build first)
pnpm run build:prod
```

`pnpm run build:prod` (also available as `pnpm run zip`) makes a clean build,
regenerates the translation catalogs, and verifies `dist-zip/visual-portfolio.zip`.
The WordPress.org release workflow runs the same command and publishes the files
staged in `dist-zip/visual-portfolio/`. Install the published plugin from WordPress.org
or use the built ZIP. GitHub's automatic source archives require a build.

### Code Quality

We use automated tools to ensure code quality. Pre-commit and pre-push hooks are configured for:

- PHP CodeSniffer
- ESLint
- Stylelint

```bash
# Linting
pnpm run check:phpcs # Check PHP code
pnpm run lint:js     # Check JavaScript code
pnpm run lint:css    # Check CSS code

# Auto-fixing
pnpm run format:php  # Fix PHP code
pnpm run format:js   # Fix JavaScript code
pnpm run format:css  # Fix CSS code
```

### Local WordPress

We use WordPress's official testing environment powered by Docker and wp-env.

```bash
pnpm run env:start    # Start the development and tests sites
pnpm run env:ports    # Print their URLs
pnpm run env:stop     # Stop them
pnpm run play         # Boot the plugin in WordPress Playground, no Docker needed
```

Every checkout gets its own containers and database. Linked worktrees also get their own
ports, so several branches can run at the same time; the main checkout keeps the usual
8888 and 8889.

To pick the Playground versions, pass the flags after `--`.

```bash
pnpm run play -- --wp 7.1 --php 8.3
```

### Testing

Build missing or stale assets with `pnpm run build:if-needed` before focused tests.
These checks start and remove their own Docker WordPress sites.

```bash
pnpm run check:playwright --project=chromium admin-pages.spec.js
pnpm run check:phpunit --filter ClassBlockBindings
pnpm run check:playwright:shards
pnpm run ci:local
```

Run `pnpm run ci:local` before a pull request. It checks the release ZIP, runs the
linters, and runs the full PHPUnit and Playwright suites. Each Playwright worker gets a
WordPress site of its own; `VP_TEST_WORKERS` sets how many there are.

### Reference

- [Gallery Loop blocks](docs/gallery-loop-blocks.md) — the block-native gallery:
  anatomy, block context, hooks, content sources, bindings, Interactivity stores,
  and how its URLs behave behind a page cache.

## License

This project is licensed under the GPL-2.0-or-later License - see the [LICENSE](LICENSE.txt) file for details.

## Changelog notes

See [Changelog notes](https://github.com/nk-crew/visual-portfolio/blob/master/.changeset/README.md) for adding and previewing notes for future releases.
