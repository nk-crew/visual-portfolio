---
paths:
  - "tests/e2e/**/*.{js,ts}"
---

# End-to-end tests

- Specs are Playwright + `@wordpress/e2e-test-utils-playwright`, one `*.spec.js` per
  behaviour, in `tests/e2e/specs/`.
- Reuse the helpers in `tests/e2e/utils/` rather than re-implementing setup. In
  particular use `getPluginSlug()` instead of hardcoding the plugin name.
- Shared reset work belongs in `tests/e2e/config/global-setup.js`, not in every spec.
- Never hardcode `http://localhost:8889`. The Playwright config takes the port from
  the WordPress site assigned to the run.
- Full runs give each Playwright worker its own site, and each site runs its tests one
  after another. A `describe` in `parallel` mode is also split between the sites, so its
  tests cannot need each other, and its `afterAll` can run more than once in a worker.
- Tag specs that only apply to one engine with `@webkit` / `@firefox`; the default
  project is chromium.

Run a single spec with:

```bash
pnpm run check:playwright tests/e2e/specs/<name>.spec.js
```
