import { readFile } from 'node:fs/promises';
import { expect, test } from '@wordpress/e2e-test-utils-playwright';

import { deleteAllSavedLayouts } from '../utils/delete-all-saved-layouts';
import { getFixturePath } from '../utils/fixture-path';
import { getPluginSlug } from '../utils/plugin-slug';

const TITLE = 'Transfer “Море”';

function isMediaUpload(request) {
	return (
		'POST' === request.method() &&
		/wp\/v2\/media(?:$|[?&])/.test(decodeURIComponent(request.url()))
	);
}

/**
 * Make a layout of images, export it, and take the layout and its images off
 * the site, so the import finds what another site would have: nothing.
 *
 * @param {Object} props              - fixtures.
 * @param {Object} props.requestUtils - request utils.
 * @param {Object} props.admin        - admin utils.
 * @param {Object} props.page         - Playwright page.
 * @return {Promise<{ archive: string, oldIds: number[] }>} saved file.
 */
async function exportAndForget({ requestUtils, admin, page }) {
	const media = [];

	for (const file of ['IMG_1.png', 'IMG_2.jpeg', 'IMG_9.jpeg']) {
		media.push(
			await requestUtils.uploadMedia(
				getFixturePath(`bulk-import/shoot/${file}`)
			)
		);
	}

	const [first, second, album] = media;
	const image = ({ id, source_url: imgUrl }, settings) => ({
		id,
		imgUrl,
		...settings,
	});
	const attributes = {
		queryType: 'images',
		imagesQuery: {
			images: [
				image(second, {
					title: 'Second “photo”',
					categories: ['Лес'],
					focalPoint: { x: 0.1, y: 0.9 },
				}),
				image(first, { title: 'First', album_images: [album.id] }),
			],
		},
	};

	await requestUtils.rest({
		method: 'POST',
		path: '/wp/v2/vp_lists',
		data: {
			title: TITLE,
			status: 'publish',
			content: `<!-- wp:visual-portfolio/loop ${JSON.stringify(attributes)} --><div class="wp-block-visual-portfolio-loop vp-block-loop"><!-- wp:visual-portfolio/item-template {"layoutType":"grid"} --><!-- wp:visual-portfolio/item-image /--><!-- /wp:visual-portfolio/item-template --></div><!-- /wp:visual-portfolio/loop -->`,
		},
	});

	await admin.visitAdminPage('admin.php', 'page=vpf-saved-layouts');
	await page.getByRole('button', { name: 'Actions' }).first().click();
	await page.getByRole('menuitem', { name: 'Export…' }).click();

	const download = page.waitForEvent('download');

	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Export', exact: true })
		.click();

	const archive = await (await download).path();

	await requestUtils.deleteAllMedia();
	await deleteAllSavedLayouts({ requestUtils });

	return { archive, oldIds: media.map(({ id }) => id) };
}

async function chooseArchive(page, archive) {
	await page
		.locator('input[type="file"][accept*="zip"]')
		.first()
		.setInputFiles({
			name: 'transfer.zip',
			mimeType: 'application/zip',
			buffer: await readFile(archive),
		});
}

/**
 * Check that a gallery holds the exported images as new attachments.
 *
 * @param {Object}   requestUtils - request utils.
 * @param {Array}    images       - images of the gallery.
 * @param {number[]} oldIds       - attachments it was exported with.
 */
async function expectGallery(requestUtils, images, oldIds) {
	expect(images).toMatchObject([
		{
			title: 'Second “photo”',
			categories: ['Лес'],
			focalPoint: { x: 0.1, y: 0.9 },
		},
		{ title: 'First' },
	]);

	const ids = [images[0].id, images[1].id, images[1].album_images[0]];
	const media = await requestUtils.rest({ path: '/wp/v2/media' });
	const byId = new Map(media.map((item) => [item.id, item]));

	expect(media).toHaveLength(3);
	expect(ids.filter((id) => oldIds.includes(id))).toEqual([]);
	expect(ids.map((id) => byId.get(id)?.title.rendered)).toEqual([
		'IMG_2',
		'IMG_1',
		'IMG_9',
	]);
	expect(images[0].imgUrl).toBe(byId.get(ids[0]).source_url);
}

test.describe('Gallery transfer', () => {
	test.beforeAll(async ({ requestUtils }) => {
		await requestUtils.activatePlugin(getPluginSlug());
	});

	test.beforeEach(async ({ requestUtils }) => {
		await requestUtils.deleteAllMedia();
		await deleteAllSavedLayouts({ requestUtils });
	});

	test.afterAll(async ({ requestUtils }) => {
		await requestUtils.deleteAllMedia();
		await deleteAllSavedLayouts({ requestUtils });
	});

	test('brings a layout with its images, also after an upload failed', async ({
		requestUtils,
		admin,
		page,
	}) => {
		const { archive, oldIds } = await exportAndForget({
			requestUtils,
			admin,
			page,
		});
		let uploads = 0;

		await page.route(
			(url) =>
				/wp\/v2\/media(?:$|[?&])/.test(decodeURIComponent(url.href)),
			(route) =>
				isMediaUpload(route.request()) && 1 === ++uploads
					? route.fulfill({
							status: 500,
							json: {
								code: 'full',
								message: 'The disk is full.',
							},
						})
					: route.continue()
		);

		await page.reload();
		await chooseArchive(page, archive);

		const dialog = page.getByRole('dialog');

		await expect(dialog).toContainText('3 images to upload');
		await dialog.getByRole('button', { name: 'Import' }).click();
		await expect(dialog).toContainText('1 image was not uploaded');
		await expect(dialog).toContainText('The disk is full.');
		expect(
			await requestUtils.rest({ path: '/wp/v2/vp_lists' })
		).toHaveLength(0);

		await dialog.getByRole('button', { name: 'Retry' }).click();
		await expect(dialog).toContainText('3 images uploaded.');
		await dialog.getByRole('button', { name: 'Done' }).click();

		const layouts = await requestUtils.rest({
			path: '/wp/v2/vp_lists',
			params: { context: 'edit' },
		});

		expect(layouts.map(({ title }) => title.raw)).toEqual([TITLE]);

		const [, attributes] = layouts[0].content.raw.match(
			/<!-- wp:visual-portfolio\/loop (\{.*?\}) -->/
		);

		await expectGallery(
			requestUtils,
			JSON.parse(attributes).imagesQuery.images,
			oldIds
		);
	});

	test('makes a gallery of an empty Gallery Loop', async ({
		requestUtils,
		admin,
		page,
		editor,
	}) => {
		const { archive, oldIds } = await exportAndForget({
			requestUtils,
			admin,
			page,
		});

		await admin.createNewPost({ postType: 'page' });
		await editor.insertBlock({ name: 'visual-portfolio/loop' });
		await chooseArchive(editor.canvas, archive);

		const dialog = page.getByRole('dialog');

		await dialog.getByRole('button', { name: 'Import gallery' }).click();
		await dialog
			.getByRole('button', { name: 'Import', exact: true })
			.click();
		await dialog.getByRole('button', { name: 'Done' }).click();
		await expect
			.poll(async () => (await editor.getBlocks())[0].innerBlocks.length)
			.toBe(1);

		const [loop] = await editor.getBlocks();

		await expectGallery(
			requestUtils,
			loop.attributes.imagesQuery.images,
			oldIds
		);
	});
});
