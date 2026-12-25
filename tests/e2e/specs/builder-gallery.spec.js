import { expect, test } from '@wordpress/e2e-test-utils-playwright';

test('refreshing a builder picker never changes the saved shortcode', async ({
	admin,
	page,
}) => {
	await admin.visitAdminPage('post-new.php');
	await page.waitForFunction(() => !!(window.wp?.apiFetch && window.jQuery));
	let response = [];
	await page.route('**/get_layouts/**', (route) =>
		response
			? route.fulfill({ json: { success: true, response } })
			: route.fulfill({ status: 503 })
	);

	// Supply WPBakery's panel and lifecycle event without installing a paid plugin.
	const root = process.env.CORE ? 'core-plugin/' : '';
	await page.addScriptTag({
		path: `${root}assets/vendor/select2/select2.min.js`,
	});
	await page.addStyleTag({
		content:
			'.wpb-form-select-dropdown.select2-dropdown { background-color: #616464; }',
	});
	await page.addStyleTag({
		path: `${root}build/assets/admin/css/builder-gallery.css`,
	});
	await page.evaluate(() => {
		const $el = window
			.jQuery('<div id="vc_ui-panel-edit-element">')
			.appendTo(document.body);
		$el.html(
			'<div data-vc-shortcode-param-name="id"><select><option value=""></option><option value="42">City walks · #42</option></select></div>'
		);
		window.VPBuilderGallery = {
			create: '/wp-admin/post-new.php?post_type=vp_lists',
		};
		window.vc = {
			edit_element_block_view: {
				model: {
					get: (name) =>
						name === 'shortcode' ? 'visual_portfolio' : {},
				},
			},
		};
		$el.find('select')
			.select2()
			.on('change', () =>
				$el.attr(
					'data-saved',
					`${$el.attr('data-saved') || ''}${$el.find('select').val()},`
				)
			);
		$el.find('select')
			.data('select2')
			.dropdown.$dropdown.addClass('wpb-form-select-dropdown');
	});
	await page.addScriptTag({
		path: `${root}build/assets/admin/js/builder-gallery.js`,
	});
	await page.evaluate(() => {
		window
			.jQuery('#vc_ui-panel-edit-element')
			.trigger('vcPanel.shown')
			.find('select')
			.select2('open');
	});
	const field = page.locator('[data-vc-shortcode-param-name="id"]');
	const select = field.locator('select');
	await expect(page.locator('.wpb-form-select-dropdown')).toHaveCSS(
		'background-color',
		'rgb(255, 255, 255)'
	);
	await select.evaluate((element) => window.jQuery(element).select2('close'));
	await expect(select.locator('option')).toHaveCount(1);
	await expect(field).toContainText('Create your first gallery');
	await expect(field.getByText('Create Gallery')).toHaveAttribute(
		'target',
		'_blank'
	);

	const refresh = () =>
		page.evaluate(() => window.dispatchEvent(new Event('focus')));
	response = [
		{
			id: 42,
			title: 'City walks',
			thumbnail: '/wp-includes/images/blank.gif',
			edit_url: '/wp-admin/post.php?post=42&action=edit',
		},
	];
	await refresh();
	await expect(select).toContainText('City walks · #42');
	await expect(select).toHaveValue('');
	await select.evaluate((element) => window.jQuery(element).select2('open'));
	const row = page
		.locator('.select2-results__option')
		.filter({ hasText: 'City walks' });
	await expect(row.locator('img')).toHaveAttribute(
		'src',
		response[0].thumbnail
	);
	await row.dispatchEvent('mouseup');
	const selected = field.locator('.select2-selection__rendered');
	await expect(selected.locator('img')).toHaveAttribute(
		'src',
		response[0].thumbnail
	);
	await expect(selected).toContainText('#42');
	await expect(field.getByText('Edit Gallery')).toHaveAttribute(
		'href',
		response[0].edit_url
	);

	response = null;
	await refresh();
	await expect(field).toContainText('Could not refresh galleries');
	await expect(select).toHaveValue('42');

	response = [{ id: 27, title: 'Autumn light' }];
	await refresh();
	await expect(select).toContainText('Autumn light · #27');
	await expect(selected.locator('img')).toHaveCount(0);
	await expect(select).toHaveValue('42');
	await expect(field.getByText('Edit Gallery')).toHaveCount(0);
	await expect(field.locator('..')).toHaveAttribute('data-saved', '42,');
	await select.selectOption('27', { force: true });
	await expect(select.locator('option[value="42"]')).toHaveCount(0);
});

test('a Gallery Loop fits and works in the WPBakery frontend editor', async ({
	admin,
	page,
	requestUtils,
}) => {
	const images = [1, 2, 3].map((id) => ({
		imgUrl: `/wp-includes/images/blank.gif?${id}`,
		title: `Photo ${id}`,
		url: '/?left-the-gallery',
	}));
	const loop = {
		block_id: 'e2e-wpbakery',
		queryId: 1,
		queryType: 'images',
		baseQuery: { perPage: 1, maxPages: 0 },
		imagesQuery: { images, orderBy: 'default' },
	};
	const layout = await requestUtils.rest({
		path: '/wp/v2/vp_lists',
		method: 'POST',
		data: {
			title: 'WPBakery loop',
			status: 'publish',
			content: `<!-- wp:visual-portfolio/loop ${JSON.stringify(loop)} --><div class="wp-block-visual-portfolio-loop vp-block-loop"><!-- wp:visual-portfolio/item-template --><!-- wp:visual-portfolio/item-title {"clickAction":"url"} /--><!-- /wp:visual-portfolio/item-template --><!-- wp:visual-portfolio/loop-pagination {"layout":{"type":"flex","justifyContent":"center"}} --><!-- wp:visual-portfolio/loop-pagination-trigger /--><!-- /wp:visual-portfolio/loop-pagination --></div><!-- /wp:visual-portfolio/loop -->`,
		},
	});

	await admin.visitAdminPage('post-new.php');
	await page.waitForFunction(
		() => !!(window.jQuery && window.VPAdminGutenbergVariables)
	);

	// Supply WPBakery's page frame and events without installing a paid plugin.
	await page.evaluate((id) => {
		const { preview_url: url, nonce } = window.VPAdminGutenbergVariables;
		const $frame = window
			.jQuery(
				'<iframe id="vc_inline-frame" style="position:fixed;inset:0;z-index:999999;width:1000px;height:700px;background:#fff">'
			)
			.appendTo(document.body);
		const $events = window.jQuery({});
		window.vc = {
			$frame,
			events: { on: (names, fn) => $events.on(names, fn) },
		};
		$frame[0].contentDocument.body.innerHTML = `<div class="visual-portfolio-vc-preview" style="width:400px;overflow:hidden"><iframe style="width:1000px;height:20px" src="${url}&vp_preview_frame=true&vp_preview_type=wpbakery&vp_preview_frame_id=${id}&vp_preview_nonce=${nonce}"></iframe></div>`;
	}, layout.id);
	await page.addScriptTag({
		path: `${process.env.CORE ? 'core-plugin/' : ''}build/assets/admin/js/vc-frontend.js`,
	});

	const frame = page.frameLocator('#vc_inline-frame').locator('iframe');
	const preview = frame.contentFrame();
	const items = preview.locator(
		'.wp-block-visual-portfolio-item-template__item'
	);
	const fits = async () => {
		const [width, height] = await preview
			.locator('#vp_preview')
			.evaluate((gallery) => [gallery.clientWidth, gallery.offsetHeight]);

		return (
			Math.abs(width - 400) <= 1 &&
			height === (await frame.evaluate((element) => element.clientHeight))
		);
	};

	await expect(items).toHaveCount(1);
	await expect.poll(fits).toBe(true);
	await expect(preview.locator('.vp-block-loop-pagination')).toHaveCSS(
		'justify-content',
		'center'
	);

	await preview.locator('.vp-block-loop-pagination-trigger').click();
	await expect(items).toHaveCount(2);
	await expect.poll(fits).toBe(true);

	await items.first().getByRole('link').click();
	await preview.locator('.vp-block-loop-pagination-trigger').click();
	await expect(items).toHaveCount(3);

	await requestUtils.rest({
		path: `/wp/v2/vp_lists/${layout.id}`,
		method: 'DELETE',
		params: { force: true },
	});
});
