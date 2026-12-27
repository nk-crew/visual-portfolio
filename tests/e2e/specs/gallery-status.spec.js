/**
 * The panel that names what is wrong with a gallery and the way out of it.
 *
 * A gallery with nothing wrong has no panel, so each problem is checked from
 * both sides: it shows while the problem is there and goes when it is solved.
 */

import { getFixturePath } from '../utils/fixture-path';
import { expect, test } from '../utils/media-test';
import { getPluginSlug } from '../utils/plugin-slug';

const LOOP = 'visual-portfolio/loop';

test.describe('Gallery status', () => {
	let images = [];
	let layoutId = 0;

	test.beforeAll(async ({ requestUtils }) => {
		await requestUtils.activatePlugin(getPluginSlug());

		images = [];

		for (const title of ['First', 'Second', 'Third']) {
			const { id, source_url: url } = await requestUtils.uploadMedia(
				getFixturePath('image-800x600.png')
			);

			images.push({ id, imgUrl: url, imgThumbnailUrl: url, title });
		}

		// The third one is gone, as if deleted from the Media Library.
		await requestUtils.deleteMedia(images[2].id);

		const layout = await requestUtils.rest({
			path: '/wp/v2/vp_lists',
			method: 'POST',
			data: { title: 'Status layout', status: 'publish' },
		});

		layoutId = layout.id;

		await requestUtils.rest({
			path: '/visual-portfolio/v1/update_layout/',
			method: 'POST',
			data: {
				post_id: layoutId,
				data: {
					vp_content_source: 'images',
					vp_images: images.slice(0, 2),
					vp_stretch: true,
				},
			},
		});
	});

	test.afterAll(async ({ requestUtils }) => {
		await requestUtils.rest({
			path: `/wp/v2/vp_lists/${layoutId}`,
			method: 'DELETE',
			params: { force: true },
		});
	});

	test.beforeEach(async ({ admin, editor }) => {
		await admin.createNewPost({
			postType: 'page',
			title: 'Gallery status',
			showWelcomeGuide: false,
			legacyCanvas: true,
		});
		await editor.openDocumentSettingsSidebar();
	});

	/**
	 * Insert a loop, which leaves it selected.
	 *
	 * @param {Object} editor     - editor utils.
	 * @param {Object} attributes - loop attributes.
	 */
	const insertLoop = (editor, attributes) =>
		editor.insertBlock({
			name: LOOP,
			attributes: { baseQuery: { perPage: -1 }, ...attributes },
			innerBlocks: [
				{
					name: 'visual-portfolio/item-template',
					innerBlocks: [{ name: 'visual-portfolio/item-title' }],
				},
			],
		});
	const getSettings = (page) =>
		page.getByRole('region', { name: 'Editor settings' });
	const getToggle = (page, name) =>
		getSettings(page).getByRole('button', { name, exact: true });
	const waitForCheck = (page) =>
		page.waitForResponse((response) =>
			decodeURIComponent(response.url()).includes('/check_gallery')
		);

	test('names missing images first in the settings and removes them', async ({
		editor,
		page,
	}) => {
		await insertLoop(editor, {
			queryType: 'images',
			imagesQuery: { images },
		});

		const toggle = getToggle(page, '1 missing image');

		await expect(toggle).toBeVisible();
		// The first panel of the settings, above the content source.
		await expect(
			getSettings(page).locator('.components-panel__body-toggle').first()
		).toHaveText('1 missing image');
		// The preview keeps its place, as the page does.
		await expect(
			editor.canvas.getByText('Third', { exact: true })
		).toBeVisible();

		await toggle.click();
		await expect(
			page.getByRole('button', { name: 'Replace Third' })
		).toBeVisible();
		await page.getByRole('button', { name: 'Remove from gallery' }).click();

		await expect(toggle).toBeHidden();
		// The keys of the editor, undo among them, stay at hand.
		expect(
			await page.evaluate(() => document.activeElement !== document.body)
		).toBe(true);
		await expect
			.poll(async () =>
				(await editor.getBlocks())[0].attributes.imagesQuery.images.map(
					({ title }) => title
				)
			)
			.toEqual(['First', 'Second']);
	});

	test('says nothing about a gallery with nothing wrong', async ({
		editor,
		page,
	}) => {
		const checked = waitForCheck(page);

		await insertLoop(editor, {
			queryType: 'images',
			imagesQuery: { images: images.slice(0, 2) },
		});
		await checked;
		await expect(
			editor.canvas.getByText('Second', { exact: true })
		).toBeVisible();
		await expect(page.locator('.vpf-gallery-status')).toHaveCount(0);
	});

	test('offers another source when nothing provides the one in use', async ({
		editor,
		page,
	}) => {
		await insertLoop(editor, { queryType: 'acme/feed' });

		const toggle = getToggle(page, 'Source is not available');

		await toggle.click();
		await page
			.getByRole('button', { name: 'Choose another source' })
			.click();
		await page.getByRole('menuitem', { name: 'Posts' }).click();

		await expect(toggle).toBeHidden();
		expect((await editor.getBlocks())[0].attributes.queryType).toBe(
			'posts'
		);
	});

	test('tells that the source needs Pro when Pro is off', async ({
		editor,
		page,
	}) => {
		test.skip(
			!!process.env.CORE ||
				(await page.evaluate(() => window.VPGutenbergVariables.pro)),
			'Pro provides the source.'
		);

		await insertLoop(editor, { queryType: 'taxonomies' });
		await getToggle(page, 'Source is not available').click();
		await expect(
			page
				.locator('.vpf-gallery-status')
				.getByText('The “Taxonomies” source needs Visual Portfolio Pro')
		).toBeVisible();
	});

	test('tells a refused preview from an empty gallery, and support what it was', async ({
		editor,
		page,
	}) => {
		const isItems = (url) =>
			decodeURIComponent(url.href).includes('/get_loop_items');

		await page.route(isItems, (route) =>
			route.fulfill({
				status: 403,
				json: {
					code: 'rest_forbidden',
					message: 'Blocked for admin@example.org',
					data: { status: 403 },
				},
			})
		);
		await insertLoop(editor, {
			queryType: 'images',
			imagesQuery: { images: images.slice(0, 2) },
		});

		const toggle = getToggle(page, 'Preview did not load');

		await toggle.click();
		await page.getByRole('button', { name: 'Support details' }).click();

		const details = page.getByRole('textbox', { name: 'Support details' });

		await expect(details).toHaveValue(/Preview request failed: 403/);
		await expect(details).toHaveValue(/images, 2 in the gallery/);
		// Nothing that names a person, a photo or the site.
		await expect(details).not.toHaveValue(/First|@|https?:/);

		await page.getByRole('button', { name: 'Cancel' }).click();
		await page.unroute(isItems);
		await page.getByRole('button', { name: 'Try again' }).click();
		await expect(toggle).toBeHidden();
	});

	test('warns about a Saved Layout visitors do not see', async ({
		editor,
		page,
		requestUtils,
	}) => {
		const setStatus = (status) =>
			requestUtils.rest({
				path: `/wp/v2/vp_lists/${layoutId}`,
				method: 'POST',
				data: { status },
			});

		await setStatus('draft');
		await editor.insertBlock({
			name: 'visual-portfolio/saved',
			attributes: { id: String(layoutId) },
		});

		const toggle = getToggle(page, 'Saved Layout is not published');

		await toggle.click();
		await expect(
			getSettings(page).getByText('until “Status layout” is published')
		).toBeVisible();

		// Published in another tab, and back to this one.
		await setStatus('publish');
		await page.evaluate(() =>
			document.dispatchEvent(new Event('visibilitychange'))
		);
		await expect(toggle).toBeHidden();
	});

	test('tells what a converted Saved Layout left behind, and converts back', async ({
		editor,
		page,
	}) => {
		await editor.insertBlock({
			name: 'visual-portfolio/saved',
			attributes: { id: String(layoutId) },
		});

		const convert = () =>
			page.evaluate(async (id) => {
				const { dispatch, resolveSelect, select } = window.wp.data;

				await resolveSelect('visual-portfolio').getLayoutOptions(id);

				const [block] = select('core/block-editor').getBlocks();
				const loop = window.wp.blocks.switchToBlockType(
					block,
					'visual-portfolio/loop'
				);

				await dispatch('core/block-editor').replaceBlocks(
					block.clientId,
					loop
				);
			}, String(layoutId));
		const toggle = getToggle(page, 'Saved Layout converted');

		await convert();
		await toggle.click();
		await expect(
			page.locator('.vpf-gallery-status').getByText('Stretch')
		).toBeVisible();

		await page.getByRole('button', { name: 'Convert back' }).click();
		await expect
			.poll(async () => {
				const [{ name, attributes }] = await editor.getBlocks();

				return [name, attributes.id];
			})
			.toEqual(['visual-portfolio/saved', String(layoutId)]);

		await convert();
		await toggle.click();
		await page.getByRole('button', { name: 'Keep', exact: true }).click();
		await expect(toggle).toBeHidden();
		expect((await editor.getBlocks())[0].name).toBe(LOOP);
	});
});
