import { execFileSync } from 'node:child_process';
import { expect, test } from '@wordpress/e2e-test-utils-playwright';

const settingsPath =
	'edit.php?post_type=portfolio&page=visual-portfolio-settings';

async function openTab(admin, page, section) {
	await admin.visitAdminPage(`${settingsPath}#${section}`);
	await expect(
		page.locator(`#${section} .vpf-settings-modern`)
	).toBeVisible();
	await expect(
		page.locator(`#${section} .vpf-settings-submit`)
	).toBeDisabled();
	return page.locator(`#${section} form`);
}

async function save(page, form) {
	const [response] = await Promise.all([
		page.waitForResponse(
			(result) =>
				result.url().endsWith('/wp-admin/options.php') &&
				result.request().method() === 'POST'
		),
		form.getByRole('button', { name: 'Save Changes' }).click(),
	]);
	expect(response.status()).toBe(302);
	await page.waitForLoadState('load');
}

test.describe('Contextual settings controls', () => {
	let original;
	let archivePageId;

	test.afterEach(async ({ page, requestUtils }) => {
		if (original) {
			const response = await page.request.post('/wp-admin/options.php', {
				form: original,
			});
			expect(response.ok()).toBe(true);
			original = undefined;
		}
		if (archivePageId) {
			await requestUtils.rest({
				path: `/wp/v2/pages/${archivePageId}`,
				params: { force: true },
				method: 'DELETE',
			});
			archivePageId = undefined;
		}
	});

	async function remember(form) {
		original = await form.evaluate((element) =>
			Object.fromEntries(new FormData(element))
		);
	}

	test('independent image sizes and hidden exclusions survive save and reload', async ({
		admin,
		page,
	}) => {
		let form = await openTab(admin, page, 'vp_images');
		await remember(form);
		await expect(
			form.getByLabel('Lazy Loading', { exact: true })
		).toHaveAccessibleDescription(/^Enable lazy loading for /);
		await form
			.getByLabel('Lazy Loading', { exact: true })
			.selectOption('full');
		await form
			.getByLabel('Lazy Loading Excludes')
			.fill('a-very-long-image-name.webp\nhttps://example.com/hero.jpg');
		await form
			.locator('summary')
			.filter({ hasText: 'Image sizes' })
			.click();
		const sizes = {
			sm: '511',
			md: '822',
			lg: '1333',
			xl: '1944',
			sm_popup: '555',
			md_popup: '866',
			xl_popup: '1977',
		};
		for (const [name, value] of Object.entries(sizes)) {
			await form.locator(`.${name} input[type="number"]`).fill(value);
		}
		await form
			.locator('summary')
			.filter({ hasText: 'Image sizes' })
			.click();
		await form.getByLabel('Lazy Loading', { exact: true }).selectOption('');
		await expect(form.getByLabel('Lazy Loading Excludes')).toBeHidden();
		await save(page, form);
		form = await openTab(admin, page, 'vp_images');
		await form
			.getByLabel('Lazy Loading', { exact: true })
			.selectOption('full');
		await expect(form.getByLabel('Lazy Loading Excludes')).toHaveValue(
			'a-very-long-image-name.webp\nhttps://example.com/hero.jpg'
		);
		await form
			.locator('summary')
			.filter({ hasText: 'Image sizes' })
			.click();
		for (const [name, value] of Object.entries(sizes)) {
			await expect(
				form.locator(`.${name} input[type="number"]`)
			).toHaveValue(value);
		}
	});

	test('archive dependencies and numeric editing preserve pending values', async ({
		admin,
		page,
		requestUtils,
	}) => {
		const query = `archivecontent${Date.now()}`;
		const title = `Settings archive ${Date.now()} ${'long page name '.repeat(5)}${query}`;
		const displayTitle = `${title.slice(0, 49)}...`;
		const archive = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: {
				title,
				content: query,
				status: 'publish',
			},
		});
		archivePageId = archive.id;
		let form = await openTab(admin, page, 'vp_general');
		await remember(form);
		await form
			.locator('.portfolio_archive_page .select2-selection')
			.click();
		await page.locator('.select2-search__field').fill(query);
		await page
			.locator('.select2-results__option')
			.filter({ hasText: displayTitle })
			.click();
		await form.locator('.select2-selection__clear').click();
		await expect(
			form.locator('[name="vp_general[portfolio_archive_page]"]')
		).toHaveValue('');
		let failed = false;
		await page.route('**/admin-ajax.php?**', async (route) => {
			if (
				!failed &&
				// Opening the list asks for all pages first, and the answer to
				// the search would replace that error.
				route.request().url().includes(`q=${query}`)
			) {
				failed = true;
				await route.fulfill({
					status: 500,
					body: 'Page search failed',
				});
			} else {
				await route.continue();
			}
		});
		await page.locator('.select2-search__field').fill(query);
		await expect(page.locator('.select2-results__message')).toContainText(
			'could not be loaded'
		);
		await page.locator('.select2-search__field').fill('');
		await page.locator('.select2-search__field').fill(query);
		await page
			.locator('.select2-results__option')
			.filter({ hasText: displayTitle })
			.click();
		await page.unroute('**/admin-ajax.php?**');
		const count = form.getByLabel('Archive Page Items Per Page');
		const countName = await form
			.locator('.archive_page_items_per_page .vpf-settings-field-label')
			.boundingBox();
		expect((await count.boundingBox()).x).toBeGreaterThan(
			countName.x + countName.width
		);
		await count.fill('');
		await count.pressSequentially('-1');
		await expect(count).toHaveValue('-1');
		await count.fill('10000');
		expect(await count.evaluate((input) => input.validity.valid)).toBe(
			false
		);
		page.once('dialog', (dialog) => dialog.accept());
		await form
			.getByRole('checkbox', { name: 'Register Portfolio Post Type' })
			.uncheck();
		await expect(count).toBeHidden();
		await form.getByRole('button', { name: 'Save Changes' }).click();
		await expect(count).toBeVisible();
		await expect(count).toBeFocused();
		await expect(count).toHaveValue('10000');
		await count.fill('13');
		await save(page, form);
		await admin.visitAdminPage(
			`admin.php?page=visual-portfolio-settings#vp_general`
		);
		form = page.locator('#vp_general form');
		await form
			.getByRole('checkbox', { name: 'Register Portfolio Post Type' })
			.check();
		await expect(
			form.getByLabel('Archive Page Items Per Page')
		).toHaveValue('13');
		await expect(
			form.locator('[name="vp_general[portfolio_archive_page]"]')
		).toHaveValue(String(archive.id));
		await page.setViewportSize({ width: 390, height: 844 });
		const width = await form
			.locator('.vpf-settings-modern')
			.evaluate((element) => ({
				client: element.clientWidth,
				scroll: element.scrollWidth,
			}));
		expect(width.scroll).toBeLessThanOrEqual(width.client);
	});

	test('archive search and conditional fields work without removed jQuery APIs', async ({
		admin,
		page,
		requestUtils,
	}) => {
		const title = `Archive jQuery compatibility ${Date.now()}`;
		const archive = await requestUtils.rest({
			path: '/wp/v2/pages',
			method: 'POST',
			data: { title, status: 'publish' },
		});
		archivePageId = archive.id;

		await page.route(
			/\/assets\/vendor\/(?:conditionize\/conditionize|select2\/select2)\.min\.js(?:\?|$)/,
			async (route) => {
				const response = await route.fetch();
				const removedApis = [
					'isArray',
					'trim',
					'camelCase',
					'isFunction',
					'isNumeric',
				];
				await route.fulfill({
					response,
					body:
						removedApis
							.map((api) => `delete window.jQuery.${api};`)
							.join('\n') +
						'\n' +
						(await response.text()),
				});
			}
		);
		const errors = [];
		page.on('pageerror', (error) => errors.push(error.message));

		const form = await openTab(admin, page, 'vp_general');
		expect(errors).toEqual([]);
		const register = form.getByRole('checkbox', {
			name: 'Register Portfolio Post Type',
		});
		const field = form.locator('.portfolio_archive_page');
		page.once('dialog', (dialog) => dialog.accept());
		await register.uncheck();
		await expect(field).toBeHidden();
		await register.check();
		await field.locator('.select2-selection').click();
		await page.locator('.select2-search__field').fill(title);
		await page.getByRole('option', { name: title, exact: true }).click();
		await expect(field.locator('select')).toHaveValue(String(archive.id));
		expect(errors).toEqual([]);
	});

	test('Restore Focus is hidden for Reuse and retains the legacy choice after save', async ({
		admin,
		page,
	}) => {
		let form = await openTab(admin, page, 'vp_popup_gallery');
		await remember(form);
		const seeded = await page.request.post('/wp-admin/options.php', {
			form: {
				...original,
				'vp_popup_gallery[vendor]': 'fancybox',
				'vp_popup_gallery[restore_focus]': 'on',
			},
		});
		expect(seeded.ok()).toBe(true);
		await page.reload();
		form = await openTab(admin, page, 'vp_popup_gallery');
		const advanced = form
			.locator('summary')
			.filter({ hasText: 'Advanced' });
		const vendor = form.locator(
			'.vendor .vpf-settings-field-control select'
		);
		const restoreFocus = form.locator(
			'.restore_focus .vpf-settings-field-control input[type="checkbox"]'
		);

		await advanced.click();
		await expect(vendor).toHaveValue('fancybox');
		await expect(restoreFocus).toBeVisible();
		await expect(restoreFocus).toBeChecked();
		await restoreFocus.uncheck();
		await vendor.selectOption('reuse');
		await expect(restoreFocus).toBeHidden();
		await save(page, form);

		await openTab(admin, page, 'vp_popup_gallery');
		await advanced.click();
		await expect(vendor).toHaveValue('reuse');
		await expect(restoreFocus).toBeHidden();
		await vendor.selectOption('photoswipe');
		await expect(restoreFocus).toBeVisible();
		await expect(restoreFocus).not.toBeChecked();
	});

	test('PhotoSwipe selection leaves Gallery Loop thumbnail and slideshow settings available after save', async ({
		admin,
		page,
	}) => {
		let form = await openTab(admin, page, 'vp_popup_gallery');
		await remember(form);
		const isPro = await page.evaluate(
			() => !!window.VPSettingsControls.isPro
		);
		if (process.env.CORE) expect(isPro).toBe(true);
		const retained = {
			'vp_popup_gallery[deep_linking]': 'on',
			'vp_popup_gallery[deep_linking_url_to_share_images]': 'off',
			'vp_popup_gallery[album_lazy_load_threshold]': '37',
			'vp_popup_gallery[pages_iframe_custom_css]':
				'.vp-popup-iframe header { display: none; }',
		};
		const seeded = await page.request.post('/wp-admin/options.php', {
			form: {
				...original,
				...retained,
				'vp_popup_gallery[vendor]': 'photoswipe',
				'vp_popup_gallery[show_thumbs]': 'off',
				'vp_popup_gallery[thumbs_auto_start]': isPro ? 'off' : 'on',
				'vp_popup_gallery[thumbs_position]': isPro
					? 'vertical'
					: 'horizontal',
				'vp_popup_gallery[show_slideshow]': 'off',
			},
		});
		expect(seeded.ok()).toBe(true);
		await page.reload();
		form = await openTab(admin, page, 'vp_popup_gallery');
		const advanced = form
			.locator('summary')
			.filter({ hasText: 'Advanced' });
		const disclosure = form.locator('summary').filter({
			hasText: 'Thumbnails and slideshow',
		});
		const vendor = form.getByLabel('Vendor Script');
		const thumbnails = form.getByRole('checkbox', {
			name: 'Display Thumbnails',
			exact: true,
		});
		const autoStart = form.getByLabel('Thumbnails Opened At Startup');
		const position = form.getByLabel('Thumbnails Position');
		const slideshow = form.getByRole('checkbox', {
			name: 'Display Slideshow',
		});

		await advanced.click();
		await expect(vendor).toHaveValue('photoswipe');
		await expect(disclosure).toBeVisible();
		await disclosure.click();
		await expect(autoStart).toBeHidden();
		await expect(position).toBeHidden();
		await slideshow.check();
		await thumbnails.check();
		await expect(autoStart).toBeVisible();
		await expect(position).toBeVisible();
		if (isPro) {
			await autoStart.check();
			await position.selectOption('horizontal');
		} else {
			await expect(autoStart).toBeDisabled();
			await expect(position).toBeDisabled();
		}
		await thumbnails.uncheck();
		await expect(autoStart).toBeHidden();
		await expect(position).toBeHidden();
		await thumbnails.check();
		await disclosure.click();
		await form
			.getByRole('checkbox', { name: 'Display Download Button' })
			.check();
		await save(page, form);
		form = await openTab(admin, page, 'vp_popup_gallery');
		await expect(
			form.getByRole('checkbox', { name: 'Display Download Button' })
		).toBeChecked();
		await advanced.click();
		await expect(vendor).toHaveValue('photoswipe');
		await disclosure.click();
		await expect(thumbnails).toBeChecked();
		await expect(slideshow).toBeChecked();
		await expect(autoStart).toBeChecked();
		await expect(position).toHaveValue('horizontal');
		const submitted = await form.evaluate((element) =>
			Object.fromEntries(new FormData(element))
		);
		for (const [name, value] of Object.entries(retained)) {
			expect(submitted[name]).toBe(value);
		}
	});

	test('saving Free settings does not store an absent Pro default', async ({
		admin,
		page,
	}) => {
		let form = await openTab(admin, page, 'vp_general');
		test.skip(
			!!process.env.CORE ||
				(await page.evaluate(
					() =>
						!!window.VPGutenbergVariables?.pro ||
						!!window.VPSettingsControls.isPro
				)),
			'Free-only defaults contract.'
		);
		await remember(form);
		const withoutDefault = { ...original };
		delete withoutDefault['vp_general[ajax_caching]'];
		await page.request.post('/wp-admin/options.php', {
			form: withoutDefault,
		});
		await page.reload();
		form = await openTab(admin, page, 'vp_general');
		expect(
			await form.evaluate((element) =>
				new FormData(element).has('vp_general[ajax_caching]')
			)
		).toBe(false);
		await form
			.locator('summary')
			.filter({ hasText: 'Custom taxonomies' })
			.click();
		await form
			.getByLabel('Filter Taxonomies')
			.fill('preserve_absent_pro_default');
		await save(page, form);
		form = await openTab(admin, page, 'vp_general');
		expect(
			await form.evaluate((element) =>
				new FormData(element).has('vp_general[ajax_caching]')
			)
		).toBe(false);
		expect(
			await page.evaluate(() =>
				window.VPSettingsControls.storedFields.vp_general.includes(
					'ajax_caching'
				)
			)
		).toBe(false);
	});

	test('fractional image sizes stay invalid after blur and closed groups reveal errors', async ({
		admin,
		page,
	}) => {
		const form = await openTab(admin, page, 'vp_images');
		const disclosure = form.locator('details');
		await disclosure.locator('summary').click();
		const input = form.locator('.md input[type="number"]');
		const originalAttribute = await input.getAttribute('value');
		await input.fill('1.5');
		await input.blur();
		expect(await input.getAttribute('value')).toBe(originalAttribute);
		expect(
			await input.evaluate((element) => element.validity.stepMismatch)
		).toBe(true);
		await disclosure.locator('summary').click();
		await form.getByRole('button', { name: 'Save Changes' }).click();
		await expect(disclosure).toHaveAttribute('open', '');
		await expect(input).toBeFocused();
		await expect(input).toHaveValue('1.5');
	});

	test('extension rows, checkbox conditions and escaped labels survive save and reload', async ({
		admin,
		page,
	}) => {
		const pluginPath = process.env.CORE
			? 'visual-portfolio-pro/core-plugin'
			: 'visual-portfolio';
		const fixturePath = `wp-content/plugins/${pluginPath}/tests/plugins/vpf-test-carousel-effect/settings-fixture.php`;
		const loader = 'wp-content/mu-plugins/vpf-settings-fixture.php';
		const runPHP = (code) =>
			execFileSync('npm', [
				'run',
				'wp-env',
				'--',
				'run',
				'tests-cli',
				'php',
				'-r',
				code,
			]);
		runPHP(
			`if (!is_dir('wp-content/mu-plugins')) mkdir('wp-content/mu-plugins'); file_put_contents('${loader}', '<?php require ABSPATH . "${fixturePath}";');`
		);
		try {
			let form = await openTab(admin, page, 'vp_general');
			await remember(form);
			const toggle = form.getByRole('checkbox', {
				name: 'Register Portfolio Post Type',
			});
			await expect(toggle).toBeChecked();
			await expect(form.locator('.extension-custom-row')).toBeVisible();
			await expect(
				form.locator('.extension_pro_condition')
			).toBeVisible();
			await expect(
				page.locator('[type="checkbox"][name="vp_popup_gallery[loop]"]')
			).toBeChecked();
			for (const name of [
				'extension_text',
				'extension_callback',
				'extension_custom',
				'extension_direct',
			]) {
				const input =
					name === 'extension_text'
						? form.getByLabel('extension_text', { exact: true })
						: form.locator(`[name="vp_general[${name}]"]`);
				await input.fill(`${name}_saved`);
			}
			page.once('dialog', (dialog) => dialog.accept());
			await toggle.uncheck();
			for (const name of [
				'extension_text',
				'extension_callback',
				'extension_custom',
			]) {
				await expect(
					form.locator(
						name === 'extension_custom'
							? '.extension-custom-row'
							: `.${name}`
					)
				).toBeHidden();
			}
			await toggle.check();
			await expect(form.locator('.extension-custom-row')).toBeVisible();
			await save(page, form);
			form = await openTab(admin, page, 'vp_general');
			for (const name of [
				'extension_text',
				'extension_callback',
				'extension_custom',
				'extension_direct',
			]) {
				await expect(
					form.locator(`[name="vp_general[${name}]"]`)
				).toHaveValue(`${name}_saved`);
			}
			await openTab(admin, page, 'vp_images');
			const translated = page.getByLabel("L'image & loading", {
				exact: true,
			});
			await translated.selectOption('full');
			await expect(translated.locator('option:checked')).toHaveText(
				'Images & backgrounds'
			);
		} finally {
			runPHP(`unlink('${loader}');`);
		}
	});

	test('a setting is one row with its control beside the name, stacked on narrow screens', async ({
		admin,
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		let form = await openTab(admin, page, 'vp_popup_gallery');
		let toggle = form.getByRole('checkbox', { name: 'Display Arrows' });
		await expect(toggle).toHaveAccessibleDescription(
			'Arrows to navigate between images.'
		);
		const row = form.locator('.vpf-settings-field.show_arrows');
		const rowBox = await row.boundingBox();
		let name = await row.locator('.vpf-settings-field-label').boundingBox();
		let control = await toggle.locator('..').boundingBox();
		expect(control.x).toBeGreaterThan(name.x + name.width);
		expect(
			rowBox.x + rowBox.width - (control.x + control.width)
		).toBeLessThan(2);
		expect(control.y).toBeLessThan(name.y + name.height + 24);

		form = await openTab(admin, page, 'vp_general');
		await form
			.locator('summary')
			.filter({ hasText: 'Responsive Breakpoints' })
			.click();
		const xl = await form
			.locator('.breakpoint_xl input[type="number"]')
			.boundingBox();
		const lg = await form
			.locator('.breakpoint_lg input[type="number"]')
			.boundingBox();
		expect(lg.y).toBe(xl.y);
		expect(lg.x).toBeGreaterThan(xl.x + xl.width);

		await page.setViewportSize({ width: 390, height: 844 });
		form = await openTab(admin, page, 'vp_popup_gallery');
		toggle = form.getByRole('checkbox', { name: 'Display Arrows' });
		name = await form
			.locator('.show_arrows .vpf-settings-field-label')
			.boundingBox();
		control = await toggle.locator('..').boundingBox();
		expect(control.y).toBeGreaterThanOrEqual(name.y + name.height);
		expect(Math.abs(control.x - name.x)).toBeLessThan(2);
	});

	test('the Save Changes button in the header leaves the cards under it clickable', async ({
		admin,
		page,
	}) => {
		await page.setViewportSize({ width: 1024, height: 768 });
		const form = await openTab(admin, page, 'vp_popup_gallery');
		const toggle = form.getByRole('checkbox', { name: 'Display Arrows' });
		const checked = await toggle.isChecked();
		await toggle.click({ timeout: 5000 });
		await expect(toggle).toBeChecked({ checked: !checked });
	});

	test('incoming target hashes activate their tab without enhancing legacy tabs', async ({
		admin,
		page,
	}) => {
		const warnings = [];
		page.on('console', (message) => {
			if (
				/JQMIGRATE:.*jQuery\.fn\.(click|blur)\(\) event shorthand/.test(
					message.text()
				)
			) {
				warnings.push(message.text());
			}
		});

		await openTab(admin, page, 'vp_general');
		await page.evaluate(() => {
			window.location.hash = 'vp_images';
		});
		await expect(page.locator('#vp_images')).toBeVisible();
		await page.getByRole('link', { name: /^Watermarks/ }).click();
		await expect(page.locator('#vp_watermarks form')).toBeVisible();
		await expect(
			page.locator('#vp_watermarks .vpf-settings-modern')
		).toHaveCount(0);
		expect(warnings).toEqual([]);
	});
});
