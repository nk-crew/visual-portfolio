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
	await page.evaluate(() => {
		const $el = window
			.jQuery('<div id="vc_ui-panel-edit-element">')
			.appendTo(document.body);
		$el.html(
			'<div data-vc-shortcode-param-name="id"><select><option value=""></option></select></div>'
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
		$el.find('select').on('change', () =>
			$el.attr(
				'data-saved',
				`${$el.attr('data-saved') || ''}${$el.find('select').val()},`
			)
		);
	});
	await page.addScriptTag({
		path: `${process.env.CORE ? 'core-plugin/' : ''}build/assets/admin/js/builder-gallery.js`,
	});
	await page.evaluate(() => {
		window.jQuery('#vc_ui-panel-edit-element').trigger('vcPanel.shown');
	});
	const field = page.locator('[data-vc-shortcode-param-name="id"]');
	const select = field.locator('select');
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
			edit_url: '/wp-admin/post.php?post=42&action=edit',
		},
	];
	await refresh();
	await expect(select).toContainText('City walks · #42');
	await expect(select).toHaveValue('');
	await select.selectOption('42', { force: true });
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
	await expect(select).toHaveValue('42');
	await expect(field.getByText('Edit Gallery')).toHaveCount(0);
	await expect(field.locator('..')).toHaveAttribute('data-saved', '42,');
	await select.selectOption('27', { force: true });
	await expect(select.locator('option[value="42"]')).toHaveCount(0);
});
